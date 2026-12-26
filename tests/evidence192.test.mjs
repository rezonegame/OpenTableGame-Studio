import test from "node:test";
import assert from "node:assert/strict";
import {create,imported} from "../src/model.ts";
import {scenario,sequence} from "../src/engine.ts";
import {selectProfile} from "../src/setup.ts";
import {openRoute} from "../src/replay.ts";
import {captureStep,traceRecord} from "../src/traceEvidence.ts";
import {balanceBatch} from "../src/balance.ts";
import {strategies} from "../src/strategy.ts";
import {simulationNote} from "../src/arenaReport.ts";
import {snapshot} from "../src/production.ts";
import {archivePlay,matchingRuns,recordNote} from "../src/trialLog.ts";
import {cautions,createGoal,sessionLink,saveDecision,saveReview} from "../src/study.ts";
import {studyReport} from "../src/studyReport.ts";

function game(){
  const d=create(11,true);
  d.sequence=sequence();
  return d;
}

test("Switching setup uses effective formula counts and explicit overrides without updating an old replay",()=>{
  const d=game(),card=d.items.find(v=>v.kind==="card");
  card.countLink={formula:"人数*2"};card.n=4;
  d.sequence.hand={pile:"主牌堆",start:1,limit:4};
  const old=scenario(d,d.sequence);
  const key=JSON.stringify(old);
  selectProfile(d,1);
  const changed=scenario(d,d.sequence);
  assert.equal(changed.piles[0].cards.find(p=>p.id===card.id).n,8);
  d.setup.profiles[1].cards[card.id]=5;
  assert.equal(scenario(d,d.sequence).piles[0].cards.find(p=>p.id===card.id).n,5);
  assert.equal(card.n,4);
  d.sequence.hand.limit=3;
  assert.equal(JSON.stringify(old),key);
  assert.equal(openRoute({key,seed:2,choices:[]}).scenario.hand.limit,4);
});

test("Rules and public trace evidence are snapshots, not aliases of mutable editor state",()=>{
  const d=game(),s=d.sequence;
  const c=scenario(d,s);
  const route=openRoute({key:JSON.stringify(c),seed:10,choices:[0]});
  const e=captureStep(route,1);
  const saved=traceRecord(d,e,"",2);
  const before=JSON.stringify(saved);
  e.changes[0].after=77;
  assert.equal(JSON.stringify(saved),before);
  s.phases[0].bid={pay:"gold",reward:"point",max:3,amount:1,lower:false};
  s.triggers=[{card:"one",id:"gold",delta:3}];
  s.recycle=["甲"];s.floors=[{id:"gold",min:2,immediate:false}];
  const old=scenario(d,s),key=JSON.stringify(old);
  s.phases[0].bid.max=4;s.triggers[0].delta=7;s.recycle.push("乙");s.floors[0].min=4;
  assert.equal(JSON.stringify(old),key);
});

test("An archived strategy study reports its original linked price and starting resources",()=>{
  const d=game(),c=scenario(d,d.sequence);
  const plan={scenario:c,strategies:strategies().slice(0,2),seed:44,count:2,rotate:false};
  const run=balanceBatch(plan);
  run.step();run.step();
  const result=run.summary();
  d.price=8;
  d.setup.profiles[0].coins=2;
  const evidence=simulationNote(d,[{plan,result,label:"测试"}],"");
  assert.equal(evidence.price,2);
  assert.match(evidence.text,/金币 6/);
});

test("A retest detects hidden opening and rules changes despite identical names, and keeps its original review",()=>{
  const d=game();
  createGoal(d,{title:"行动",criterion:"看懂规则",hypothesis:"少提问"});
  function play(decision){
    const row={...sessionLink(d,decision?.id),start:1,title:"实验",price:2,batch:"",events:[],config:"同名"};
    (d.sessions??=[]).unshift(row);
    d.playDraft="要重新看规则";recordNote(d,3);archivePlay(d,4);
    return row;
  }
  const first=play();
  const a=saveDecision(d,{strategy:"继续观察",plan:"验证",reason:"测试",baseline:first.id},[d.plays[1]]);
  const before=JSON.stringify(first);
  d.setup.profiles[0].coins++;
  d.rules+="新说明";
  d.sequence.phases[0].moves[0].effects[0].min++;
  const other=play(a);
  saveReview(d,a,other,"有改善","测试");
  const warnings=cautions(first,other).join(" ");
  assert.match(warnings,/开局资源/);
  assert.match(warnings,/规则文本/);
  assert.match(warnings,/机制编排/);
  assert.equal(JSON.stringify(first),before);
  assert.match(studyReport(imported(JSON.stringify(d))),/机制编排不同/);
  d.plays.find(v=>v.id===a.reviews[0].evidence[0]).source="simulation";
  assert.throws(()=>imported(JSON.stringify(d)));
});

test("Confirmed batches stop being suggested once printed card faces change",()=>{
  const d=game();
  d.runs=[{...snapshot(d,"made",false),done:2}];
  assert.equal(matchingRuns(d).length,1);
  const card=d.items.find(p=>p.kind==="card");
  d.items.push({...card,id:"extra"});
  assert.equal(matchingRuns(d).length,0);
  d.items.pop();
  card.text+="新版";
  assert.equal(matchingRuns(d).length,0);
});
