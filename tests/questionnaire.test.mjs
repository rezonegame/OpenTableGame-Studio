import { test } from "node:test";
import assert from "node:assert/strict";
import { create, imported } from "../src/model.ts";
import { ratings, comparison } from "../src/study.ts";
import { studyReport } from "../src/studyReport.ts";
import {
  defaultQuestions, playerPage, registerForm, prepareForm, parseReply,
  previewReply, receive, validForms, replyFormat, maxReplyBytes,
} from "../src/questionnaire.ts";

function setup() {
  const d=create(5);
  d.rules="internal rules";
  d.sessions=[{
    start:45,price:3,title:"private title",goalId:"goal1",goalTitle:"hidden concern",
    issueId:"issue1",issueTitle:"new mechanism",events:[],batch:"batch1",config:"private setup",
  }];
  const q=defaultQuestions();
  const s=d.sessions[0];
  const form=prepareForm(d,s,q);
  const make=(o={})=>JSON.stringify({
    format:replyFormat,id:crypto.randomUUID(),formId:form.id,score:2,answers:["原话",""],...o,
  });
  return {d,s,q,form,make};
}

test("New or legacy sessions issue anonymous, self-contained forms, then reuse the original id across reloads",()=>{
  const {d,s,q,form}=setup();
  assert.ok(validForms(d));
  assert.equal(s.id,undefined);
  registerForm(d,s,form);
  assert.equal(s.id,form.sessionId);
  assert.ok(validForms(d));
  const html=playerPage(form);
  for(const secret of [s.id,s.goalTitle,s.config,d.id,d.title,d.rules,s.title,s.issueTitle,s.batch,s.goalId])
    assert.equal(html.includes(secret),false,secret);
  assert.ok(html.includes(form.id));
  assert.doesNotMatch(html,/fetch\(|localStorage|XMLHttpRequest|https?:\/\//);
  const other=JSON.parse(JSON.stringify(d));
  registerForm(other,other.sessions[0],prepareForm(other,other.sessions[0],q));
  assert.equal(other.forms.length,1);
  assert.equal(other.forms[0].id,form.id);
  const revised=prepareForm(other,other.sessions[0],{...q,scale:"我想再来一局。"});
  assert.notEqual(revised.id,form.id);
  assert.ok(validForms(other));
});

test("Prompts are text, never code, including closing tags and attribute delimiters",()=>{
  const {d,s}=setup();
  const injection='</title><script>alert(1)</script><img src=x onerror=alert(2)>&"';
  const html=playerPage(prepareForm(d,s,{title:injection,scale:injection,prompts:[injection]}));
  assert.equal(html.match(/<script>/g).length,1);
  assert.equal(html.match(/<\/script>/g).length,1);
  assert.doesNotMatch(html,/alert\(1\)<|<img/);
  assert.match(html,/&lt;script&gt;/);
  for(const prompts of [[],[" "],["x".repeat(181)],Array(5).fill("a")])
    assert.throws(()=>prepareForm(d,s,{...defaultQuestions(),prompts}));
});

test("Preview rejects duplicate, foreign, malformed or blank replies and changed sessions without partial writes",()=>{
  const {d,s,form,make}=setup();
  registerForm(d,s,form);
  const first=make();
  const preview=(raw,seen=new Set())=>previewReply(d,parseReply(raw),seen);
  for(const invalid of ["<html>","[]","x".repeat(maxReplyBytes+1),make({extra:"forbidden"}),
    make({score:"4"}),make({score:0}),make({score:6}),make({answers:["missing"]}),
    make({answers:["a".repeat(1501),""]}),make({score:undefined,answers:[""," "]}),
    make({formId:crypto.randomUUID()}),make({answers:["a",null]})]){
    assert.throws(()=>preview(invalid));
  }
  const seen=new Set();
  const a=preview(first,seen);
  assert.throws(()=>preview(first,seen),/重复/);
  assert.throws(()=>receive(d,[a,a]),/重复/);
  const b=preview(make({score:undefined}));
  const changed=structuredClone(d);
  assert.throws(()=>receive(changed,[a,b]),/变化/);
  assert.equal(changed.plays.length,0);
  assert.equal(d.plays.length,0);
});

test("Late optional-score replies keep their original session, goal, configuration and exact words",()=>{
  const {d,s,form,make}=setup();
  registerForm(d,s,form);
  s.end=60;
  d.sessions.unshift({...s,id:crypto.randomUUID(),start:90,goalId:"later"});
  d.price=8;
  const quote="我只能听工程师的\n但我想自己行动。";
  const a=parseReply(make({score:undefined,answers:[quote,""]}));
  const b=parseReply(make({score:4,answers:["",""]}));
  const seen=new Set();
  assert.equal(receive(d,[a,b].map(r=>previewReply(d,r,seen)),110),2);
  assert.ok(validForms(d));
  assert.equal(d.plays[0].price,3);
  assert.equal(d.plays[0].sessionId,s.id);
  assert.equal(d.plays[0].goalId,s.goalId);
  assert.equal(d.plays[0].source,"note");
  assert.ok(d.plays[0].text.includes(quote));
  assert.equal(d.plays[1].response.score,4);
  assert.throws(()=>previewReply(d,a,new Set()),/重复/);
  assert.ok(validForms(JSON.parse(JSON.stringify(d))));
  for(const change of [
    x=>delete x.forms,x=>x.forms.push(x.forms[0]),x=>x.plays[0].response.score=6,
    x=>x.plays[1].response.id=a.id,x=>x.plays[0].sessionId=x.sessions[0].id,
    x=>x.plays[1].source="simulation",x=>x.forms[0].id="other",
  ]){
    const draft=structuredClone(d);
    change(draft);
    assert.equal(validForms(draft),false);
  }
});

test("A retest compares only identical scale questions, preserves exact anonymous evidence and neutralizes Markdown",()=>{
  const {d,s,q,form,make}=setup();
  d.goals=[{id:s.goalId,title:s.goalTitle,criterion:"独立决定",hypothesis:""}];
  registerForm(d,s,form);
  s.end=60;
  const retest={...s,id:crypto.randomUUID(),title:"第二轮",start:90,end:190};
  d.sessions.unshift(retest);
  const repeat=prepareForm(d,retest,q);
  const other=prepareForm(d,retest,{...q,scale:"这局时长正合适。"});
  for(const f of [repeat,other])registerForm(d,retest,f);
  const raw="<img src=x onerror=alert(1)> ![x](https://example.com)";
  const replies=[
    {score:1},{score:3},{score:undefined,answers:[raw,""]},
    {formId:repeat.id,score:4},{formId:other.id,score:5},
  ];
  const seen=new Set();
  receive(d,replies.map(o=>previewReply(d,parseReply(make(o)),seen)));
  const v=imported(JSON.stringify(d));
  assert.equal(v.plays[2].response.answers[0],raw);
  assert.deepEqual(ratings(v,s).get(q.scale),{sum:4,n:2});
  assert.deepEqual(comparison(v,s,retest),[
    {q:q.scale,left:"2.0 / 5 · 2 份",right:"4.0 / 5 · 1 份"},
    {q:other.scale,left:"无同题评分",right:"5.0 / 5 · 1 份"},
  ]);
  const report=studyReport(v);
  assert.ok(report.includes("匿名问卷")&&report.includes("匿名评分"));
  assert.ok(!report.includes("<img")&&!report.includes("![x]"));
});
