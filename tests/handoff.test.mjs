import { editorContext } from "../src/editorContext.ts";
import test from "node:test";
import assert from "node:assert/strict";
import { create, imported, resolved } from "../src/model.ts";
import { sequence, scenario } from "../src/engine.ts";
import { initial } from "../src/setup.ts";
import { ruleCopy, rulePatch, ruleTargets, tableSnapshot, trialDraft } from "../src/handoff.ts";

function source() {
  const d = create(11);
  d.setup = initial(7);
  d.sequence = sequence();
  d.rules = "保留正文";
  d.chapters = [
    { name: "准备", body: "原文", players: 0 },
    { name: "四人局", body: "", players: 4 },
  ];
  return d;
}

test("Rule preview uses current profile, appends only to the chosen chapter, and survives round trip", () => {
  const d = source();
  const before = JSON.stringify(d);
  const text = ruleCopy(d, scenario(d, d.sequence));
  assert.match(text, /2 人标准局/);
  assert.match(text, /初始 7/);
  assert.match(text, /进货/);
  assert.deepEqual(ruleTargets(d, text).map(t => t.reason), ["", "", "仅限 4 人"]);
  for (const index of [-2, 1, 99]) assert.equal(rulePatch(d, index, text), undefined);
  const patch = rulePatch(d, 0, text);
  assert.equal(JSON.stringify(d), before);
  const after = imported(JSON.stringify({ ...d, ...patch }));
  assert.equal(after.rules, d.rules);
  assert.equal(after.chapters[0].body, "原文\n\n" + text);
  assert.deepEqual(after.chapters[1], d.chapters[1]);
  assert.equal(rulePatch(after, 0, text), undefined);
  assert.equal(ruleTargets(after, text)[1].reason, "已添加");
  after.setup.profiles[0].coins = 12;
  assert.match(resolved(after), /初始 7/);
});

test("Rule copies remain static, even for token-like names, and reject targets with a live link", () => {
  const d = source();
  d.sequence.phases[0].name = "回合[[流程]]{价格}";
  const text = ruleCopy(d, scenario(d, d.sequence));
  assert.ok(!text.includes("[[流程]]") && !text.includes("{价格}"));
  const patch = rulePatch(d, -1, text);
  assert.equal(patch.rules, "保留正文\n\n" + text);
  assert.equal(rulePatch({ ...d, ...patch }, -1, text), undefined);
  d.rules += "[[流程]]";
  assert.equal(rulePatch(d, -1, text), undefined);
});

test("Experiments preserve manual notes, suppress duplicate blocks, and do not submit feedback", () => {
  const d = source();
  d.playDraft = "保留真人记录";
  const initial = trialDraft(d, "资源收支", "终局总计 10");
  assert.match(initial, /^保留真人记录\n\n待验证 · 资源收支 · 2 人标准局/);
  d.playDraft = initial;
  const other = trialDraft(d, "资源收支", "终局总计 1");
  assert.notEqual(initial, other);
  d.playDraft = other;
  assert.equal(trialDraft(d, "资源收支", "终局总计 10"), other);
  assert.deepEqual(d.plays, []);
});

test("A table observation keeps the original selected object and does not change the main play draft", () => {
  const d = source();
  const zone = { id:"a", x:55, y:90, name:"营地", w:30, h:30, role:"piece", round:false };
  d.table = { w:800, h:900, players:2, objects:[zone] };
  d.playDraft = "下次要问的问题";
  const note = tableSnapshot(d, zone);
  zone.x = 99;
  d.table.objects = [];
  d.plays.push({ ...note, text:"试摆 · 提示不足", date:Date.now() });
  const after = imported(JSON.stringify(d));
  assert.equal(after.playDraft, d.playDraft);
  assert.match(after.plays[0].configuration, /1 个摆件 · 营地 \(55, 90\)/);
});

test("Transient editor state is separated by document instance and never serialized", () => {
  const d = source();
  const before = JSON.stringify(d);
  editorContext(d).table = { selected:"test", zoom:123, fitted:false };
  editorContext(d).analysisOpen = true;
  assert.equal(editorContext(d).table.selected,"test");
  assert.deepEqual(editorContext(imported(before)), {});
  assert.equal(JSON.stringify(d),before);
});
