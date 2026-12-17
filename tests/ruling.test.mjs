import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  simulate,
  scenario,
  survey,
  instructions,
  concerns,
  validSequence,
} from "../src/engine.ts";
import { imported } from "../src/model.ts";
import { selectProfile } from "../src/setup.ts";
const sample = () =>
  imported(
    readFileSync(
      new URL("../examples/tidal-council-05.json", import.meta.url),
      "utf8",
    ),
  );
function game() {
  const d = sample();
  return scenario(d, d.sequence);
}
test("Shared defeat overrides score target and pending review at exact boundaries", () => {
  const c = game();
  c.phases = c.phases.slice(0, 1);
  c.phases[0].moves[0].draw = "";
  c.resources[4].start = c.goal = 3;
  for (const n of [1, 2, 5, 6]) {
    c.resources[3].start = n + 2;
    const g = simulate(c, 42, [0]);
    assert.ok(g.done);
    assert.equal(!!g.failure, n < 6);
    assert.equal(g.pending, n === 6);
    assert.deepEqual(g.winners, []);
    if (n === 6) {
      const ranked = simulate(c, 42, [0], undefined, [0, 3, 3, 0]);
      assert.deepEqual(ranked.winners, [2, 3]);
      assert.ok(simulate(c, 42, [0], undefined, [0]).invalid);
    }
  }
  c.resources[3].start = 1;
  assert.ok(simulate(c, 1, []).failure);
  assert.match(instructions(c), /全员失败/);
  assert.match(instructions(c), /待人工裁定/);
});
test("No voluntary pass on a required turn; no legal move stops and counts one opportunity", () => {
  const c = game();
  assert.ok(simulate(c, 42, [-1]).invalid);
  c.phases[0].moves[0].effects[0].min = 9;
  const a = survey(c, 42, 1, "random");
  a.run(0);
  const r = a.summary();
  assert.equal(r.stalled, 1);
  assert.deepEqual(r.visits, [1, 0, 0, 0]);
  assert.equal(r.forced[0], 1);
  assert.ok(simulate(c, r.example.seed, r.example.choices).stalled);
});
test("Sealed bids settle once, undo hides them again, ties favor lower reward then initiative", () => {
  const c = game();
  c.phases = [c.phases[1]];
  const path = [2, 1, 2, 0];
  const g = simulate(c, 42, path.slice(0, 3));
  assert.equal(g.submitted, 3);
  assert.deepEqual(g.slots[0], [5, 5, 5, 5]);
  assert.equal(g.log.length, 0);
  assert.ok(simulate(c, 42, [-1]).invalid);
  const after = simulate(c, 42, path);
  assert.deepEqual(after.slots[0], [3, 4, 3, 5]);
  assert.deepEqual(after.slots[4], [1, 0, 0, 0]);
  assert.match(after.log[0], /揭示/);
  assert.deepEqual(
    simulate(c, 42, [...path, 1, 0, 0, 1]).slots[4],
    [1, 1, 0, 0],
  );
  assert.deepEqual(simulate(c, 42, path.slice(0, 3)), g);
  c.rotate = false;
  assert.deepEqual(
    simulate(c, 42, [...path, 1, 1, 0, 0]).slots[4],
    [1, 1, 0, 0],
  );
  c.resources[0].start = 0;
  assert.ok(simulate(c, 42, [1]).invalid);
});
test("Draw effects, discards, reshuffle and replay preserve resources", () => {
  const c = game();
  c.phases = c.phases.slice(0, 1);
  const p = c.piles.find((v) => v.name === "潮汐");
  p.cards = [{ ...p.cards.find((v) => v.name === "回流"), n: 1 }];
  c.recycle = ["潮汐"];
  const g = simulate(c, 42, [0, 0]);
  assert.equal(g.slots[3][0], 6);
  assert.match(g.log[1], /洗回/);
  assert.deepEqual(simulate(c, 42, [0]).slots[3], [7]);
  c.recycle = [];
  assert.ok(simulate(c, 42, [0]).stalled);
});
test("Three and four seat simulations reproduce partial and complete verdicts", () => {
  for (const i of [0, 1]) {
    const d = sample();
    selectProfile(d, i);
    const c = scenario(d, d.sequence);
    assert.deepEqual(concerns(c), []);
    const a = survey(c, 42, 100, "random");
    for (let j = 0; j < 100; j++) {
      a.run(j);
      const auto = simulate(c, 42 + j, [], "random"),
        manual = simulate(c, 42 + j, auto.path);
      assert.deepEqual(manual.slots, auto.slots);
      assert.equal(manual.verdict, auto.verdict);
      assert.deepEqual(manual.winners, []);
    }
    const r = a.summary();
    assert.equal(r.failed + r.pending, 100);
    if (r.lossExample)
      assert.ok(simulate(c, r.lossExample.seed, r.lossExample.choices).failure);
  }
});
test("Malformed extensions and broken bindings cannot execute", () => {
  const s = sample().sequence;
  for (const patch of [
    { floors: [null] },
    { triggers: [{}] },
    { recycle: [1] },
    { review: 3 },
    { run: { key: "", seed: 1, choices: [], bonus: [Infinity] } },
  ])
    assert.equal(validSequence({ ...s, ...patch }), false);
  s.phases[1].bid.max = 21;
  assert.equal(validSequence(s), false);
  const c = game();
  c.resources[3].shared = false;
  c.triggers[0].card = "unavailable";
  c.phases[1].bid.reward = c.phases[1].bid.pay;
  assert.ok(concerns(c).length >= 3);
});
