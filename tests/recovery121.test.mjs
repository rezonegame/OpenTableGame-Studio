import test from "node:test";
import assert from "node:assert/strict";
import { create } from "../src/model.ts";
import * as web from "../src/io.ts?web121";

function replace(t, name, value) {
  const original = Object.getOwnPropertyDescriptor(globalThis, name);
  Object.defineProperty(globalThis, name, { value, configurable: true });
  t.after(() => {
    if (original) Object.defineProperty(globalThis, name, original);
    else delete globalThis[name];
  });
}

function storage(t, onWrite) {
  const data = Object.create({
    getItem(k) { return this[k] ?? null; },
    setItem(k, v) { onWrite?.(k, v); this[k] = String(v); },
    removeItem(k) { delete this[k]; },
  });
  replace(t, "localStorage", data);
  return data;
}
const key = d => "otgs.v1:" + d.id;
const journal = "otgs.pending.v1:group";
const stage = docs => JSON.stringify(docs.map(d => ({ id: d.id, data: JSON.stringify(d) })));
const ids = docs => docs.map(d => d.id).sort();
const doc = title => ({ ...create(0), title });
const isolated = "otgs.quarantine.v1:";
function downloader(t) {
  let exported;
  t.mock.method(URL, "createObjectURL", blob => { exported = blob; return "blob:test"; });
  const timer = setTimeout;
  replace(t, "setTimeout", (fn, ms, ...args) => ms === 30000 ? undefined : timer(fn, ms, ...args));
  replace(t, "document", { createElement() { return { click() {} }; } });
  return () => exported.text();
}

test("Interrupted groups hide only matching fragments; a conflicting original and unrelated editor remain usable", async t => {
  const db = storage(t);
  const a = doc("written"), b = doc("copy"), c = doc("missing"), d = doc("independent");
  const original = { ...b, title: "original" };
  db[journal] = stage([a, b, c]);
  db[key(a)] = JSON.stringify(a);
  db[key(b)] = JSON.stringify(original);
  db[key(d)] = JSON.stringify(d);
  const loaded = await web.drafts();
  assert.deepEqual(ids(loaded), ids([b, d]));
  assert.equal(loaded.find(row => row.id === b.id).title, "original");
  assert.deepEqual(web.pendingGroups[0].conflicts, [b.id]);
  assert.deepEqual(web.pendingGroups[0].titles, ["written", "copy", "missing"]);
  assert.equal(web.pendingGroups[0].count, 3);
  assert.equal(web.pendingGroups[0].kind, "conflict");
  await assert.rejects(web.save(c), /待恢复/);
  await assert.rejects(web.saveGroup([doc("new"), doc("other")]), /待恢复/);
  await web.save({ ...d, title: "mine" });
  assert.equal(JSON.parse(db[key(d)]).title, "mine");
  assert.equal(db[key(c)], undefined);
  assert.equal(db[key(b)], JSON.stringify(original));
  assert.equal(db[journal], stage([a, b, c]));
  db[key(d)] = JSON.stringify({ ...d, title: "another window" });
  assert.deepEqual(await web.retryPendingGroups(), []);
  await assert.rejects(web.save(d), /外部更改/);
  db[key(b)] = JSON.stringify(b); // deliberate external resolution
  assert.deepEqual(ids(await web.retryPendingGroups()), ids([a, c]));
  assert.equal(db[journal], undefined);
  assert.deepEqual(web.pendingGroups, []);
  assert.equal(db[key(c)], JSON.stringify(c));
  await assert.rejects(web.save(original), /外部更改/);
});

test("A failed replay is re-inspected; partial rows stay hidden until storage becomes writable", async t => {
  const a = doc("one"), b = doc("two"), previous = doc("existing");
  let denied = true;
  const db = storage(t, k => {
    if (denied && k === key(b)) throw Error("storage denied");
  });
  db[key(previous)] = JSON.stringify(previous);
  db[journal] = stage([a, b]);
  assert.deepEqual(ids(await web.drafts()), [previous.id]);
  assert.equal(web.pendingGroups[0].kind, "blocked");
  assert.equal(db[key(a)], JSON.stringify(a));
  assert.equal(db[key(b)], undefined);
  assert.equal(db[journal], stage([a, b]));
  denied = false;
  assert.deepEqual(ids(await web.retryPendingGroups()), ids([a, b]));
  assert.deepEqual(await web.retryPendingGroups(), []);
  assert.equal(web.pendingGroups.length, 0);
});

test("A damaged journal allows a healthy group to finish and exports only the exact damaged bytes", async t => {
  const db = storage(t);
  const original = doc("existing"), x = doc("x"), y = doc("y");
  db[key(original)] = JSON.stringify(original);
  db[journal] = "[broken";
  db[journal + "2"] = stage([x, y]);
  db[journal + "3"] = "otgs.large:" + journal + "3";
  replace(t, "indexedDB", { open() { throw Error("unavailable"); } });
  assert.deepEqual(ids(await web.drafts()), ids([original, x, y]));
  assert.equal(db[journal + "2"], undefined);
  const issue = web.pendingGroups.find(i => i.id === journal);
  assert.equal(issue.kind, "damaged");
  assert.equal(issue.canExport, true);
  assert.equal(web.pendingGroups.find(i => i.id === journal + "3").canExport, false);
  await assert.rejects(web.exportPendingGroup(journal + "3"), /无法导出/);
  await assert.rejects(web.quarantinePendingGroup(journal + "3"), /先导出/);
  await assert.rejects(web.exportPendingGroup(key(original)), /无法导出/);
  let exported, clicked = false;
  t.mock.method(URL, "createObjectURL", blob => { exported = blob; return "blob:test"; });
  const timer = setTimeout;
  replace(t, "setTimeout", (fn, ms, ...args) => ms === 30000 ? undefined : timer(fn, ms, ...args));
  replace(t, "document", { createElement() { return { click() { clicked = true; } }; } });
  assert.equal(await web.exportPendingGroup(journal), true);
  assert.ok(clicked);
  assert.equal(await exported.text(), "[broken");
  assert.equal(db[journal], "[broken");
  db[journal] = "changed";
  await assert.rejects(web.quarantinePendingGroup(journal), /已变化/);
  await assert.rejects(web.exportPendingGroup(journal), /已变化/);
});

test("Quarantining a verified export keeps both the conflicting original and all written fragments", async t => {
  const a = doc("fragment"), b = doc("copy"), c = doc("missing");
  const original = { ...b, title: "original" };
  const text = stage([a, b, c]);
  let full = true, locked = false, interrupted = true;
  replace(t, "navigator", { locks: {
    async request(name, action) {
      assert.equal(name, "otgs.batch");
      locked = true;
      try { return await action(); }
      finally { locked = false; }
    },
  } });
  const db = storage(t, k => {
    if (k.startsWith(isolated)) {
      assert.equal(locked, true);
      if (full) throw Error("no space");
    }
  });
  Object.getPrototypeOf(db).removeItem = function(k) {
    assert.equal(locked, true);
    assert.equal(k, journal);
    if (interrupted) throw Error("read-only");
    delete this[k];
  };
  db[key(a)] = JSON.stringify(a);
  db[key(b)] = JSON.stringify(original);
  db[journal] = text;
  const saved = downloader(t);
  assert.deepEqual(ids(await web.drafts()), [b.id]);
  await assert.rejects(web.quarantinePendingGroup(journal), /先导出/);
  assert.ok(await web.exportPendingGroup(journal));
  assert.equal(await saved(), text);
  await assert.rejects(web.quarantinePendingGroup(journal), /no space/);
  assert.equal(db[journal], text);
  full = false;
  await assert.rejects(web.quarantinePendingGroup(journal), /read-only/);
  assert.equal(db[journal], text);
  interrupted = false;
  await web.quarantinePendingGroup(journal);
  assert.equal(db[journal], undefined);
  const copies = Object.keys(db).filter(k => k.startsWith(isolated));
  assert.equal(copies.length, 1);
  assert.equal(db[copies[0]], text);
  assert.deepEqual(ids(await web.retryPendingGroups()), [a.id]);
  assert.equal(web.pendingGroups.length, 0);
  assert.equal(db[key(a)], JSON.stringify(a));
  assert.equal(db[key(b)], JSON.stringify(original));
  assert.equal(db[key(c)], undefined);
  assert.deepEqual(ids(await web.drafts()), ids([a, b]));
});

test("Quarantine validates actual IndexedDB bytes, including mutation behind an unchanged pointer", async t => {
  const db = storage(t), saved = downloader(t);
  const pointer = "otgs.large:" + journal;
  db[journal] = pointer;
  const data = new Map([[pointer, "raw-record"], ["otgs.large:unrelated", "keep"]]);
  let blocked = true;
  replace(t, "indexedDB", {
    open() {
      const request = { result: {
        close() {},
        transaction() {
          const tx = {
            objectStore: () => ({
              add(v, k) {
                if (blocked) throw Error("IndexedDB full");
                assert.ok(!data.has(k));
                data.set(k, v); return { result: k };
              },
              get(k) { return { result: data.get(k) }; },
              delete(k) { data.delete(k); return {}; },
            }),
          };
          queueMicrotask(() => tx.oncomplete?.());
          return tx;
        },
      } };
      queueMicrotask(() => request.onsuccess());
      return request;
    },
  });
  await web.drafts();
  await web.exportPendingGroup(journal);
  assert.equal(await saved(), "raw-record");
  data.set(pointer, "changed");
  await assert.rejects(web.quarantinePendingGroup(journal), /已变化/);
  assert.equal(db[journal], pointer);
  assert.equal(data.get(pointer), "changed");
  await web.exportPendingGroup(journal);
  await assert.rejects(web.quarantinePendingGroup(journal), /IndexedDB full/);
  assert.equal(db[journal], pointer);
  assert.equal(data.get(pointer), "changed");
  blocked = false;
  await web.quarantinePendingGroup(journal);
  assert.equal(db[journal], undefined);
  assert.equal(data.get("otgs.large:unrelated"), "keep");
  assert.equal(data.get([...data.keys()].find(k => k.startsWith(isolated))), "changed");
  assert.deepEqual(await web.retryPendingGroups(), []);
  assert.equal(web.pendingGroups.length, 0);
});

test("One inaccessible pending key cannot block the library or a later retry", async t => {
  const db = storage(t);
  const d = doc("existing"), a = doc("one"), b = doc("two");
  db[key(d)] = JSON.stringify(d);
  let denied = true;
  Object.defineProperty(db, journal, {
    enumerable: true, configurable: true,
    get() {
      if (denied) throw Error("access denied");
      return stage([a, b]);
    },
  });
  assert.deepEqual(ids(await web.drafts()), [d.id]);
  assert.equal(web.pendingGroups[0].canExport, false);
  denied = false;
  assert.deepEqual(ids(await web.retryPendingGroups()), ids([a, b]));
  assert.equal(web.pendingGroups.length, 0);
});

test("Desktop validates complete v1 payloads, preserves conflicting originals and retries only fingerprinted groups", async t => {
  const a = doc("fragment"), b = doc("copy"), c = doc("separate");
  const original = { ...b, title: "original" };
  const rows = docs => docs.map(d => [d.id, "rev-" + d.title, JSON.stringify(d)]);
  const pending = docs => ({ id: "hash", data: JSON.stringify(docs.map(d => JSON.stringify(d))), canExport: true });
  let snapshot = { rows: rows([a, c]), pending: pending([a, { id: b.id, version: 1 }]) };
  const calls = [];
  let accepted = false;
  replace(t, "isTauri", true);
  replace(t, "window", { __TAURI_INTERNALS__: {
    async invoke(cmd, args) {
      calls.push([cmd, args]);
      if (cmd === "export_pending") return accepted;
      if (cmd === "quarantine_pending") return;
      assert.equal(cmd, "read_drafts");
      if (args.replay) {
        assert.equal(args.replay, "hash");
        snapshot = { rows: rows([a, b, c]), pending: null };
      }
      return snapshot;
    },
  } });
  const desktop = await import("../src/io.ts?native121");
  assert.deepEqual(ids(await desktop.drafts()), [c.id]);
  assert.equal(desktop.pendingGroups[0].kind, "damaged");
  assert.equal(calls.length, 1);
  snapshot = { rows: rows([a, original, c]), pending: pending([a, b]) };
  assert.deepEqual((await desktop.retryPendingGroups()).map(d => d.title), ["original"]);
  assert.deepEqual(desktop.pendingGroups[0].conflicts, [b.id]);
  assert.equal(calls.length, 2);
  assert.equal(await desktop.exportPendingGroup("hash"), false);
  await assert.rejects(desktop.quarantinePendingGroup("hash"), /先导出/);
  accepted = true;
  assert.equal(await desktop.exportPendingGroup("hash"), true);
  assert.deepEqual(calls.at(-1), ["export_pending", { id: "hash" }]);
  await desktop.quarantinePendingGroup("hash");
  assert.deepEqual(calls.at(-1), ["quarantine_pending", { id: "hash" }]);
  await assert.rejects(desktop.quarantinePendingGroup("hash"), /先导出/);
  snapshot = { rows: rows([a, c]), pending: pending([a, b]) };
  assert.deepEqual(ids(await desktop.retryPendingGroups()), [a.id]);
  assert.deepEqual(calls.at(-1), ["read_drafts", { replay: "hash" }]);
  assert.equal(desktop.pendingGroups.length, 0);
  assert.equal(desktop.mergeBase(b.id).title, "original");
});
