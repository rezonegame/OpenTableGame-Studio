import test from "node:test";
import assert from "node:assert/strict";
import { create, piece } from "../src/model.ts";
import { initial } from "../src/setup.ts";
import { collectCard, insertCard } from "../src/cardAsset.ts";
import { parseArchive, personal } from "../src/archive.ts";
import { archiveStamp, previousRestore, restoreSession } from "../src/restoreSession.ts";

async function fixture() {
  const source = create(1), target = create(1);
  const card = piece("北风", "card");
  source.items.push(card);
  const entry = collectCard(source, card);
  insertCard(target, entry, true);
  target.setup = initial(3);
  target.setup.supplies[0].stockId = "coins";
  const archive = parseArchive(JSON.stringify({
    format: "otgs.archive/1",
    created: 123,
    rows: [source, target].map(doc => ({
      doc, history: [{ data: JSON.stringify(doc), locked: true, at: 1, label: "已确认" }],
    })),
    personal: personal([{ id:"coins", count:7, name:"金币" }], [entry], null, [], null),
  }));
  const local = personal([{ id:"coins", count:2, name:"金币" }], [entry], null, [], null);
  const stamp = await archiveStamp(archive);
  const memory = new Map(), histories = new Map(), drafts = new Map();
  const raw = Object.fromEntries(Object.entries(local).map(([k, v]) => [k, JSON.stringify(v)]));
  const io = {
    storage: {
      getItem: key => memory.get(key) ?? null,
      setItem: (key, value) => memory.set(key, value),
      removeItem: key => memory.delete(key),
    },
    read: async k => raw[k],
    replace: async (k, value, expected) => {
      if (raw[k] !== expected) throw Error("stale");
      raw[k] = value;
    },
    history: async id => histories.get(id) ?? [],
    putHistory: async (id, value, expected) => {
      if (JSON.stringify(histories.get(id) ?? []) !== JSON.stringify(expected)) throw Error("history changed");
      if (value.length) histories.set(id, value);
      else histories.delete(id);
    },
    inspect: async () => ({ pending:false, ids:new Set(drafts.keys()) }),
    publish: async docs => docs.forEach(d => drafts.set(d.id, d)),
  };
  const state = () => Object.fromEntries(Object.entries(raw).map(([k,v]) => [k, JSON.parse(v)]));
  const plan = () => restoreSession(archive, false, state(), { ...raw }, io, stamp);
  return { plan, io, raw, histories, drafts, state, status: () => previousRestore(io.storage, stamp) };
}

test("Restore preflight and delayed confirmation leave changed personal data untouched", async () => {
  const l = await fixture();
  const plan = await l.plan();
  assert.equal(l.status(), undefined);
  l.raw.stock = "[]";
  await assert.rejects(plan.commit(), /更改/);
  assert.equal(l.raw.stock, "[]");
  assert.equal(l.histories.size + l.drafts.size, 0);
  l.io.inspect = async () => ({pending:true, ids:new Set()});
  await assert.rejects(l.plan(), /待恢复项目/);
});

test("Quota failure with confirmed absent drafts rolls back all owned writes", async () => {
  const l = await fixture();
  const original = l.state();
  l.io.publish = async () => { throw Error("Quota") };
  const plan = await l.plan();
  await assert.rejects(plan.commit(), /Quota/);
  assert.deepEqual(l.state(), original);
  assert.equal(l.status(), undefined);
  assert.equal(l.histories.size, 0);
  await assert.rejects(plan.commit(), /已执行/);
});

test("Unfinished journal retains versions and associations for restart without duplicate assets", async () => {
  const l = await fixture();
  const { publish, inspect } = l.io;
  let attempt;
  l.io.publish = async docs => {
    attempt = docs;
    l.io.inspect = async () => ({ pending:true, ids:new Set() });
    throw Error("journal left on disk");
  };
  await assert.rejects((await l.plan()).commit(), /保留历史/);
  assert.equal(l.histories.size, 2);
  assert.equal(l.status(), "interrupted");
  await assert.rejects(l.plan(), /待恢复项目/);
  // A user has resolved the journal without publishing any staged draft.
  Object.assign(l.io, { publish, inspect });
  l.io.putHistory = async () => { throw Error("must not write histories twice") };
  l.io.replace = async () => { throw Error("must not append duplicate assets") };
  const retry = await l.plan();
  assert.ok(retry.resume);
  const { group } = await retry.commit();
  assert.deepEqual(group, attempt);
  assert.equal(l.status(), "done");
  const { stock, library } = l.state();
  assert.equal(stock.length, 2);
  assert.equal(library.length, 2);
  assert.equal(library[1].card.source.doc, group[0].id);
  assert.equal(group[1].items.at(-1).assetLink.id, library[1].card.id);
  assert.equal(group[1].setup.supplies[0].stockId, stock[1].id);
  assert.deepEqual(JSON.parse(l.histories.get(group[1].id)[0].data), group[1]);
});

test("Lost completion reply never strips versions from published drafts", async () => {
  const l = await fixture();
  const publish = l.io.publish;
  l.io.publish = async docs => {
    await publish(docs);
    throw Error("lost reply");
  };
  await assert.rejects((await l.plan()).commit(), /请勿重复导入/);
  await assert.rejects(l.plan(), /已有|已找到/);
  assert.equal(l.status(), "interrupted");
  assert.equal(l.histories.size, 2);
  assert.equal(l.drafts.size, 2);
});

test("On interrupted partial rollback retry checks complete history before publishing", async () => {
  const l = await fixture();
  const { replace, putHistory } = l.io;
  l.io.replace = async (k, ...args) => {
    if (k === "library") throw Error("blocked");
    await replace(k, ...args);
  };
  l.io.putHistory = async (id, rows, prior) => {
    if (!rows.length) throw Error("interrupted rollback");
    await putHistory(id, rows, prior);
  };
  await assert.rejects((await l.plan()).commit(), /无法回退/);
  Object.assign(l.io, { replace, putHistory });
  assert.equal(l.status(), "interrupted");
  assert.equal(l.state().stock.length, 1);
  const old = l.histories.values().next().value[0];
  old.label = "external version";
  await assert.rejects((await l.plan()).commit(), /history changed/);
  assert.equal(old.label, "external version");
  assert.equal(l.drafts.size, 0);
  l.raw.stock = "[]";
  await assert.rejects(l.plan(), /无法安全续写/);
});

test("Receipt cleanup error after commit never causes rollback", async () => {
  const l = await fixture();
  l.io.storage.removeItem = () => { throw Error("locked") };
  const {warning} = await (await l.plan()).commit();
  assert.match(warning, /请勿重复导入/);
  assert.equal(l.histories.size, 2);
  assert.equal(l.drafts.size, 2);
  await assert.rejects(l.plan(), /已找到/);
});
