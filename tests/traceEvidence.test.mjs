import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {create,imported} from "../src/model.ts";
import {expedition} from "../src/expedition.ts";
import {buildIdea,ideaPlan} from "../src/ideaLab.ts";
import {phase,resource,scenario,sequence} from "../src/engine.ts";
import {openRoute} from "../src/replay.ts";
import {captureStep,linkedPrice,traceRecord,validTraceEvidence} from "../src/traceEvidence.ts";

function run(d,choices,bonus){
  return openRoute({key:JSON.stringify(scenario(d,d.sequence)),seed:95,choices,bonus});
}

test("A replay snapshot and a hypothetical loss from the same point stay distinct across rule edits and JSON",()=>{
  const d=imported(readFileSync(new URL("../docs/examples/lightkeeper.json",import.meta.url),"utf8"));
  const route=openRoute(d.sequence.run);
  const original=JSON.stringify(d);
  const before=captureStep(route,7), loss=captureStep(route,7,0);
  assert.equal(JSON.stringify(d),original);
  assert.equal(before.mode,"played");
  assert.equal(before.action,"接引远船");
  assert.equal(before.step,7);
  assert.deepEqual(before.changes[0],{label:"全桌 · 灯油",before:4,after:1});
  assert.equal(loss.mode,"preview");
  assert.equal(loss.step,8);
  assert.match(loss.outcome,/全员失败/);
  assert.deepEqual(loss.changes[0],{label:"全桌 · 灯油",before:1,after:0});
  assert.match(loss.rule,/灯油 -1/);
  assert.equal(linkedPrice(route.scenario),undefined);
  const evidence=traceRecord(d,loss,"",d.price);
  d.plays.unshift(evidence);
  d.sequence.phases[1].moves[0].effects[0].delta=-3;
  delete d.sequence.run;
  const restored=imported(JSON.stringify(d));
  assert.deepEqual(restored.plays[0],evidence);
  assert.equal(evidence.source,"simulation");
  assert.match(evidence.text,/试算 · 未执行/);
  assert.match(evidence.text,/1 → 0/);
  assert.throws(()=>captureStep(route,0),/选择/);
});

test("Blocked attempts keep the historical price and never assign a missing goal",()=>{
  const d=expedition();
  d.price=9;
  const route=run(d,[0]);
  d.price=3;
  const blocked=captureStep(route,1,0);
  assert.equal(blocked.mode,"blocked");
  assert.equal(blocked.changes.length,0);
  assert.match(blocked.outcome,/还差 3/);
  assert.equal(linkedPrice(route.scenario),9);
  assert.throws(()=>traceRecord(d,blocked,"removed",9),/目标/);
  d.goals=[{id:"A",title:"能否及时搭好帐篷"}];
  const saved=traceRecord(d,blocked,"A",9);
  assert.equal(saved.goalTitle,d.goals[0].title);
  assert.equal(saved.goalId,"A");
  assert.equal(saved.price,9);
  assert.equal(linkedPrice(route.scenario),9);
});

test("Unrevealed bids and private hand checks never enter shared evidence",()=>{
  const d=create(11);
  const pay=resource("粮草",3),reward=resource("声望",0,1),bid=phase("招标");
  bid.bid={pay:pay.id,reward:reward.id,max:3,amount:1,lower:true};
  d.sequence={...sequence(),rounds:1,review:"战果",resources:[pay,reward],phases:[bid]};
  const r=run(d,[2,1],[1,0]);
  assert.throws(()=>captureStep(r,1),/揭晓/);
  assert.throws(()=>captureStep(r,1,3),/暗标/);
  assert.equal(captureStep(r,2).action,"揭晓暗标");
  assert.equal(captureStep(r,3).actor,0);
  assert.match(captureStep(r,3).rule,/战果/);
  const {draft}=buildIdea(ideaPlan());
  const q=run(draft,[2,2]);
  assert.throws(()=>captureStep(q,0,2),/手牌/);
  const receipt=captureStep(q,1);
  assert.doesNotMatch(JSON.stringify(receipt),/seed|choices|hands|加固|打出「/);
});

test("Imported evidence is bounded, exclusively simulation and never accepts private trace fields",()=>{
  const d=expedition();
  const t=captureStep(run(d,[0]),1);
  assert.ok(validTraceEvidence(t));
  for(const invalid of [null,{}, {...t,round:100},{...t,actor:t.players+1},{...t,step:-1},
    {...t,mode:"blocked"},{...t,rule:"x".repeat(4001)},{...t,seed:1},
    {...t,changes:[{...t.changes[0],secret:"test"}]},
    {...t,changes:[{label:"x",before:0,after:Infinity}]},
    {...t,changes:Array(241).fill(t.changes[0])}])assert.equal(validTraceEvidence(invalid),false);
  d.plays.unshift({...traceRecord(d,t,"",d.price),source:"note"});
  assert.throws(()=>imported(JSON.stringify(d)));
});
