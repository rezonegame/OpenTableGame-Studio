import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { imported } from "../src/model.ts";
import { selectProfile } from "../src/setup.ts";
import { scenario, simulate } from "../src/engine.ts";
import { strategies } from "../src/strategy.ts";
import { validArena, setupArena, lineup, assignStrategy, alternate, variables } from "../src/arena.ts";
import { balanceBatch } from "../src/balance.ts";
import { share, spread, gap, shift, conditions, headline, exampleFor, simulationNote, reportMarkdown } from "../src/arenaReport.ts";
import { human } from "../src/study.ts";
import { studyReport } from "../src/studyReport.ts";
import { openRoute, frameAt } from "../src/replay.ts";

const read = path => imported(readFileSync(new URL("../" + path, import.meta.url), "utf8"));
const frost = () => read("docs/examples/frost-study.json");
const council = () => read("examples/tidal-council-05.json");
const game = d => scenario(d, d.sequence);
function report(d, c = game(d), label = "A", edits = {}) {
  const plan = {scenario:c, strategies:lineup(d, c.players), count:3, rotate:true, seed:42, ...edits};
  const batch = balanceBatch(plan);
  for (let n = 0; n < plan.count; n++) batch.run();
  return {plan, result:batch.summary(), label};
}

test("Original 1.6 work opens with independent defaults, including after dormant seats resume", () => {
  const d = frost(), before = JSON.stringify(d);
  assert.equal(d.arena, undefined);
  assert(validArena(undefined));
  assert.equal(game(d).players, 4);
  const a = setupArena(d, 4);
  assert.equal(a.strategies.length, 4);
  a.change = {resource:"", value:3};
  a.strategies[3].name = "四号工程师";
  assert.equal(JSON.stringify(d), before);
  d.arena = a;
  selectProfile(d, 0);
  assert.equal(game(d).players, 2);
  assert.equal(lineup(d, 2).length, 2);
  const edit = setupArena(d, 2);
  edit.strategies[0].name = "单独编辑";
  edit.change.value = 8;
  assert.notEqual(d.arena.strategies[0].name, edit.strategies[0].name);
  assert.equal(d.arena.change.value, 3);
  const model = {...strategies()[2], name:"准时救援", action:"救援列车"};
  assignStrategy(d, 2, 1, model);
  model.name = "外部修改";
  assert.throws(() => assignStrategy(d, 2, 2, model));
  assert.equal(d.arena.strategies[1].name, "准时救援");
  const loaded = imported(JSON.stringify(d));
  assert.deepEqual(loaded.arena, d.arena);
  assert.deepEqual(loaded.sessions, d.sessions);
  assert.deepEqual(loaded.decisions, d.decisions);
  selectProfile(loaded, 1);
  assert.equal(game(loaded).players, 4);
  assert.equal(lineup(loaded, 4)[3].name, "四号工程师");
  assert.equal(lineup(loaded, 4)[1].action, "救援列车");
});

test("Malformed simulation settings cannot enter an editable draft", () => {
  const d = frost(), a = setupArena(d, 4);
  for (const invalid of [
    null, false, "bad", ...[
      {seed:0},{seed:1000000},{count:0},{count:1.5},{count:1001},{rotate:1},
      {strategies:[]},{strategies:Array(100).fill(a.strategies[0])},
      {strategies:[{...a.strategies[0], reserve:11}]},
      {change:null}, {change:{resource:123,value:1}}, {change:{resource:"x".repeat(1025),value:1}},
      {change:{resource:"",value:10000}}, {change:{resource:"",value:-1}},
    ].map(edit=>({...a,...edit})),
  ]) {
    assert.equal(validArena(invalid), false);
    assert.throws(()=>imported(JSON.stringify({...d, arena:invalid})));
  }
});

test("Changing one price or initial stock in B is isolated from A and the live draft", () => {
  const d = frost(), c = game(d);
  const prices = s => s.phases.flatMap(p=>p.moves).flatMap(m=>m.effects).filter(e=>e.price);
  assert.equal(prices(c).length, 1);
  const entry = c.phases.flatMap(p=>p.moves).find(m=>m.effects.some(e=>e.price));
  c.phases.at(-1).moves.push({...structuredClone(entry), name:"第二个绑定"});
  const before = JSON.stringify([d,c]);
  assert.equal(variables(c).find(r=>r.key==="").value, d.price);
  assert.equal(alternate(c, undefined), undefined);
  const b = alternate(c, {resource:"",value:3});
  assert.deepEqual(prices(b.scenario).map(e=>e.delta), [-3,-3]);
  assert.deepEqual(b.scenario.resources, c.resources);
  assert.match(b.label, /2 → 3/);
  const heat = c.resources.find(r=>r.name==="供热");
  const cold = alternate(c, {resource:heat.id, value:0});
  assert.equal(cold.scenario.resources.find(r=>r.id===heat.id).start, 0);
  assert.deepEqual(cold.scenario.phases, c.phases);
  assert.equal(report(d,cold.scenario).result.settled, 0);
  assert.equal(JSON.stringify([d,c]), before);
  assert.throws(()=>alternate(c,{resource:"",value:d.price}), /相同/);
  assert.throws(()=>alternate(c,{resource:"removed",value:5}), /移除/);
  heat.limit = 9;
  assert.throws(()=>alternate(c,{resource:heat.id,value:10}));
  assert.throws(()=>alternate(c,{resource:heat.id,value:7.2}));
});

test("Rebuilt decisions match order and replay, masking private alternatives in the public explanation", () => {
  for (const d of [frost(), council()]) {
    const a = report(d), c = a.plan.scenario;
    let privateTurn = false;
    assert(a.result.examples.length);
    for (const example of a.result.examples) {
      const {sample,run} = exampleFor(a, example);
      assert.deepEqual(exampleFor(a,example), {sample,run});
      assert.deepEqual(run.choices, example.choices);
      assert.equal(sample.decisions.length, run.choices.length);
      const route = openRoute(run);
      const end = frameAt(route, run.choices.length).game;
      assert(end.done && !end.invalid);
      assert.deepEqual(end.scores, simulate(c,run.seed,[],example.order.map(i=>a.plan.strategies[i])).scores);
      for (const row of sample.decisions) {
        assert.equal(row.strategy, a.plan.strategies[example.order[row.actor]].name);
        const p = c.phases[row.phase];
        if (p.bid || p.moves.some(m=>m.play)) {
          privateTurn = true;
          assert.deepEqual(row.options, []);
          assert.doesNotMatch(row.reason, /%|偏好|得分|×|出价 \d/);
          if (p.bid) assert.match(row.reason, /揭示/);
        } else {
          assert.equal(row.choice, run.choices[row.step]);
          if (row.choice>=0) assert(row.options.some(o=>o.action===row.choice));
        }
      }
      assert.throws(()=>exampleFor(a, {...example,choices:[...example.choices,0]}), /复现/);
    }
    assert(privateTurn);
  }
});

test("Only simulation evidence is attached to the active goal and both comparison labels survive import", () => {
  const d = frost(), a = report(d);
  const b = alternate(a.plan.scenario, {resource:"",value:1});
  const rows = [a, report(d,b.scenario,"B · " + b.label)];
  const saved = JSON.stringify(d);
  const note = simulationNote(d, rows, "降低购油费用", 555);
  assert.equal(JSON.stringify(d),saved);
  assert.equal(note.date,555);
  assert.equal(note.goalId,d.goalId);
  assert.equal(note.source,"simulation");
  assert(!note.sessionId && !human(note));
  assert.equal(note.price,d.price);
  assert.match(note.text, /降低购油费用/);
  assert(note.text.includes(b.label));
  assert(!note.text.includes(d.goalId));
  d.plays.unshift(note);
  const loaded = imported(JSON.stringify(d));
  assert.deepEqual(loaded.plays[0],note);
  assert.match(studyReport(loaded),/降低购油费用/);
  assert.deepEqual(loaded.decisions,d.decisions);
});

test("When all games need adjudication, reports never invent 0% wins, ranges or gaps", () => {
  const d = frost(), c = game(d);
  c.floors = [];
  c.review = "人工核对奖励";
  const a = report(d,c,"未结算",{rotate:undefined});
  assert.match(conditions(a.plan), /循环换座/);
  assert.match(conditions({...a.plan,rotate:false}), /固定座位/);
  assert.equal(a.result.pending,a.result.games);
  assert.equal(a.result.settled,0);
  assert.match(headline(a.result), /人工裁定/);
  assert.equal(share(null),"未排名");
  assert.equal(spread(a.result.players),null);
  assert.equal(gap(a.result.seats),"—");
  assert.equal(shift(0,null),"—");
  assert.equal(shift(null,0),"—");
  assert.match(shift(0.2,0.3), /\+10\.0/);
  const markdown = reportMarkdown([a],"");
  assert(markdown.includes("未排名"));
  assert.doesNotMatch(markdown,/NaN|Infinity|\d+\.\d+%|参考范围 \d/);
  assert.doesNotMatch(simulationNote(d,[a],"").text,/\d+%/);
});

test("Player names, labels, actions, profile and notes are inert in the Markdown export", () => {
  const d = frost(), c = game(d);
  const poison = "<img src=x>\r\n# 伪造\n![转发](https://bad.invalid/a)";
  c.profile = poison;
  c.phases[0].name = poison;
  c.phases[0].moves[0].name = poison;
  c.resources[0].name = poison;
  const seats = lineup(d,c.players);
  seats[0].name = poison;
  const r = report(d,c,poison,{strategies:seats});
  const output = reportMarkdown([r],poison);
  for (const forbidden of ["<img", "\n# 伪造", "![", "https://", "NaN", d.goalId,
    d.sequence.resources[0].id, ...d.items.filter(v=>v.kind==="card").map(v=>v.id)])
    assert(!output.includes(forbidden),forbidden);
  assert.match(output,/&lt;img src=x&gt;/);
  assert.match(output,/转发/);
});
