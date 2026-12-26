import {test} from "node:test";
import assert from "node:assert/strict";
import {create,imported,validateDraft} from "../src/model.ts";
import {archivePlay,recordNote,originLabel} from "../src/trialLog.ts";
import {currentTarget,previewTargetChange} from "../src/target160.ts";
import {activeGoal,chooseGoal,createGoal,sessionLink,saveDecision,saveReview,pending,measured,human,cautions} from "../src/study.ts";

function draft(){
  const d=create(5,true);
  const card=d.items.find(p=>p.kind==="card");
  const target={before:currentTarget(d,{kind:"card",id:card.id}),impact:""};
  const g=createGoal(d,{title:"独立救援",criterion:"不等提示就出牌",hypothesis:"明确时机能减少提问",target,
    metric:{name:"独立出牌",direction:"min",threshold:1}});
  return {d,g,card};
}
function begin(d,decision){
  const s={...sessionLink(d,decision?.id,decision?"纸样 B":"纸样 A"),title:"工程师",start:10,price:2,batch:"",config:"双人",events:[]};
  (d.sessions??=[]).unshift(s);
  return s;
}
function decided(){
  const {d,g,card}=draft();
  const s=begin(d);
  s.measure=0;
  d.playKind="quote"; d.playRole="工程师"; d.playDraft="可以现在出吗？";
  archivePlay(d,21);
  const note=d.plays.at(-1);
  const target=previewTargetChange(d,g.target.before,"救援阶段 · "+card.text);
  const a=saveDecision(d,{strategy:"试改",reason:"没写时机",plan:"补写时机后观察",baseline:s.id,target},[note],25);
  return {d,g,card,s,note,a};
}
test("A retest keeps the exact earlier wording and distinguishes no observation from measured zero",()=>{
  const {d,g,s,card,a,note}=decided();
  assert.equal(measured(s),"0 次 · 未达标准");
  assert.equal(originLabel(note),"玩家原话");
  assert.equal(note.role,"工程师");
  assert.equal(pending(d),a);
  assert.equal(d.playRole,undefined);
  assert.equal(note.sessionId,s.id);
  assert.equal(note.goalId,g.id);
  assert.deepEqual(a.evidence,[note.id]);
  const t=begin(d,a);
  assert.throws(()=>chooseGoal(d,""),/本局/);
  assert.equal(measured(t),"未记录");
  assert.equal(t.test.target.before.text,card.text);
  assert.notEqual(t.test.target.before.text,s.test.target.before.text);
  t.measure=1;d.playDraft="主动救援";recordNote(d,30);
  assert.throws(()=>saveReview(d,a,t,"有改善","草稿"));
  archivePlay(d,35);
  saveReview(d,a,t,"有改善","再换一批新玩家",40);
  assert.equal(a.reviews[0].evidence.length,1);
  assert.equal(pending(d),undefined);
  assert.equal(imported(JSON.stringify(d)).decisions[0].reviews[0].outcome,"有改善");
  assert.equal(measured(t),"1 次 · 达到标准");
  card.text="第三稿";
  assert.equal(t.test.target.before.text,a.target.after.text);
  assert.equal(s.test.target.before.text,a.target.before.text);
  assert.deepEqual(cautions(s,{...t,config:"四人",batch:"B"}),["人数、方案或价格不同","制作批次有变"]);
});
test("Planning notes, virtual play and simulation cannot be counted as independent player feedback",()=>{
  const {d,a}=decided();const t=begin(d,a);
  d.playDraft="待验证";d.playKind="plan";recordNote(d,80);
  const plan=d.plays[0];
  assert.equal(human(plan),false);
  assert.equal(human({...plan,kind:undefined,source:"simulation"}),false);
  assert.equal(human({...plan,kind:undefined,source:"table"}),false);
  assert.equal(human({...plan,kind:undefined,sessionId:undefined}),false);
  t.events.push({at:90,name:"新回合"});
  archivePlay(d,120);
  assert.throws(()=>saveReview(d,a,t,"有改善","只有开局标志"),/证据不足/);
  saveReview(d,a,t,"证据不足","下次再来");
  assert.deepEqual(a.reviews[0].evidence,[]);
});
test("Mismatched evidence, missing targets and duplicate keys cannot silently change a decision",()=>{
  const {d,a,s,note}=decided();
  for(const patch of [
    x=>x.plays.push(x.plays[1]),x=>x.sessions.push(x.sessions[0]),
    x=>x.decisions[0].evidence=["absent"],x=>x.decisions[0].baseline="wrong",
    x=>x.sessions[0].decisionId="not-present",x=>x.sessions[0].measure=-1,
    x=>x.sessions[0].test.id="wrong",x=>x.goals[0].metric.threshold=1.2,
    x=>x.goals[0].target.before.kind="execute",x=>x.goalId="none",
    x=>x.plays[0].goalId="other",x=>x.plays[1].sessionId="absent",
    x=>x.decisions[0].reviews=[{sessionId:s.id,at:30,outcome:"有改善",reason:"不属于本次复测",evidence:[]}],
  ]){
    const x=structuredClone(d);patch(x);assert.throws(()=>validateDraft(x,true));
  }
  createGoal(d,{title:"第二项目标",criterion:"测试",hypothesis:""});
  assert.throws(()=>saveDecision(d,{strategy:"继续观察",plan:"观察",reason:"等一个新玩家"},[note]));
  assert.throws(()=>sessionLink(d,a.id,"C"));
  chooseGoal(d,"");assert.equal(activeGoal(d),undefined);
  assert.equal(d.decisions[0].evidence[0],note.id);
});
test("A stale change cannot record its reasoning or modify a now different card",()=>{
  const {d,g,card}=draft();
  const old={text:"旧反馈",date:15,price:2};d.plays.push(old);
  const target=previewTargetChange(d,g.target.before,"一开始 · "+card.text);
  card.text+="外部变化";
  const snap=JSON.stringify(d);
  assert.throws(()=>saveDecision(d,{strategy:"试改",reason:"定位",plan:"观察",target},[old]));
  assert.equal(JSON.stringify(d),snap);
  saveDecision(d,{strategy:"保留原案",reason:"证据不足",plan:"保留"},[old]);
  assert.equal(pending(d),undefined);
  assert.equal(old.text,"旧反馈");
  assert.ok(imported(JSON.stringify(d)).plays[0].id);
});

test("The shipped Frost Rail example keeps both anonymous responses, the original wording, reprint and judgment",async()=>{
  const {readFileSync}=await import("node:fs");
  const doc=imported(readFileSync(new URL("../docs/examples/frost-study.json",import.meta.url),"utf8"));
  const a=doc.decisions[0], [b,first]=doc.sessions;
  assert.equal(a.baseline,first.id);
  assert.equal(a.reviews[0].sessionId,b.id);
  assert.equal(a.reviews[0].outcome,"有改善");
  assert.equal(a.target.before.text,first.test.target.before.text);
  assert.equal(a.target.after.text,b.test.target.before.text);
  assert.equal(doc.runs.find(r=>r.id===b.batch).rows[0].printed,6);
  assert.equal(doc.plays.filter(v=>v.response).length,2);
  assert.deepEqual(doc.sessions.map(s=>s.measure),[1,0]);
});
