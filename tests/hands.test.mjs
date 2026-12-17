import test from "node:test";
import assert from "node:assert/strict";
import { beacons } from "../src/beacons.ts";
import {
  scenario,
  concerns,
  simulate,
  validSequence,
  survey,
  instructions,
} from "../src/engine.ts";
import { selectProfile } from "../src/setup.ts";
import { imported } from "../src/model.ts";

function make(profile = 0) {
  const d = beacons();
  selectProfile(d, profile);
  return scenario(d, d.sequence);
}
test("Hidden deal, cost, replacement and replay", () => {
  const c = make();
  assert.deepEqual(concerns(c), []);
  const g = simulate(c, 42, [0]);
  assert.deepEqual(
    g.hands.map((h) => h.length),
    [3, 3],
  );
  assert.equal(g.piles[0].left, 10);
  assert.equal(g.blocked[3], "手中没有这张牌");
  assert.ok(simulate(c, 42, [0, 3]).invalid);
  const after = simulate(c, 42, [0, 0]);
  assert.deepEqual(after.slots, [[15], [1, 2], [1, 0]]);
  assert.equal(after.piles[0].discarded, 1);
  assert.equal(after.hands[0].length, 3);
  assert.deepEqual(after.hands[1], g.hands[1]);
  assert.deepEqual(simulate(c, 42, [0]), g);
  assert.match(instructions(c), /起始 3 张/);
});
test("A held card only triggers on play; cap and empty deck block rather than spending costs", () => {
  const c = make();
  const m = c.phases[1].moves[0];
  c.triggers = [{ card: m.play, id: c.resources[2].id, delta: 3 }];
  assert.equal(simulate(c, 42, [0]).scores[0], 0);
  assert.equal(simulate(c, 42, [0, 0]).scores[0], 4);
  delete m.play;
  assert.match(simulate(c, 42, [0]).blocked[0], /上限/);
  m.effects = [];
  c.hand.start = 0;
  c.hand.limit = 5;
  c.piles[0].cards = [{ ...c.piles[0].cards[0], n: 1 }];
  c.phases = [c.phases[1]];
  c.phases[0].moves = [m];
  const g = simulate(c, 42, [0]);
  assert.equal(g.piles[0].left, 0);
  assert.match(g.blocked[0], /余牌不足/);
  assert.ok(simulate(c, 42, [0, 0]).invalid);
});
test("Recycling never duplicates private cards across players or discards", () => {
  for (const profile of [0, 1]) {
    const c = make(profile);
    assert.deepEqual(concerns(c), []);
    if (profile === 0) for (const card of c.piles[0].cards) card.n = 2;
    const batch = survey(c, 42, 100, "random");
    let recycled = false;
    for (let seed = 1; seed <= 100; seed++) {
      batch.run(seed - 1);
      const g = simulate(c, seed, [], "random"),
        replay = simulate(c, seed, g.path);
      assert.deepEqual(g.hands, replay.hands);
      assert.deepEqual(g.piles, replay.piles);
      assert.deepEqual(g.scores, replay.scores);
      const p = g.piles[0];
      for (const [i, card] of p.cards.entries()) {
        assert.equal(
          p.counts[i] +
            p.discard[i] +
            g.hands.flat().filter((id) => id === card.id).length,
          card.n,
        );
      }
      if (replay.log.some((x) => x.includes("洗回"))) recycled = true;
    }
    assert.ok(recycled);
    assert.equal(batch.summary().stalled, 0);
  }
});
test("Trace branches round-trip independently and reject unbounded data", () => {
  const d = beacons(),
    s = d.sequence;
  s.run = { key: JSON.stringify(scenario(d, s)), choices: [0, 0], seed: 42 };
  s.branches = [{ ...s.run, name: "保灯" }];
  const copy = imported(JSON.stringify(d));
  copy.sequence.run.choices.pop();
  assert.deepEqual(copy.sequence.branches[0].choices, [0, 0]);
  assert.equal(
    copy.sequence.run.key,
    JSON.stringify(scenario(copy, copy.sequence)),
  );
  for (const patch of [
    { branches: Array(13).fill(s.branches[0]) },
    { branches: [{ ...s.branches[0], choices: [32] }] },
    { hand: null },
    { hand: { pile: "值守牌", start: 1, limit: 31 } },
  ])
    assert.equal(validSequence({ ...s, ...patch }), false);
  s.hand.start = 20;
  assert.ok(concerns(scenario(d, s)).length >= 2);
  delete s.hand;
  assert.match(concerns(scenario(d, s)).join(), /手牌/);
});

import { openingChance } from "../src/engine.ts";
test("Exact opening odds respect zero, guaranteed and invalid hands", () => {
  assert.equal(openingChance(16, 5, 3), 1 - 165 / 560);
  assert.equal(openingChance(3, 1, 3), 1);
  assert.equal(openingChance(3, 0, 3), 0);
  assert.equal(openingChance(3, 1, 0), 0);
  assert.equal(openingChance(3, 1, 4), undefined);
});
