import { test } from "node:test";
import assert from "node:assert/strict";
import { create, imported, resolved } from "../src/model.ts";
import {
  scenario,
  stacks,
  concerns,
  simulate,
  survey,
  sequence,
} from "../src/engine.ts";
import { expedition } from "../src/expedition.ts";
import { csv, targets, preview, commit } from "../src/batch.ts";
import { selectProfile } from "../src/setup.ts";
import { plan } from "../src/atlas.ts";
import { bundle, unpack } from "../src/project.ts";
test("Deck references and per-player configs use single table quantities", () => {
  const d = expedition();
  assert.match(resolved(d), /路标 · 3 张冰川、3 张石塔、4 张松林/);
  d.setup.mode = "multi";
  selectProfile(d, 1);
  assert.match(resolved(d), /路标 · 6 张冰川、6 张石塔、8 张松林/);
  assert.equal(stacks(d).size, 2);
  assert.equal(plan(d).boards[0].width, 180);
  const v = unpack(bundle("远征", [d]))[0];
  assert.deepEqual(scenario(v, v.sequence), scenario(d, d.sequence));
});
test("Replay respects turn order, shared costs, profile overrides and nonreplacement", () => {
  const d = expedition(),
    c = scenario(d, d.sequence),
    steps = [0, 0, 1, 0, 1];
  assert.deepEqual(concerns(c), []);
  const g = simulate(c, 42, steps);
  assert.equal(g.round, 2);
  assert.equal(g.actor, 1);
  assert.deepEqual(g.scores, [3, 1]);
  assert.deepEqual(g.slots, [[4, 7], [11], [1, 1], [3, 1]]);
  assert.deepEqual(
    g.piles.map((p) => p.left),
    [4, 9],
  );
  assert.deepEqual(simulate(c, 42, steps), g);
  d.sequence.run = { seed: 42, key: JSON.stringify(c), choices: steps };
  const d2 = imported(JSON.stringify(d));
  assert.equal(d2.sequence.run.key, JSON.stringify(scenario(d2, d2.sequence)));
  d2.price = 3;
  assert.notEqual(
    d2.sequence.run.key,
    JSON.stringify(scenario(d2, d2.sequence)),
  );
});
test("Illegal action does not spend a resource or advance turn", () => {
  const d = expedition();
  d.price = 9;
  const c = scenario(d, d.sequence),
    g = simulate(c, 123, [0, 0]);
  assert.ok(g.invalid);
  assert.equal(g.actor, 0);
  assert.equal(g.log.length, 1);
  assert.match(g.blocked[0], /还差 3/);
  c.resources[1].start = 18;
  assert.ok(simulate(c, 123, [-1, 1]).invalid);
  c.phases[1].moves[0].effects[0].id = "deleted";
  assert.ok(concerns(c).some((x) => x.includes("缺少资源")));
});
test("Ties, early victory, end of game and blocked pile are explicit", () => {
  const d = expedition(),
    c = scenario(d, d.sequence);
  c.goal = 3;
  let g = simulate(c, 42, [0, 0, 0, 0]);
  assert.equal(g.done, true);
  assert.deepEqual(g.winners, [1]);
  c.goal = 0;
  c.rounds = 1;
  g = simulate(c, 42, [-1, -1, -1, -1, -1]);
  assert.deepEqual(g.winners, [1, 2]);
  assert.ok(g.done);
  c.piles[0].cards = [];
  assert.ok(concerns(c).length);
  assert.ok(simulate(c, 42, [0]).invalid);
});
test("Survey counts forced passes, splits tied wins and reproduces a trace", () => {
  const d = create(11);
  d.sequence = sequence();
  d.sequence.phases[0].moves = [];
  const c = scenario(d, d.sequence),
    batch = survey(c, 7, 50, "random");
  for (let i = 0; i < 50; i++) batch.run(i);
  const r = batch.summary();
  assert.deepEqual(r.forced, [400, 400]);
  assert.equal(r.draws, 50);
  assert.deepEqual(
    r.players.map((p) => p.win),
    [0.5, 0.5],
  );
  assert.equal(r.example.choices.length, 0);
  assert.ok(!simulate(c, r.example.seed, r.example.choices).done);
  const ex = expedition(),
    sample = scenario(ex, ex.sequence);
  for (const mode of ["priority", "random"])
    for (let seed = 1; seed <= 64; seed++) {
      const auto = simulate(sample, seed, [], mode);
      const manual = simulate(sample, seed, auto.path);
      assert.ok(manual.done && !manual.invalid);
      assert.deepEqual(manual.piles, auto.piles);
      assert.deepEqual(manual.scores, auto.scores);
    }
});
test("Imported configurations reject malformed or unbounded input", () => {
  for (const edit of [
    (s) => (s.rounds = 100),
    (s) => (s.phases[0].moves[0].amount = -1),
    (s) => (s.resources[1].id = s.resources[0].id),
    (s) => (s.run = { key: "", seed: 2, choices: [-2] }),
    (s) => (s.phases[0].moves[0].effects[0].delta = 0.3),
  ]) {
    const d = expedition();
    edit(d.sequence);
    assert.throws(() => imported(JSON.stringify(d)));
  }
});
test("CSV preserves deck assignments when omitted and reports pile-only edits", () => {
  const d = expedition(),
    p = d.items[0];
  assert.ok(preview(d, csv(targets(d))).every((r) => !r.changed));
  const partial = preview(d, "ID,名称,牌堆\n" + p.id + ",晴空,事件");
  assert.equal(partial[0].changed, true);
  commit(d, partial);
  assert.equal(p.pile, "事件");
  commit(d, preview(d, "ID,名称\n" + p.id + ",晴天"));
  assert.equal(p.pile, "事件");
  assert.throws(() => preview(d, "类型,名称,牌堆\n六角板块,草原,事件"));
});

test("Inspect the actual decision before a forced pass", () => {
  const d = expedition(),
    c = scenario(d, d.sequence),
    batch = survey(c, 42, 100, "random");
  for (let i = 0; i < 100; i++) batch.run(i);
  const { seed, choices } = batch.summary().example;
  const sample = simulate(c, seed, choices);
  assert.equal(sample.round, 3);
  assert.equal(sample.phaseIndex, 1);
  assert.equal(sample.actor, 1);
  assert.equal(sample.done, false);
  assert.ok(
    sample.blocked.length === 2 &&
      sample.blocked.every((msg) => msg.includes("超过上限")),
  );
});
