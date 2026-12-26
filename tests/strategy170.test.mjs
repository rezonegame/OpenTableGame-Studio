import assert from "node:assert/strict";
import test from "node:test";
import { move, phase, resource, scenario, simulate } from "../src/engine.ts";
import { expedition } from "../src/expedition.ts";
import { beacons } from "../src/beacons.ts";
import { strategies, validStrategy, strategyIssues } from "../src/strategy.ts";
import { openRoute, frameAt } from "../src/replay.ts";

const [score, reserve, risk, random, priority] = strategies();
function table() {
  const wood = resource("木头", 1), cash = resource("钱", 3), points = resource("声望", 0, 1);
  const change = (r, delta) => ({ id: r.id, min: 0, delta });
  const actions = phase("采集");
  actions.moves = [
    move("建造", [change(wood, -1), change(points, 1)]),
    move("贸易", [change(cash, 3)]),
    move("伐木", [change(wood, 1)]),
    move("高塔", [change(wood, -2), change(points, 50)]),
  ];
  return scenario(expedition(), {
    resources: [wood, cash, points], phases: [actions], rotate: false, rounds: 1, goal: 0,
  });
}

function play(c, seats, seed = 42) {
  const decisions = [], legal = [];
  const game = simulate(c, seed, [], seats, undefined, undefined, {
    decision: d => decisions.push(d),
    legal: (phase, actor, allowed) => legal.push({phase, actor, allowed}),
  });
  assert.equal(game.invalid, false);
  assert.equal(game.done, true);
  assert.equal(decisions.length, game.path.length);
  assert.deepEqual(decisions.map(d => d.choice), game.path);
  return { game, decisions, legal };
}

test("Strategy presets are independent, strict and portable", () => {
  const c = table();
  const first = strategies();
  first[0].points = 0;
  assert.equal(strategies()[0].points, 10);
  for (const s of strategies()) {
    assert(validStrategy(JSON.parse(JSON.stringify(s))));
    assert.deepEqual(strategyIssues(c, s), []);
  }
  for (const bad of [null, [], 3, {}, ...[
    {name: ""}, {name: " ".repeat(2)}, {name: "a".repeat(65)}, {preset: "custom"},
    {points: -1}, {bid: 11}, {reserve: 3.1}, {risk: NaN}, {risk: "1"},
    {action: "a".repeat(1001)}, {resource: {}}, {code: "arbitrary"},
  ].map(edit => ({...score, ...edit}))]) {
    assert(!validStrategy(bad));
    assert(strategyIssues(c, bad).length);
    assert.throws(() => simulate(c, 42, [], [score, bad]));
  }
  assert.throws(() => simulate(c, 42, [], [score]), /座位/);
  assert.throws(() => simulate(c, 42, [], new Array(2)));
});

test("Bind names across projects and block missing or ambiguous actions and resources", () => {
  const c = table(), d = table(), s = {...reserve, action: "  伐木", resource: "木头 "};
  assert.notEqual(c.resources[0].id, d.resources[0].id);
  for (const scenario of [c, d]) {
    assert.deepEqual(strategyIssues(scenario, s), []);
    assert.deepEqual(play(scenario, [s, s]).game.path, [2, 2]);
  }
  c.phases[0].moves[1].name = " 伐木 ";
  c.resources[1].name = " 木头";
  const ambiguous = strategyIssues(c, s);
  assert.equal(ambiguous.length, 2);
  assert(ambiguous.every(msg => msg.includes("重名")));
  assert.throws(() => simulate(c, 42, [], [s, score]), /重名/);
  const missing = {...s, action: "造船", resource: "海盐"};
  assert.equal(strategyIssues(d, missing).length, 2);
  assert.throws(() => simulate(d, 42, [], [score, missing]), /找不到/);
});

test("Per-seat utility, legal counts and explanations share the manual gates", () => {
  const c = table(), before = JSON.stringify(c);
  const {game, decisions, legal} = play(c, [score, reserve]);
  assert.deepEqual(game.path, [0, 1]);
  assert.deepEqual(legal, [{phase:0, actor:0, allowed:[0,1,2]}, {phase:0, actor:1, allowed:[0,1,2]}]);
  assert.deepEqual(decisions[0].options.map(o => o.score), [10, 0, 0]);
  assert.equal(decisions[1].strategy, reserve.name);
  assert.equal(decisions[1].actor, 1);
  assert.equal(decisions[1].round, 1);
  assert.equal(decisions[1].step, 1);
  assert.deepEqual(decisions[1].options.map(o => o.score), [-8, 24, 8]);
  assert.deepEqual(play(c, [{...reserve, resource:"木头"}, {...score, action:"贸易"}]).game.path, [2, 1]);
  assert.deepEqual(play(c, [{...score, action:"高塔"}, priority]).game.path, [0, 0]);
  assert.equal(JSON.stringify(c), before);
});

test("Tuning risk affects a guaranteed depletion and blind draws, not unseen card identities", () => {
  const c = table(), cash = c.resources[1];
  c.phases[0].moves.splice(2);
  c.phases[0].moves[1].effects = [{id:cash.id, min:0, delta:-1}];
  const gentle = {...risk, risk: 1, points: 0};
  assert.deepEqual(play(c, [risk, gentle]).game.path, [0, 1]);
  c.phases[0].moves = [move("停留"), {...move("探险"), draw:"天气"}];
  c.piles = [{name:"天气", cards:[{id:"a", name:"秘密牌", n:10}]}];
  c.triggers = [{card:"a", id:cash.id, delta:10}];
  const good = play(c, [risk, gentle]);
  c.triggers[0].delta = -10;
  const bad = play(c, [risk, gentle]);
  assert.deepEqual(good.game.path, [1, 0]);
  assert.deepEqual(good.decisions, bad.decisions);
  assert.notDeepEqual(good.game.slots, bad.game.slots);
  assert(!JSON.stringify(good.decisions).includes("秘密牌"));
});

test("A held card's known triggers account for limits and execution order", () => {
  const c = table(), points = c.resources[2];
  points.limit = 4;
  c.hand = {pile:"手牌", start:1, limit:1};
  c.piles = [{name:"手牌", cards:[{id:"a", name:"灯油", n:2}]}];
  c.triggers = [{card:"a", id:points.id, delta:9}, {card:"a", id:points.id, delta:-1}];
  c.phases[0].moves = [
    move("等待", [{id:points.id, min:0, delta:2}]),
    {...move("点灯", [{id:points.id, min:0, delta:1}]), play:"a"},
  ];
  const {game, decisions} = play(c, [score, score]);
  assert.deepEqual(game.path, [1,1]);
  assert.deepEqual(game.scores, [3,3]);
  assert.deepEqual(decisions[0].options.map(o => o.score), [20,30]);
});

test("Sealed bids use the acting player's budget and never react to another pending amount", () => {
  const bid = phase("密封竞价"), cash = resource("钱", 3), points = resource("奖杯", 0, 1);
  bid.bid = { pay:cash.id, reward:points.id, max:5, lower:false, amount:1 };
  const c = scenario(expedition(), {phases:[bid], resources:[cash, points], rounds:2, rotate:false, goal:0});
  const other = {...score, bid:5};
  const high = play(c, [{...score,bid:10},other]), low = play(c, [{...score,bid:0},other]);
  assert.deepEqual(high.game.path, [3,2,0,1]);
  assert.deepEqual(low.game.path, [0,2,0,1]);
  assert.deepEqual(high.decisions[1], low.decisions[1]);
  assert.match(high.decisions[1].reason, /50%/);
  assert.deepEqual(high.decisions[2].options.map(o => o.action), [0]);
  assert(strategyIssues(c, {...score, action:"出价 0"}).length);
});

test("Forced passes are transparent, required stalls are terminal without a fictional step", () => {
  const c = table();
  c.phases[0].moves = [c.phases[0].moves[3]];
  const skipped = play(c, [score, reserve]);
  assert.deepEqual(skipped.game.path, [-1,-1]);
  assert.deepEqual(skipped.legal.map(v => v.allowed), [[],[]]);
  assert.deepEqual(skipped.decisions[0].options, []);
  assert.match(skipped.decisions[0].reason, /跳过/);
  c.phases[0].required = true;
  const stalled = play(c, [score, reserve]);
  assert(stalled.game.stalled);
  assert.deepEqual(stalled.game.path, []);
  assert.deepEqual(stalled.game.forced, [1]);
});

test("Seat streams are reproducible and unaffected by another player's choices or the draw stream", () => {
  const c = table();
  c.rounds = 24;
  c.phases[0].moves = [move("左"), move("右")];
  const base = play(c, [score, random]);
  const swapped = play(c, [priority, random]);
  const actor = (run, i) => run.decisions.filter(d=>d.actor===i).map(d=>d.choice);
  assert.deepEqual(base, play(c, [score, random]));
  assert.deepEqual(actor(base,1), actor(swapped,1));
  assert.match(base.decisions[0].reason, /并列/);
  assert.equal(new Set(actor(base,0)).size, 2);
  assert.notDeepEqual(actor(base,0), actor(base,1));
  c.piles = [{name:"天气", cards:[{id:"a",name:"晴",n:24},{id:"b",name:"雨",n:24}]}];
  for (const move of c.phases[0].moves) move.draw = "天气";
  const draws = play(c, [score, random]);
  assert.deepEqual(draws.game.path, base.game.path);
  assert.deepEqual(draws.game.piles, simulate(c,42,base.game.path).piles);
});

test("Mixed lineups replay exact hands, totals and winners across rotations and shared-resource games", () => {
  for (const draft of [beacons(), expedition()]) {
    const c = scenario(draft,draft.sequence), pool = strategies();
    const key = JSON.stringify(c);
    for (let n = 0; n < 16; n++) {
      const seats = Array.from({length:c.players},(_,i)=>pool[(i+n)%pool.length]);
      const seed = 700 + n;
      const {game} = play(c,seats,seed);
      assert.deepEqual(simulate(c,seed,[],seats),game);
      const route = openRoute({key, seed, choices:game.path});
      const replay = frameAt(route,game.path.length).game;
      for (const k of ["hands","scores","piles","slots","winners","verdict"])
        assert.deepEqual(replay[k],game[k]);
    }
  }
});
