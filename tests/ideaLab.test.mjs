import test from "node:test";
import assert from "node:assert/strict";
import { buildIdea, ideaPlan, inspectPlan, nextMix } from "../src/ideaLab.ts";
import { concerns, scenario, simulate, dealSummary } from "../src/engine.ts";
import { rules, tableIssue, tableWarnings } from "../src/design.ts";
import { manifestRow, validateDraft } from "../src/model.ts";

test("The bridge prototype deals all 18 physical cards using the mechanism engine",()=>{
  const p=ideaPlan();
  const {draft,game,cards}=buildIdea(p);
  assert.equal(draft.tool,10);
  assert.equal(draft.title,"无声之桥");
  assert.equal(dealSummary(draft).remaining,12);
  assert.equal(cards.reduce((sum,c)=>sum+manifestRow(draft,c).total,0),18);
  assert.equal(tableIssue(draft),"");
  assert.deepEqual(tableWarnings(draft.table),[]);
  assert.deepEqual(game.hands.map(hand=>new Set(hand).size),[3,3]);
  const pile=draft.table.objects.filter(o=>o.source).map(o=>o.source);
  assert.deepEqual(pile.slice(0,6),game.hands.flat());
  assert.equal(pile.length,18);
  for(const card of cards) assert.equal(pile.filter(id=>id===card.id).length,card.n);
  const json=validateDraft(JSON.parse(JSON.stringify(draft)),true);
  assert.deepEqual(json,draft);
  const c=scenario(json,json.sequence);
  assert.equal(json.sequence.run.key,JSON.stringify(c));
  assert.deepEqual(concerns(c),[]);
  assert.deepEqual(simulate(c,json.sequence.run.seed,[]).hands,game.hands);
  assert.match(rules(json),/8 张加固、6 张慢行、4 张飞跃/);
  assert.doesNotMatch(rules(json),/\[\[/);
  const leap=simulate(c,p.seed,[2]);
  assert.deepEqual(leap.scores,[4,0]);
  assert.equal(leap.slots[0][0],3);
  assert.equal(leap.hands[0].length,3);
  assert.equal(leap.piles[0].left,11);
  assert.equal(simulate(c,p.seed,[2,2]).failure.includes("全员失败"),true);
  const safe=simulate(c,p.seed,[],"priority");
  assert.equal(safe.done,true);
  assert.equal(safe.stalled,"");
  assert.equal(safe.invalid,false);
  assert.equal(safe.round,p.rounds);
});
test("All twelve mixes keep the designer's text, custom deck and original source intact",()=>{
  const seed={title:"灯塔",text:"把最后一份燃料留给谁？",question:"玩家会保留备用油吗？",source:"我的笔记"};
  const p=ideaPlan(seed);
  p.deck[0].name="照明";
  p.deck[0].n=4;
  assert.equal(p.question,seed.question);
  const seen=new Set();
  for(let i=0;i<12;i++){
    Object.assign(p,nextMix(p));
    seen.add(JSON.stringify([p.shared,p.talk,p.rotate]));
    const {draft,scenario:c}=buildIdea(p,seed.source);
    assert.equal(draft.sequence.rotate,p.rotate);
    assert.equal(draft.title,seed.title);
    assert.equal(draft.items.find(x=>x.category===seed.source).text,seed.text);
    assert.equal(draft.items.find(x=>x.id===draft.playIssue).text,p.question);
    assert.equal(draft.items[0].title,"照明");
    assert.equal(draft.items[0].n,4);
    assert.equal(c.resources[0].shared,p.shared);
    assert.equal(c.floors.length,p.shared?1:0);
    assert.deepEqual(concerns(c),[]);
  }
  assert.equal(seen.size,12);
  assert.equal(seed.title,"灯塔");
});
test("Short hands, malformed rows and duplicate actions are blocked before creation",()=>{
  const p=ideaPlan();
  p.players=8;
  assert.match(inspectPlan(p),/还差 6 张/);
  assert.throws(()=>buildIdea(p),/还差/);
  p.deck[0].n+=6;
  assert.equal(inspectPlan(p),"");
  const {scenario:c,game}=buildIdea(p);
  assert.equal(game.piles[0].left,0);
  assert.equal(simulate(c,p.seed,[],"random").invalid,false);
  p.deck[1].name="休整";
  assert.match(inspectPlan(p),/重名/);
  p.deck[1].name="更名";
  for(const n of [-1,1.5,0,100,Infinity,"",NaN]) {
    p.deck[0].n=n;
    assert.throws(()=>buildIdea(p));
  }
});
test("The largest prototype layout fits all seats and cards and the move budget",()=>{
  const p=ideaPlan();
  p.players=8;p.hand=10;p.rounds=30;
  p.deck=Array.from({length:31},(_,i)=>({name:"牌"+i,n:i===0?10:13,points:i,change:i-20}));
  const {draft,scenario:c}=buildIdea(p);
  assert.equal(draft.table.objects.filter(x=>x.source).length,400);
  assert.deepEqual(tableWarnings(draft.table),[]);
  const final=simulate(c,p.seed,[],"random");
  assert.ok(final.done&&!final.invalid&&!final.stalled);
  p.deck[0].n++;
  assert.match(inspectPlan(p),/400/);
});
