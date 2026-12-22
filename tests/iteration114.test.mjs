import test from "node:test";
import assert from "node:assert/strict";
import {create, imported, validateDraft} from "../src/model.ts";
import {proposal,propose} from "../src/transfer.ts";
import {tableSnapshot,trialDraft} from "../src/handoff.ts";
import {originLabel,recordNote,saveTableMemo} from "../src/trialLog.ts";

test("Table notes survive reload without changing a lab draft or borrowing a later setup",()=>{
 const d=create(10);
 d.table={w:800,h:500,objects:[]};
 d.playDraft="原始笔记";
 d.playDraft=trialDraft(d,"骰子分布","2D6");
 const draft=d.playDraft;
 d.tableMemo={snapshot:tableSnapshot(d),text:"缺少齿轮",tag:"资源不足",round:3};
 const copy=imported(JSON.stringify(d));
 copy.table.w=1000;
 saveTableMemo(copy,120);
 saveTableMemo(copy,140);
 assert.equal(copy.plays.length,1);
 assert.match(copy.plays[0].configuration,/800 × 500/);
 assert.equal(copy.plays[0].round,3);
 assert.equal(copy.plays[0].source,"table");
 assert.equal(copy.playDraft,draft);
 assert.equal(copy.tableMemo,undefined);
});
test("Confirmed follow-up links preserve original notes and prior issue associations",()=>{
 const d=create(5);
 d.playRound=2; d.playTag="等待过久"; d.playDraft="维修行动过长";
 recordNote(d,500);
 const feedback=d.plays[0];
 const s={feedback,text:feedback.text,label:"试玩",to:"待验证问题"};
 const first=propose(d,s,proposal(d,s));
 assert.equal(d.plays[0].followUps,undefined);
 Object.assign(d,first.patch);
 d.playIssue=first.id;
 d.playDraft="新规则仍需观察"; recordNote(d,800);
 const next={...s,text:d.plays[0].text,feedback:d.plays[0]};
 const second=propose(d,next,proposal(d,next));
 Object.assign(d,second.patch);
 const copy=imported(JSON.stringify(d));
 assert.equal(copy.plays[0].issueId,first.id);
 assert.deepEqual(copy.plays[0].followUps,[second.id]);
 assert.equal(copy.plays[1].text,feedback.text);
 assert.equal(copy.plays[1].tag,"等待过久");
 assert.equal(copy.plays[1].round,2);
});
test("Malformed observations are rejected and legacy records are unchanged",()=>{
 const d=create(5);
 d.plays=[{text:"旧笔记",price:1,date:10}];
 assert.equal(validateDraft(d,true),d);
 for(const invalid of [{tableMemo:{}},{playRound:-1},{playTag:[]},{plays:[{...d.plays[0],followUps:[false]}]}]){
   assert.throws(()=>validateDraft({...d,...invalid},true));
 }
});

test("Simulated, tabletop and manually recorded evidence have distinct labels",()=>{
 assert.equal(originLabel({text:"## 机制推演 · 示例"}),"模拟分析");
 assert.equal(originLabel({text:"试摆 · 规则疑问"}),"虚拟试摆");
 assert.equal(originLabel({source:"note",text:"试摆 · 我的观察"}),"试玩笔记");
 assert.equal(originLabel({source:"session",text:"总结"}),"场次复盘");
});
