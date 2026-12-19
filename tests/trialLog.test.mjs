import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { archivePlay, recordNote, matchingRuns, selectedIssue } from "../src/trialLog.ts";
import { snapshot } from "../src/production.ts";
import { validateDraft } from "../src/model.ts";

function fixture() {
  const d=JSON.parse(readFileSync(new URL("../examples/frost-rail.json",import.meta.url)));
  validateDraft(d,true);
  d.items[0].issue="待验证";
  d.playIssue=d.items[0].id;
  d.sessions=[{...selectedIssue(d),title:"测试", start:1000,events:[],config:"四人",price:2,batch:""}];
  return d;
}
test("Closing a playtest keeps the original issue, includes the final note once and survives re-opening",()=>{
  const d=fixture();
  d.playDraft="开局笔记";
  recordNote(d,1100);
  assert.match(d.plays[0].text,/开局 · 开局笔记/);
  d.sessions[0].events.push({at:1200,name:"新回合"});
  d.playDraft="缺燃料";
  recordNote(d,1300);
  assert.match(d.plays[0].text,/第 1 回合/);
  d.price=9;
  d.playDraft="最后一次交付";
  delete d.playIssue;
  archivePlay(d,1800);
  archivePlay(d,1900);
  assert.equal(d.plays.length,3);
  assert.equal(d.plays[0].price,2);
  assert.equal(d.plays[0].issueId,d.items[0].id);
  assert.equal(d.playDraft,"");
  assert.equal(d.plays[0].text.split("最后一次交付").length,2);
  validateDraft(JSON.parse(JSON.stringify(d)),true);
});
test("Kit suggestions prefer latest matching confirmed print per family and ignore archived and mismatched runs",()=>{
  const d=fixture();
  const run={...snapshot(d,"made",false),done:2,at:1};
  const next={...run,id:"new",at:2};
  const panel={...snapshot(d,"tileMade",false),done:4};
  d.runs=[run,panel,next,...[{done:undefined},{archive:true},{price:9},{config:"其他"},{players:2}].map(x=>({...run,at:3,...x}))];
  assert.deepEqual(matchingRuns(d),[next,panel]);
  assert.equal(panel.rows.length,1);
  assert.equal(panel.rows[0].printed,4);
  d.setup.selected=0;
  assert.deepEqual(matchingRuns(d),[]);
});
test("Legacy timed sessions without links keep batch labels and do not fabricate links",()=>{
  const d=fixture();
  const r=snapshot(d,"made",false);
  d.runs=[r];
  const s=d.sessions[0];
  delete s.issueId;
  delete s.issueTitle;
  s.batch=r.id;
  archivePlay(d,2000);
  assert.match(d.plays[0].text,/卡牌/);
  assert.equal(d.plays[0].issueId,undefined);
});
