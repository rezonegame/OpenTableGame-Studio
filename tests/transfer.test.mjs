import { test } from "node:test";
import assert from "node:assert/strict";
import { create, imported, manifest } from "../src/model.ts";
import { proposal, propose, compareProposal } from "../src/transfer.ts";
import { sequence, phase, move, resource } from "../src/engine.ts";

function setup() {
  const d = create(11);
  const goods = resource("货物", 1),
    vp = resource("声望", 0, 1);
  d.sequence = {
    ...sequence(),
    resources: [goods, vp],
    phases: [phase("交付")],
  };
  d.sequence.phases[0].moves = [
    move("加急", [{ id: goods.id, min: 2, delta: -2 }]),
  ];
  const src = { label: "复盘", to: "新增行动", text: "普通交货" };
  const v = proposal(d, src);
  v.effects = [
    { id: goods.id, min: 0, delta: -1 },
    { id: vp.id, min: 0, delta: 1 },
  ];
  return { d, src, v };
}
test("Dry run, rule linking and candidate simulation leave the starting draft unchanged", async () => {
  const { d, src, v } = setup();
  v.link = true;
  const before = JSON.stringify(d);
  const result = propose(d, src, v);
  const scores = await compareProposal(
    d,
    result,
    () => false,
    () => {},
  );
  assert.ok(scores[1].percent < scores[0].percent);
  assert.equal(JSON.stringify(d), before);
  const updated = imported(JSON.stringify({ ...d, ...result.patch }));
  assert.equal(updated.sequence.phases[0].moves.length, 2);
  assert.equal(updated.rules.trim(), "[[流程]]");
  assert.match(result.after, /声望 \+1/);
  assert.equal(
    await compareProposal(
      d,
      result,
      () => true,
      () => {},
    ),
    undefined,
  );
});
test("Reject invalid phase, resource, duplicate move and missing action instructions", () => {
  const { d, src, v } = setup();
  for (const change of [
    { stage: 55 },
    { title: "加急" },
    { effects: [...v.effects, ...v.effects] },
    { effects: [] },
    { effects: [{ id: "bad", min: 0, delta: 1 }] },
  ])
    assert.throws(() => propose(d, src, { ...v, ...change }));
});
test("Card revision keeps identity and layout and recomputes pending copies", () => {
  const d = create(1),
    card = d.items[0];
  card.n = 4;
  d.made[card.id] = { key: manifest(d)[0].key, n: 4 };
  const src = { label: "复盘", text: "新效果", to: "更新牌文" };
  const plan = propose(d, src, proposal(d, src));
  assert.equal(manifest(d)[0].n, 0);
  assert.equal(manifest({ ...d, ...plan.patch })[0].n, 4);
  assert.equal(plan.patch.items[0].id, card.id);
  assert.equal(plan.patch.items[0].layout, card.layout);
  assert.notEqual(card.text, plan.patch.items[0].text);
});
test("Note to card or hex retains original and a followable baseline; schema limits apply", () => {
  const d = create(0),
    p = d.items[0];
  p.text = "起始想法";
  for (const to of [
    "新增卡牌",
    "新增板块",
    "待验证问题",
    "新增便签",
    "追加规则",
  ]) {
    const src = { label: "画板", title: p.title, text: p.text, to, object: p },
      v = proposal(d, src);
    v.shape = "hex";
    v.quantity = 3;
    const plan = propose(d, src, v);
    const after = imported(JSON.stringify({ ...d, ...plan.patch }));
    assert.equal(d.items.length, 1);
    assert.equal(d.atlas, undefined);
    if (to === "新增板块" || to === "新增卡牌") {
      const item =
        to === "新增板块" ? after.atlas.tiles[0] : after.items.at(-1);
      assert.equal(item.sourceId, p.id);
      assert.equal(item.baseline.text, p.text);
      assert.equal(item.n, 3);
      assert.throws(() => propose(d, src, { ...v, quantity: 100 }));
    }
  }
});
