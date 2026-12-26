import { test } from "node:test";
import assert from "node:assert/strict";
import { studyReport } from "../src/studyReport.ts";
import { create } from "../src/model.ts";
import { currentTarget, previewTargetChange } from "../src/target160.ts";

test("A report follows numbered evidence through a pre-test, real card change and retest without exposing IDs",()=>{
  const d=create(5,true), card=d.items[1];
  const before=currentTarget(d,{kind:"card",id:card.id});
  const goal={id:"private-goal",title:"各自决定",hypothesis:"多一个可选项",criterion:"能独立选择",target:{before,impact:""},
    metric:{name:"自主选择",direction:"min",threshold:2}};
  const session={goalId:goal.id,title:"工程师",start:100,end:200,batch:"private-kit",config:"两人试玩",price:2,
    edition:"第一版",batches:["救援甲版"],events:[{name:"请求支援",at:110}],test:goal};
  d.goals=[goal];
  d.sessions=[{...session,id:"private-retest",decisionId:"private-change",measure:2,batches:["救援乙版"],edition:"复测版"},
    {...session,id:"private-base",measure:0}];
  const target=previewTargetChange(d,before,"支付 {价格} 枚金币并救援。");
  const note={source:"note",date:166,goalId:goal.id,price:2,kind:"quote",role:"工程师"};
  d.plays=[{...note,sessionId:"private-retest",id:"private-note2",text:"我能自己选",response:{formId:"private-form",score:4}},
    {...note,sessionId:"private-base",id:"private-note",text:"一直在等待。"}];
  d.forms=[{id:"private-form",sessionId:"private-retest",scale:"能独立判断"}];
  d.decisions=[{id:"private-change",goalId:goal.id,strategy:"试改",reason:"增加选择",plan:"重新试一局",at:199,
    target,evidence:["private-note"],baseline:"private-base",
    reviews:[{sessionId:"private-retest",evidence:["private-note2"],at:201,outcome:"有改善",reason:"能独自出牌"}]}];
  const saved=JSON.stringify(d), report=studyReport(d);
  for(const s of ["决策 1","目标 1","场次 1","场次 2","复测判断 · 有改善","依据 记录 1","现场依据 · 记录 2","工程师","救援甲版","救援乙版",
    "制作批次有变","能独立判断","4.0 / 5","一直在等待。","0 次 · 未达标准 → 2 次 · 达到标准",before.text,target.after.text])assert.ok(report.includes(s),s);
  assert.ok(!report.includes("private-")&&!report.includes(card.id));
  assert.equal(JSON.stringify(d),saved);
});

test("Preserve legacy fields and disable Markdown, HTML, and tracking images in player answers",()=>{
  const d=create();
  d.plays=[{date:500,price:3,configuration:"两人局",text:"得分 1 / 0 / 0 / 0",round:5,
    tag:"规则疑问",issueTitle:"能完成吗",followUps:[d.items[0].id,"lost"]},
    {source:"note",response:{},date:550,price:2,text:'<img src=x>\r\n![bad](https://bad.invalid)\n# 偷换标题\n~~~'}];
  const report=studyReport(d);
  for(const s of ["匿名问卷","两人局 · 价格 3","得分 1 / 0 / 0 / 0","第 5 回合","分类 · 规则疑问","验证问题 · 能完成吗",
    "跟进 · "+d.items[0].title,"跟进 · 已移除","&lt;img"])assert.ok(report.includes(s),s);
  for(const s of ["<img","![","https://","\n# 偷换","~~~"])assert.ok(!report.includes(s),s);
});

test("A projected step keeps resolved rules and never inherits the current price",()=>{
  const d=create();
  d.plays=[{date:2,source:"simulation",trace:{mode:"preview",rule:"灯油耗尽",step:8},text:"送入内港",price:8432}];
  const report=studyReport(d);
  assert.ok(report.includes("模拟分析")&&report.includes("试算 · 未执行")&&report.includes("灯油耗尽"));
  assert.ok(!report.includes("8432"));
});
