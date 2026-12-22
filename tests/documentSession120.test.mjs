import test from "node:test";
import assert from "node:assert/strict";
import { setTimeout as delay } from "node:timers/promises";
import { nextTick, ref } from "vue";
import { initialLayout } from "../src/layout.ts";
import { create, piece } from "../src/model.ts";
import { planCounts } from "../src/quantityPlan.ts";
import { useDocumentSession } from "../src/useDocumentSession.ts";

function workspace(rows = [], options = {}) {
  const writes = [], checkpoints = [], keys = new Map();
  const state = { doc: ref(), docs: ref(rows), selected: ref(""), status: ref("") };
  const session = useDocumentSession({
    ...state,
    storage: { getItem: key => keys.get(key), setItem: (key, value) => keys.set(key, value) },
    checkpoint: async (id, data) => checkpoints.push([id, JSON.parse(data)]),
    save: async (d, data) => writes.push([d.id, JSON.parse(data)]),
    report: assert.fail, reason: String, saved() {},
    ...options,
  });
  return { ...state, ...session, writes, checkpoints, keys };
}


test("Split undo restores the common data without changing the current editor", () => {
  const d = create(8);
  const w = workspace([d]);
  w.activate(d);
  w.doc.value.rules = "风暴来临";
  w.changeTool(2);
  assert.equal(w.stepHistory(true,true).rules, "");
  assert.equal(w.doc.value.tool, 2);
  w.changeTool(7);
  assert.equal(w.stepHistory(false,true).rules, "风暴来临");
  assert.equal(w.doc.value.tool, 7);
  assert.ok(w.doc.value.atlas);
  w.leave();
});

test("Opening, browsing and reopening a saved draft preserve its date, file and undo history", async () => {
  const source = create(0);
  source.date = 123;
  source.items.push({ ...piece("角色", "card"), n: 6, countLink: { formula: "人数" } });
  const w = workspace([structuredClone(source)]);
  w.activate(w.docs.value[0]);
  await nextTick();
  for (const tool of [2, 1, 6, 7, 10, 11]) {
    w.changeTool(tool);
    await nextTick();
    assert.equal(w.status.value, "已自动保存");
  }
  assert.equal(w.doc.value.date, source.date);
  assert.equal(w.doc.value.items.at(-1).n, 2);
  assert.equal(w.undo.value.length, 0);
  assert.equal(w.checkpoints.length, 0);
  w.leave();
  assert.equal(w.writes.length, 0);
  assert.equal(w.keys.get("otgs.tool." + source.id), "11");
  const reopened = workspace([source], { storage: { getItem: key => w.keys.get(key) } });
  reopened.activate(source);
  assert.equal(reopened.doc.value.tool, 11);
  assert.ok(reopened.doc.value.setup);
  reopened.leave();
  assert.equal(reopened.writes.length, 0);
});

test("A single edit following navigation is saved once even with unavailable layout storage", async () => {
  const d = create(0), w = workspace([d], {
    storage: { getItem: () => "888", setItem() { throw Error("unavailable"); } },
  });
  w.activate(d);
  assert.equal(w.doc.value.tool, 0);
  w.changeTool(2);
  w.doc.value.rules = "起手五张";
  await nextTick();
  assert.equal(w.status.value, "待保存");
  await delay(400);
  assert.equal(w.writes.length, 1);
  assert.equal(w.writes[0][1].rules, "起手五张");
  assert.equal(w.status.value, "已自动保存");
  assert.equal(w.undo.value.length, 1);
  w.leave();
  assert.equal(w.writes.length, 1);
});

test("A changed project binding is persisted exactly once, revisiting a synchronized draft is read-only", async () => {
  const source = create(1), target = create(1);
  source.project = target.project = { id: "workshop", name: "雾港" };
  source.price = 5;
  target.bindings = [{ source: source.id, name: "价格", last: target.price }];
  const w = workspace([source, target]);
  assert.deepEqual(w.activate(target), ["价格"]);
  assert.equal(w.doc.value.price, 5);
  w.activate(source);
  assert.deepEqual(w.activate(target), []);
  w.leave();
  await nextTick();
  assert.equal(w.writes.length, 1);
  assert.equal(w.writes[0][1].price, 5);
  assert.equal(w.checkpoints.length, 1);
});

test("A new document is saved once, even when switching tabs in the initial tick", async () => {
  const w = workspace(), a = create(1), b = create(2);
  w.activate(a);
  w.activate(b);
  w.activate(a);
  w.leave();
  await nextTick();
  assert.deepEqual(w.writes.map(([id]) => id), [a.id, b.id]);
  assert.equal(w.status.value, "本地草稿");
  assert.equal(w.tabs.value.length, 2);
});

test("Same-tick edits survive tab switches, with independent undo/redo and live tab pointers", async () => {
  const a = create(0), b = create(2), w = workspace([a, b]);
  w.activate(a);
  w.selected.value = a.items[0].id;
  w.doc.value.rules = "甲";
  w.activate(b);
  w.doc.value.rules = "乙";
  await nextTick();
  assert.equal(w.status.value, "待保存");
  w.activate(a);
  assert.equal(w.selected.value, a.items[0].id);
  assert.deepEqual(w.writes.map(([id, d]) => [id, d.rules]), [[a.id, "甲"], [b.id, "乙"]]);
  assert.equal(w.stepHistory(true).rules, "");
  assert.equal(w.tabs.value[0], w.doc.value);
  assert.equal(w.docs.value.find(d => d.id === a.id), w.doc.value);
  w.activate(w.tabs.value[1]);
  assert.equal(w.doc.value.rules, "乙");
  assert.equal(w.redo.value.length, 0);
  assert.equal(w.stepHistory(true).rules, "");
  w.activate(w.tabs.value[0]);
  assert.equal(w.stepHistory(false).rules, "甲");
  assert.equal(w.doc.value.id, a.id);
  await nextTick();
  await delay(380);
  assert.equal(w.writes.length, 5);
  assert.deepEqual(w.checkpoints.map(([id]) => id), [a.id, b.id]);
});

test("Two views share one undo step and navigation preserves redo", async () => {
  const d = create(0), w = workspace([d]);
  w.activate(d);
  const main = w.doc.value, side = w.tabs.value[0];
  main.items.push(piece("税收", "card"));
  side.rules = "每回合征收两枚金币。";
  w.changeTool(1);
  w.journal();
  await w.flush();
  assert.equal(w.undo.value.length, 1);
  assert.equal(w.writes.length, 1);
  assert.equal(w.stepHistory(true).tool, 0);
  assert.equal(w.doc.value.items.length, 1);
  assert.equal(w.doc.value.rules, "");
  w.changeTool(7);
  await nextTick();
  assert.equal(w.redo.value.length, 1);
  assert.equal(w.stepHistory(false).items[1].title, "税收");
  assert.equal(w.doc.value.tool, 1);
  assert.equal(w.doc.value.rules, "每回合征收两枚金币。");
});

test("Pending batch quantities use the restored reactive draft's identity", () => {
  const d = create(1), w = workspace([d]);
  w.activate(d);
  const plan = planCounts(w.doc.value.items, 1);
  w.confirmCounts(plan);
  w.stepHistory(true);
  assert.equal(w.pendingCounts.get(w.doc.value), plan);
  w.stepHistory(false);
  assert.equal(w.pendingCounts.has(w.doc.value), false);
  assert.equal(w.doc.value.items[0].n, plan.rows[0].to);
});

test("Only the newest save result counts, including after switching or closing the failed tab", async () => {
  const a = create(0), b = create(2), requests = [];
  const w = workspace([a, b], {
    save(d, data) {
      const request = Promise.withResolvers();
      requests.push({ ...request, id: d.id, data });
      return request.promise;
    },
  });
  w.activate(a);
  w.doc.value.rules = "旧稿";
  const first = w.flush();
  w.doc.value.rules = "新稿";
  const second = w.flush();
  w.activate(b);
  requests[0].resolve();
  await first;
  assert.ok(w.writing.has(a.id));
  requests[1].reject(Error("Quota"));
  await second;
  assert.equal(w.status.value, "已自动保存");
  assert.equal(JSON.parse(w.failures.get(a.id).data).rules, "新稿");
  w.forget(a.id);
  w.activate(a);
  assert.equal(w.status.value, "保存失败");
  assert.equal(requests.length, 2);
  const retry = w.flush(true);
  requests[2].resolve();
  await retry;
  assert.equal(w.failures.size, 0);
  assert.equal(w.status.value, "已自动保存");
  w.doc.value.rules = "第三稿";
  const third = w.flush();
  w.doc.value.rules = "第四稿";
  await nextTick();
  requests[3].resolve();
  await third;
  assert.equal(w.status.value, "待保存");
  const fourth = w.flush();
  requests[4].resolve();
  await fourth;
  assert.equal(JSON.parse(requests[4].data).rules, "第四稿");
});

test("Restoring and forgetting a document discard its old stacks and pending work", async () => {
  const d = create(1), saved = structuredClone(d), w = workspace([d]);
  w.activate(d);
  for (let i = 1; i <= 72; i++) {
    w.doc.value.rules = "修订 " + i;
    w.journal();
  }
  assert.equal(w.undo.value.length, 60);
  const oldUndo = w.undo.value;
  w.pendingCounts.set(w.doc.value, planCounts(w.doc.value.items, 1));
  const prior = w.doc.value;
  w.restoreDraft(saved);
  assert.equal(w.doc.value.rules, "");
  assert.equal(w.pendingCounts.has(prior), false);
  assert.equal(oldUndo.length, 0);
  assert.equal(w.undo.value.length, 0);
  w.doc.value.rules = "已校对";
  w.leave();
  w.forget(d.id);
  w.activate(w.docs.value[0]);
  assert.equal(w.doc.value.rules, "已校对");
  assert.equal(w.undo.value.length, 0);
  assert.equal(w.redo.value.length, 0);
  await nextTick();
  assert.equal(w.writes.length, 2);
});

test("Typing in a large deck does not traverse unrelated layouts on every tick", async () => {
  const d = create(1);
  d.items = Array.from({ length: 2005 }, (_, i) => piece(String(i), "card"));
  d.items[0].layout = initialLayout();
  let reads = 0;
  const layout = initialLayout();
  Object.defineProperty(d.items.at(-1), "layout", {
    enumerable: true, get() { reads++; return layout; },
  });
  const w = workspace([d]);
  w.activate(d);
  await nextTick();
  reads = 0;
  for (const letter of "起手五张") {
    w.doc.value.items[0].layout.layers[0].text += letter;
    await nextTick();
    assert.equal(w.status.value, "待保存");
  }
  assert.equal(reads, 0);
  await w.flush();
  await nextTick();
  assert.equal(w.writes.length, 1);
  assert.match(w.writes[0][1].items[0].layout.layers[0].text, /起手五张$/);
  assert.ok(reads <= 2, "the timestamp update should not traverse the deck again");
  w.leave();
});

test("Adding, replacing, removing and reordering cards keeps nested edits observable", async () => {
  const d = create(1), w = workspace([d]);
  d.items = [];
  w.activate(d);
  await nextTick();
  const live = w.doc.value;
  async function edit(mutate) {
    const n = w.writes.length;
    mutate();
    await nextTick();
    assert.equal(w.status.value, "待保存");
    await w.flush();
    await nextTick();
    assert.equal(w.writes.length, n + 1);
    assert.deepEqual(w.writes.at(-1)[1], JSON.parse(JSON.stringify(live)));
  }
  await edit(() => live.items.push(...Array.from({ length: 37 }, (_, i) => piece(String(i), "card"))));
  await edit(() => { live.items.at(-1).layout = initialLayout(); });
  await edit(() => { live.items.reverse(); });
  await edit(() => { live.items[0].layout.layers[0].text = "重排"; });
  await edit(() => { live.items = live.items.map(p => ({ ...p })); live.items[16].title = "替换"; });
  await edit(() => { live.items[16].text = "替换后继续修改"; });
  await edit(() => { live.items.splice(1); });
  await edit(() => { live.items[0].layout.layers[0].text = "只剩一张"; });
  await edit(() => { live.items.length = 0; });
  await edit(() => { live.items.push(piece("重建", "card")); });
  await edit(() => { live.items[0].countLink = { formula: "价格" }; });
  await edit(() => { live.price++; });
  assert.equal(live.items[0].n, live.price);
  await edit(() => { live.chapters = [{ name: "终局", body: "", players: 0 }]; });
  await edit(() => { live.chapters[0].body = "计分"; });
  await edit(() => { delete live.chapters; });
  w.leave();
});

test("Continuous changes save within three seconds, then settle after 320ms idle", async t => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const d = create(2), w = workspace([d]);
  w.activate(d);
  await nextTick();
  for (let i = 0; i < 15; i++) {
    w.doc.value.rules += "字";
    await nextTick();
    assert.equal(w.writes.length, 0);
    t.mock.timers.tick(200);
  }
  await nextTick();
  assert.equal(w.writes.length, 1);
  assert.equal(w.writes[0][1].rules.length, 15);
  w.doc.value.rules += "。";
  await nextTick();
  t.mock.timers.tick(319);
  assert.equal(w.writes.length, 1);
  t.mock.timers.tick(1);
  await nextTick();
  assert.equal(w.writes.length, 2);
  assert.equal(w.writes[1][1].rules, w.doc.value.rules);
  assert.equal(w.status.value, "已自动保存");
  assert.equal(w.undo.value.length, 2);
  t.mock.timers.tick(3000);
  assert.equal(w.writes.length, 2);
  w.leave();
});

test("Explicit flush and switching tabs cancel both timers, even when the old draft failed to save", async t => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const a = create(1), b = create(1), attempts = [];
  const w = workspace([a, b], {
    async save(d, data) {
      attempts.push([d.id, JSON.parse(data).rules]);
      if (attempts.length === 1) throw Error("Quota");
    },
  });
  w.activate(a);
  w.doc.value.rules = "甲";
  await nextTick();
  await w.flush();
  assert.equal(w.status.value, "保存失败");
  w.activate(b);
  await nextTick();
  w.doc.value.rules = "乙";
  await nextTick();
  w.activate(a);
  await nextTick();
  assert.equal(w.status.value, "保存失败");
  w.doc.value.rules += "修订";
  await w.flush(true);
  await nextTick();
  t.mock.timers.tick(4000);
  await nextTick();
  assert.deepEqual(attempts, [[a.id, "甲"], [b.id, "乙"], [a.id, "甲修订"]]);
  assert.equal(w.failures.size, 0);
  assert.equal(w.status.value, "已自动保存");
  w.leave();
});
