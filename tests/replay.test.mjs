import { test } from "node:test";
import assert from "node:assert/strict";
import { imported, create } from "../src/model.ts";
import { expedition } from "../src/expedition.ts";
import { buildIdea, ideaPlan } from "../src/ideaLab.ts";
import { move, phase, resource, sequence, scenario, simulate, validSequence } from "../src/engine.ts";
import { openRoute, traceAt, frameAt, trial, delta, forkRoute } from "../src/replay.ts";

function setup(d,choices,bonus,seed=42){
  const s=d.sequence;
  const c=scenario(d,s);
  s.run={key:JSON.stringify(c),seed,choices,bonus};
  return {d,s,c,route:openRoute(s.run)};
}

test("Snow expedition: stepping by round reproduces every pile, score, turn and choice without mutating the game",()=>{
  const {d,s,c,route}=setup(expedition(),[0,0,1,0,1,-1]);
  const original=JSON.stringify(d);
  assert.equal(route.steps[0].label,"开局");
  assert.equal(route.steps[6].label,"跳过");
  assert.deepEqual(route.steps[6],{actor:1,phase:0,label:"跳过",round:2});
  for(const n of [0,6,3,1,4,5,2]){
    const {game}=frameAt(route,n);
    const expected=simulate(c,42,s.run.choices.slice(0,n));
    assert.deepEqual(game.log,expected.log.slice(-1));
    assert.deepEqual({...game,log:[]},{...expected,log:[]});
  }
  assert.deepEqual(delta(c,frameAt(route,0).game,frameAt(route,1).game).map(row=>row.label),
    ["全桌 · 补给","天气 · 余牌","天气 · 弃牌"]);
  const sample=trial(route,3,0);
  assert.deepEqual(sample.next.scores,[3,0]);
  assert.equal(JSON.stringify(d),original);
  assert.throws(()=>traceAt(route,7));
});

test("Explain every failed requirement and keep validation aligned with the actual engine",()=>{
  const d=expedition();
  d.price=9;
  d.sequence.resources[2].limit=1;
  const {c,route}=setup(d,[0]);
  const result=trial(route,1,0);
  assert.equal(result.reason,frameAt(route,1).game.blocked[0]);
  assert.match(result.reason,/还差 3/);
  assert.deepEqual(result.conditions.map(row=>row.ok),[false,false]);
  assert.equal(result.next,undefined);
  assert.ok(simulate(c,42,[0,0]).invalid);
  assert.equal(trial(route,1,1).reason,"");
  assert.deepEqual(trial(route,1,-1).next.scores,[0,0]);
  assert.throws(()=>trial(route,1,-2));
});

test("Silent Bridge: preview a shared loss, fork before it, keep the original across JSON and reject stale commits",()=>{
  const {draft:d}=buildIdea(ideaPlan());
  const route=openRoute(d.sequence.run);
  const first=trial(route,0,2);
  assert.deepEqual(first.next.scores,[4,0]);
  assert.equal(d.sequence.run.choices.length,0);
  d.sequence.run.choices=[2,2];
  const history=openRoute(d.sequence.run);
  const preview=trial(history,1,2);
  assert.match(preview.next.failure,/全员失败/);
  assert.deepEqual(preview.next.hands,frameAt(history,2).game.hands);
  assert.deepEqual(preview.next.piles,frameAt(history,2).game.piles);
  assert.throws(()=>forkRoute(d.sequence,history.scenario,route,0));
  const name=forkRoute(d.sequence,history.scenario,history,1);
  assert.equal(name,"原局 1");
  assert.deepEqual(d.sequence.run.choices,[2]);
  assert.deepEqual(d.sequence.branches[0].choices,[2,2]);
  assert.ok(validSequence(d.sequence));
  d.sequence.run.choices.push(0);
  const restored=imported(JSON.stringify(d)).sequence;
  assert.deepEqual(restored.branches[0].choices,[2,2]);
  assert.match(frameAt(openRoute(restored.branches[0]),2).game.failure,/全员失败/);
  assert.equal(frameAt(openRoute(restored.run),2).game.done,false);
});

test("Unrevealed bids stay unnamed, no previews leak the outcome, and final rulings have a separate checkpoint",()=>{
  const d=create(11);
  const money=resource("粮草",3),gem=resource("荣誉",0,1);
  const bid=phase("议价");
  bid.bid={pay:money.id,reward:gem.id,max:3,amount:2,lower:true};
  d.sequence={...sequence(),resources:[money,gem],phases:[bid],review:"现场票数",rounds:1};
  const {s,c,route}=setup(d,[2,1],[0,3]);
  assert.equal(route.steps.length,4);
  assert.equal(route.steps[1].label,"提交暗标");
  assert.deepEqual(frameAt(route,1).game.log,[]);
  assert.equal(trial(route,1,3).concealed,true);
  assert.equal(trial(route,1,3).next,undefined);
  assert.ok(frameAt(route,2).game.pending);
  assert.deepEqual(frameAt(route,3).game.scores,[2,3]);
  assert.equal(route.steps[3].label,"人工裁定");
  forkRoute(s,c,route,2);
  assert.ok(!s.run.bonus);
  assert.deepEqual(s.branches[0].bonus,[0,3]);
});

test("Snapshots survive rule edits, reject malformed inputs and cannot overwrite a different live configuration",()=>{
  const {s,c,route}=setup(expedition(),[0,0]);
  c.rounds++;
  assert.deepEqual(openRoute(s.run).steps,route.steps);
  assert.throws(()=>forkRoute(s,c,route,1),/变化/);
  for(const key of ["null","bad",JSON.stringify({...c,players:999999999}),JSON.stringify({...c,piles:[{name:"天气",cards:[{id:"x",name:"风",n:-99}]}]})]){
    assert.throws(()=>openRoute({...s.run,key}));
  }
  assert.throws(()=>openRoute({...s.run,choices:[23]}));
  s.branches=Array.from({length:12},(_,i)=>({...s.run,name:"样本 "+i,choices:[0]}));
  assert.throws(()=>forkRoute(s,route.scenario,route,1),/12/);
  assert.deepEqual(s.run.choices,[0,0]);
  s.branches[0]={...s.run,name:"备份"};
  assert.equal(forkRoute(s,route.scenario,route,0),"备份");
  assert.equal(s.branches.length,12);
});

test("An empty required action set exposes its blocking condition in the current frame",()=>{
  const d=create(11);
  const stock=resource("储备",1);
  const p=phase("紧急生产");
  p.required=true;
  p.moves=[move("制造",[{id:stock.id,min:2,delta:-1}])];
  d.sequence={...sequence(),resources:[stock],phases:[p]};
  const {route}=setup(d,[]);
  const result=trial(route,0,0);
  assert.match(result.reason,/储备 还差 1/);
  assert.deepEqual(result.conditions.map(t=>t.ok),[false]);
  assert.throws(()=>trial(route,0,-1));
});

test("Long replay keeps compact headings and only materializes the selected frame",()=>{
  const d=create(11);
  d.sequence={...sequence(),rounds:99,phases:Array.from({length:32},()=>({...phase(),moves:[move()]}))};
  const {route}=setup(d,Array(4096).fill(0));
  assert.equal(route.steps.length,4097);
  assert.equal(frameAt(route,4096).game.log.length,1);
  assert.match(trial(route,4096,0).reason,/4096/);
});

test("Draw checks account for discarded cards and a newly played card before reshuffling",()=>{
  const {draft:d}=buildIdea(ideaPlan());
  const c=scenario(d,d.sequence);
  c.piles[0].cards.forEach(v=>v.n=2);
  const t={seed:95,key:JSON.stringify(c),choices:[]};
  const route=openRoute(t);
  const frame=frameAt(route,0);
  const i=c.phases[0].moves.findIndex(m=>frame.game.hands[0].includes(m.play));
  const result=trial(route,0,i);
  assert.equal(result.reason,"");
  assert.match(result.conditions.at(-1).detail,/可洗回 1 张/);
  assert.equal(result.next.hands[0].length,3);
  c.recycle=[];
  const blocked=trial(openRoute({...t,key:JSON.stringify(c)}),0,i);
  assert.match(blocked.reason,/余牌不足/);
  assert.equal(blocked.conditions.at(-1).ok,false);
  c.phases[0].moves[i].play=undefined;
  c.hand.limit=3;
  const limited=trial(openRoute({...t,key:JSON.stringify(c)}),0,i);
  assert.equal(limited.conditions.filter(v=>!v.ok).length,2);
  assert.match(limited.reason,/手牌上限/);
});

test("On-draw triggers, resource limits and round rotation appear in the same sampled result as play",()=>{
  const d=expedition();
  const food=d.sequence.resources[1];
  const weather=d.items.filter(p=>p.pile==="天气");
  d.sequence.triggers=weather.map(p=>({card:p.id,id:food.id,delta:30}));
  const {route,c}=setup(d,[0,0,0,0,1]);
  const start=trial(route,0,0);
  const actual=simulate(c,42,[0]);
  assert.deepEqual(start.next.slots,actual.slots);
  assert.deepEqual(start.changes[0],{label:"全桌 · 补给",before:12,after:18});
  assert.equal(frameAt(route,5).game.actor,1);
  assert.equal(frameAt(route,5).game.round,2);
});
