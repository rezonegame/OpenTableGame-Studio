import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { create, imported } from "../src/model.ts";
import { sequence, phase, move, scenario, sampleSeed, simulate } from "../src/engine.ts";
import { expedition } from "../src/expedition.ts";
import { frameAt, openRoute } from "../src/replay.ts";
import { strategies } from "../src/strategy.ts";
import { balanceBatch, balanceIssues } from "../src/balance.ts";

function fixture(players=2, count=20) {
  const c = scenario(create(11), sequence());
  c.players = players;
  c.rounds = 1;
  c.phases = [phase("争夺")];
  c.phases[0].moves = [move("得分", [{id:c.resources[2].id, min:0, delta:1}])];
  return {scenario:c, count, seed:999999, strategies:Array.from({length:players}, () => strategies()[0])};
}

function play(plan) {
  const batch = balanceBatch(plan);
  for (let i = 0; i < plan.count; i++) batch.run();
  return batch.summary();
}

test("Matched rotation isolates first-mover bias; equal-named players retain their own totals", () => {
  const plan = fixture(3);
  plan.scenario.goal = 1;
  const result = play(plan);
  assert.equal(result.games, 60);
  assert.equal(result.settled, 60);
  assert.equal(result.steps, 1);
  assert.deepEqual(result.players.map(v => v.wins), [20,20,20]);
  assert.deepEqual(result.seats.map(v => v.win), [1,0,0]);
  assert.deepEqual(result.seats.map(v => v.score), [1,0,0]);
  assert.deepEqual(result.examples.map(v => v.order), [[0,1,2],[1,2,0],[2,0,1]]);
  assert.ok(result.examples.every(v => v.seed === plan.seed));
  assert.ok(result.cautions.some(s => s.includes("顺序")));
  // Each seed contributes one cluster, not three independent games.
  assert.equal(result.seats[1].high, Math.sqrt(Math.log(40)*20*9/2)/60);
  assert.equal(result.seats[1].low, 0);
  const fixed = play({...plan, rotate:false});
  assert.equal(fixed.games, 20);
  assert.deepEqual(fixed.seats, fixed.players);
  assert.ok(Math.abs(fixed.players[1].high - result.seats[1].high) < 1e-14);
  assert.ok(fixed.cautions.some(s => s.includes("固定")));
});

test("A strong policy beats a stock-building policy in either seat; report legal and chosen separately", () => {
  const plan = fixture();
  plan.strategies[1] = strategies()[1];
  const c = plan.scenario;
  c.phases[0].moves.push(move("囤货", [{id:c.resources[1].id, min:0, delta:2}]));
  c.phases[0].moves.push(move("交付", [{id:c.resources[1].id, min:1, delta:-1}]));
  const result = play(plan);
  assert.deepEqual(result.players.map(v => v.win), [1,0]);
  assert.deepEqual(result.players.map(v => v.score), [1,0]);
  assert.deepEqual(result.seats.map(v => v.win), [.5,.5]);
  assert.equal(result.visits, 80);
  assert.equal(result.blocked, 0);
  assert.deepEqual(result.actions.map(a => [a.visits,a.legal,a.chosen]), [[80,80,40],[80,80,40],[80,0,0]]);
});

test("Ties split credit; optional passes and required stalls use distinct denominators", () => {
  const plan = fixture(2, 1);
  const c = plan.scenario;
  c.phases[0].moves[0].effects[0].min = 2;
  const result = play(plan);
  assert.equal(result.draws, 2);
  assert.deepEqual(result.players.map(v => v.win), [.5,.5]);
  assert.equal(result.players[0].wins, 1);
  assert.equal(result.players[0].low, null);
  assert.equal(result.passes, 4);
  assert.equal(result.blocked, 4);
  assert.deepEqual(result.examples[0].choices, [-1,-1]);
  c.phases.push({...c.phases[0], required:true});
  const blocked = play(plan);
  assert.equal(blocked.stalled, 2);
  assert.equal(blocked.blocked, 6);
  assert.equal(blocked.visits, 6);
  assert.equal(blocked.passes, 4);
  assert.equal(blocked.steps, 2);
  assert.equal(blocked.actions[1].visits, 2);
  assert.equal(blocked.settled, 0);
  assert.ok(blocked.players.every(v => v.win === null && v.high === null));
});

test("Shared defeat does not dilute the denominator of resolved games; a ruling never silently awards a win", () => {
  const plan = fixture();
  const c = plan.scenario;
  plan.strategies[1] = strategies()[4];
  c.goal = 1;
  const cash = c.resources[0];
  cash.shared = true;
  cash.start = 1;
  c.floors = [{id:cash.id, min:1, immediate:true}];
  c.phases[0].moves.unshift(move("耗尽", [{id:cash.id, min:0, delta:-1}]));
  const result = play(plan);
  assert.equal(result.failed, 20);
  assert.equal(result.settled, 20);
  assert.deepEqual(result.players.map(v => v.win), [1,0]);
  assert.deepEqual(result.players.map(v => v.score), [.5,0]);
  assert.equal(result.players[1].high, Math.sqrt(Math.log(40)*20/2)/20);
  c.review = "请裁判检查达成条件";
  const review = play(plan);
  assert.equal(review.pending, 20);
  assert.equal(review.failed, 20);
  assert.equal(review.settled, 0);
  assert.equal(review.players[0].win, null);
  assert.ok(review.examples.some(e => e.label.includes("待人工")));
  cash.start = 0;
  const early = play(plan);
  assert.equal(early.failed, early.games);
  assert.equal(early.visits, 0);
  assert.equal(early.steps, 0);
  assert.deepEqual(early.examples[0].choices, []);
});

test("Every retained sample reproduces by seed/lineup and manual replay, including sealed bids and shared triggers", () => {
  const council = imported(readFileSync(new URL("../examples/tidal-council-05.json", import.meta.url), "utf8"));
  for (const d of [council, expedition()]) {
    const s = scenario(d, d.sequence);
    const plan = {scenario:s, strategies:strategies().slice(0,s.players), count:35, seed:999999};
    const original = JSON.stringify(plan);
    const result = play(plan);
    assert.equal(JSON.stringify(plan), original);
    assert.equal(result.settled + result.failed + result.stalled + result.pending, result.games);
    assert.ok(result.examples.length >= 1 && result.examples.length <= 12);
    assert.deepEqual(result, JSON.parse(JSON.stringify(result)));
    assert.deepEqual(result, play(JSON.parse(original)));
    assert.ok(!JSON.stringify(result).includes('"hands"'));
    for (const ex of result.examples) {
      const decisions = [];
      const g = simulate(s, ex.seed, [], ex.order.map(i => plan.strategies[i]), undefined, undefined,
        {decision:d => decisions.push(d)});
      assert.deepEqual(g.path, ex.choices);
      assert.equal(decisions.length, ex.choices.length);
      const r = openRoute({seed:ex.seed, key:JSON.stringify(s), choices:ex.choices});
      const replay = frameAt(r, ex.choices.length).game;
      assert.equal(replay.verdict, g.verdict);
      assert.deepEqual(replay.scores, g.scores);
      assert.deepEqual(replay.slots, g.slots);
      assert.deepEqual(replay.piles, g.piles);
    }
  }
});

test("A batch snapshots inputs, rotates all seats at a fixed seed, walks disjoint group seeds and bounds work", () => {
  const plan = fixture(2, 30);
  plan.scenario.phases[0].moves.push(move("等待"));
  plan.strategies = [strategies()[3],strategies()[3]];
  const expected = play(plan);
  let draws = 0;
  for (let n=0; n<plan.count; n++) {
    const g = simulate(plan.scenario, sampleSeed(plan.seed, n), [], plan.strategies);
    if (g.winners.length > 1) draws += 2;
  }
  assert.equal(expected.draws, draws);
  assert.ok(draws > 0 && draws < expected.games);
  const batch = balanceBatch(plan);
  assert.throws(() => batch.summary());
  assert.equal(batch.step(), false);
  assert.throws(() => batch.summary());
  assert.equal(batch.step(), true);
  const early = batch.summary();
  early.examples[0].choices.length = 0;
  early.actions[0].chosen = 999;
  plan.strategies[0].preset = "priority";
  plan.scenario.phases[0].moves.pop();
  for (let n=1; n<plan.count; n++) batch.run();
  assert.deepEqual(batch.summary(), expected);
  assert.throws(() => batch.run());
  for (const patch of [{count:0},{count:1001},{seed:0},{seed:1.5},{rotate:"yes"},{strategies:[]},
    {strategies:[strategies()[0],null]}]) assert.throws(() => balanceBatch({...plan,...patch}));
  plan.strategies[0].action = "缺失";
  assert.match(balanceIssues(plan)[0], /找不到/);
  plan.scenario.phases[0].moves[0].effects[0].id = "deleted";
  assert.match(balanceIssues(plan)[0], /缺少资源/);
  assert.throws(() => balanceBatch(fixture(32, 1000)), /取样组数/);
  const tooLong = fixture(80, 1);
  tooLong.scenario.rounds = 99;
  assert.throws(() => balanceBatch(tooLong), /4096/);
});

test("Worker and local execution agree for repeated and distinct strategy assets; invalid requests send no result", async () => {
  const previous = globalThis.self;
  const messages = [];
  try {
    globalThis.self = {postMessage:msg => messages.push(structuredClone(msg))};
    await import("../src/balance.worker.ts");
    const d = expedition();
    const s = scenario(d, d.sequence);
    s.players = 4;
    for (const lineup of [Array(4).fill(strategies()[0]), strategies().slice(0,4)]) {
      const plan = {scenario:s, strategies:lineup, count:50, seed:42};
      self.onmessage({data:plan});
      const {done, total, result} = messages.at(-1);
      assert.equal(done, 50);
      assert.equal(done, total);
      assert.equal(result.games, 200);
      assert.deepEqual(result, play(plan));
    }
    self.onmessage({data:{count:0}});
    assert.ok(messages.at(-1).error);
    assert.equal(messages.at(-1).result, undefined);
  } finally {
    if (previous === undefined) delete globalThis.self;
    else globalThis.self = previous;
  }
});
