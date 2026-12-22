import test from "node:test";
import assert from "node:assert/strict";
import { setImmediate as tick } from "node:timers/promises";
import { create } from "../src/model.ts";
import { writeQueue } from "../src/writeQueue.ts";
import { readRevision, storeDraft } from "../src/overflow.ts";
import * as web from "../src/io.ts?browser";

function replace(t, name, value) {
  const before = Object.getOwnPropertyDescriptor(globalThis, name);
  Object.defineProperty(globalThis, name, { value, configurable: true });
  t.after(() => {
    if (before) Object.defineProperty(globalThis, name, before);
    else delete globalThis[name];
  });
}

function storage(t, write) {
  const data = Object.create({
    getItem(k) { return this[k] ?? null; },
    setItem(k, v) { write?.(k, v, this); this[k] = String(v); },
    removeItem(k) { delete this[k]; },
  });
  replace(t, "localStorage", data);
  return data;
}

// Minimal asynchronous IndexedDB surface for overflow pointers and races.
function blobs(t) {
  const data = new Map();
  replace(t, "indexedDB", {
    open() {
      const request = { result: {
        close() {},
        transaction() {
          const tx = {
            objectStore: () => ({
              add(v, k) { assert.ok(!data.has(k)); data.set(k, v); return { result: k }; },
              get(k) { return { result: data.get(k) }; },
              delete(k) { data.delete(k); return {}; },
            }),
          };
          queueMicrotask(() => tx.oncomplete());
          return tx;
        },
      } };
      queueMicrotask(() => request.onsuccess());
      return request;
    },
  });
  return data;
}

test("A slow draft only delays its own writes and overlapping groups", async () => {
  const queue = writeQueue();
  const calls = [];
  const hold = Promise.withResolvers();
  const first = queue.enqueue(["board"], async () => {
    calls.push("board");
    await hold.promise;
  });
  const group = queue.enqueue(["board", "cards"], async () => calls.push("copy"));
  const later = queue.enqueue(["cards"], async () => calls.push("cards"));
  await queue.enqueue(["rules"], async () => calls.push("rules"));
  assert.deepEqual(calls, ["board", "rules"]);
  hold.resolve();
  await Promise.all([first, group, later]);
  assert.deepEqual(calls, ["board", "rules", "copy", "cards"]);
  await assert.rejects(queue.enqueue(["a", "a"], assert.fail), /重复/);
});

test("Flush drains independent writes and new arrivals even when a draft fails", async () => {
  const queue = writeQueue();
  const slow = Promise.withResolvers(), late = Promise.withResolvers();
  queue.enqueue(["slow"], () => slow.promise);
  const failed = queue.enqueue(["bad"], async () => { throw Error("full"); });
  let done = false;
  const flush = assert.rejects(queue.flush(), /full/).then(() => { done = true; });
  await assert.rejects(failed, /full/);
  assert.equal(await queue.enqueue(["bad"], async () => "retried"), "retried");
  queue.enqueue(["late"], () => late.promise);
  slow.resolve();
  await tick();
  assert.equal(done, false);
  late.resolve();
  await flush;
  await queue.flush();
});

test("Pagehide keeps the newest content and external changes still block overwrite", async t => {
  const db = storage(t);
  const d = create(0);
  const key = "otgs.v1:" + d.id;
  const first = web.save(d);
  d.title = "pagehide";
  web.browserWrite(d.id, JSON.stringify(d));
  await first;
  assert.equal(JSON.parse(db[key]).title, "pagehide");
  d.title = "resumed";
  await web.save(d);
  db[key] = JSON.stringify({ ...d, title: "external" });
  await assert.rejects(web.save(d), /外部更改/);
  assert.equal((await web.readLatest(d.id)).draft.title, "external");
  assert.equal(web.mergeBase(d.id).title, "resumed");
});

test("Interrupted project copies resume once, never replacing changed drafts", async t => {
  const db = storage(t);
  const docs = [create(0), create(0)];
  const pending = "otgs.pending.v1:test";
  const keys = docs.map(d => "otgs.v1:" + d.id);
  db[pending] = JSON.stringify(docs.map(d => ({ id: d.id, data: JSON.stringify(d) })));
  db[keys[1]] = "external";
  assert.deepEqual(await web.drafts(), []);
  assert.equal(web.pendingGroups[0].kind, "conflict");
  assert.deepEqual(web.damaged, [docs[1].id]);
  assert.equal(db[keys[1]], "external");
  assert.equal(db[keys[0]], undefined);
  assert.ok(db[pending]);
  db[keys[1]] = JSON.stringify(docs[1]);
  assert.equal((await web.drafts()).length, 2);
  assert.equal(db[pending], undefined);
  assert.equal(db[keys[0]], JSON.stringify(docs[0]));
  assert.equal((await web.drafts()).length, 2);
  await assert.rejects(web.saveGroup([create(0), docs[1]]), /重复/);
  assert.equal(Object.keys(db).length, 2);
});

test("Malformed pending data cannot publish earlier rows or remove foreign keys", async t => {
  const db = storage(t);
  const d = create(0);
  const pending = "otgs.pending.v1:invalid";
  db["studio.stock"] = "kept";
  db[pending] = JSON.stringify([
    { id: d.id, data: JSON.stringify(d) },
    { id: "studio.stock", data: JSON.stringify(d) },
  ]);
  assert.deepEqual(await web.drafts(), []);
  assert.equal(web.pendingGroups[0].kind, "damaged");
  assert.equal(db["studio.stock"], "kept");
  assert.equal(db["otgs.v1:" + d.id], undefined);
  assert.ok(db[pending]);
});

test("A failed import undoes only its own unchanged revisions", async t => {
  const docs = [create(0), create(0), create(0)];
  const keys = docs.map(d => "otgs.v1:" + d.id);
  const db = storage(t, (k, _v, data) => {
    if (k === keys[2]) {
      data[keys[0]] = "newer";
      throw Error("storage unavailable");
    }
  });
  await assert.rejects(web.saveGroup(docs), /unavailable/);
  assert.equal(db[keys[0]], "newer");
  assert.deepEqual(Object.keys(db), [keys[0]]);
});

test("Large groups fall back to immutable blobs and remove only their own journal", async t => {
  const db = storage(t, (_k, v) => {
    if (!v.startsWith("otgs.large:")) throw new DOMException("Quota", "QuotaExceededError");
  });
  const data = blobs(t);
  const docs = [create(0), create(0)];
  await web.saveGroup(docs);
  await tick();
  assert.equal(data.size, 2);
  assert.equal((await web.drafts()).length, 2);
  const pending = "otgs.pending.v1:large";
  const more = create(0);
  db[pending] = "otgs.large:" + pending;
  data.set(db[pending], JSON.stringify([docs[0], more].map(d => ({ id: d.id, data: JSON.stringify(d) }))));
  assert.equal((await web.drafts()).length, 3);
  await tick();
  assert.equal(data.size, 3);
  assert.ok(!db[pending]);
  for (const d of [...docs, more]) assert.equal(data.get(db["otgs.v1:" + d.id]), JSON.stringify(d));
});

test("An external pointer change during IndexedDB access is retried on read and rejected on write", async t => {
  const db = storage(t), data = blobs(t);
  const key = "otgs.v1:file", old = "otgs.large:old", fresh = "otgs.large:fresh";
  db[key] = old;
  const loaded = readRevision(key, old);
  db[key] = fresh;
  data.set(fresh, "newer");
  assert.deepEqual(await loaded, { rev: fresh, data: "newer" });
  const write = storeDraft(key, "in-flight", fresh);
  db[key] = "external";
  await assert.rejects(write, /外部更改/);
  assert.equal(db[key], "external");
  assert.deepEqual([...data], [[fresh, "newer"]]);
});

test("Desktop IPC keeps revision chains per document and history rollback checks the current value", async t => {
  const slow = Promise.withResolvers();
  const docs = [create(0), create(0)];
  const expected = [];
  const histories = new Map();
  replace(t, "isTauri", true);
  replace(t, "window", { __TAURI_INTERNALS__: {
    async invoke(cmd, args) {
      if (cmd === "write_draft") {
        const d = JSON.parse(args.data);
        expected.push([d.id, args.expected]);
        if (d.id === docs[0].id && !args.expected) await slow.promise;
        return d.title;
      }
      if (cmd === "read_versions") return histories.get(args.id) ?? "[]";
      if (cmd === "write_versions") {
        assert.equal(args.expected, histories.get(args.id) ?? "[]");
        histories.set(args.id, args.data);
        return;
      }
      assert.fail(cmd);
    },
  } });
  const native = await import("../src/io.ts");
  const history = await import("../src/versions.ts");
  const first = native.save({ ...docs[0], title: "first" });
  const next = native.save({ ...docs[0], title: "next" });
  await native.save(docs[1]);
  assert.deepEqual(expected, [[docs[0].id, null], [docs[1].id, null]]);
  slow.resolve();
  await native.flushWrites();
  await Promise.all([first, next]);
  assert.deepEqual(expected.at(-1), [docs[0].id, "first"]);
  const rows = [{ label: "test", data: "{}", at: 1, locked: true }];
  const id = docs[0].id;
  await history.restoreHistory(id, rows);
  await history.checkpoint(id, "{}", "newer");
  await assert.rejects(history.restoreHistory(id, [], rows), /冲突/);
  assert.equal((await history.versions(id)).length, 2);
  await history.flushVersions();
});
