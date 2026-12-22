import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { openRoute, frameAt, trial } from "../src/replay.ts";
import { create, validateDraft } from "../src/model.ts";
import { scenario, sequence, sampleSeed, survey, simulate } from "../src/engine.ts";
import { expedition } from "../src/expedition.ts";
import { buildIdea, ideaPlan } from "../src/ideaLab.ts";
import { actionFixture, tryAction, withCondition, testCases, sampleBatch, emptyBatch } from "../src/actionBench.ts";
import { part, blank } from "../src/atlas.ts";
import { unpackPart, collectParts, previewParts, partLayers } from "../src/partAsset.ts";
import { collectBehavior, unpackBehavior } from "../src/behaviorAsset.ts";
import { validEntries, useAsset } from "../src/asset.ts";
import { personal, parseArchive, restorePlan } from "../src/archive.ts";

test("Lightkeeper ships a playable example and both of its reusable assets",()=>{
  const file=suffix=>readFileSync(new URL("../docs/examples/lightkeeper"+suffix+".json",import.meta.url),"utf8");
  const d=validateDraft(JSON.parse(file("")));
  const route=openRoute(d.sequence.run);
  assert.equal(d.sequence.run.key,JSON.stringify(scenario(d,d.sequence)));
  assert.equal(route.steps.length,9);
  assert.equal(frameAt(route,7).game.slots[0][0],1);
  assert.match(trial(route,7,0).next.failure,/全员失败/);
  assert.equal(trial(route,7,2).next.slots[0][0],2);
  assert.equal(d.atlas.tiles.length,2);
  assert.ok(validEntries([unpackPart(file(".part")),unpackBehavior(file(".behavior"))]));
});

test("Trading probe resolves the actual price, uses minimum stock, and respects player and supply caps",()=>{
  const d=create(11);
  d.sequence=sequence();
  d.price=3;
  d.sequence.resources[1].limit=1;
  const snapshot=JSON.stringify(d);
  const c=actionFixture(d,0,0);
  const rows=testCases(c);
  assert.deepEqual(rows.map(v=>v.amount),[0,3,2,1]);
  assert.deepEqual(rows.map(v=>tryAction(withCondition(c,v.index,v.amount),42).allowed),[true,true,false,false]);
  const enough=tryAction(withCondition(c,0,3),42);
  assert.deepEqual(enough.changes.map(t=>[t.before,t.after]),[[3,0],[0,1]]);
  assert.match(tryAction(withCondition(c,0,2),42).reason,/金币 还差 1/);
  assert.throws(()=>withCondition(c,1,2),/超过上限/);
  assert.throws(()=>tryAction(c,0),/发牌编号/);
  assert.equal(JSON.stringify(d),snapshot);
  d.sequence.phases[0].moves[0].effects[0].min=5;
  const min=actionFixture(d,0,0);
  assert.equal(testCases(min)[1].amount,5);
  assert.equal(tryAction(withCondition(min,0,5),42).changes[0].after,2);
});

test("Isolate a later action from draft order, preserve the actual run and never treat a secret bid as a normal move",()=>{
  const d=create(11);
  d.sequence=sequence();
  d.sequence.run={key:JSON.stringify(scenario(d,d.sequence)),choices:[0],seed:12};
  const original=structuredClone(d);
  const sell=actionFixture(d,1,0);
  assert.equal(tryAction(sell,2).allowed,false);
  assert.equal(tryAction(withCondition(sell,1,1),2).hit,2);
  assert.deepEqual(d,original);
  const [pay,reward]=d.sequence.resources;
  d.sequence.phases[0]={name:"招标",bid:{pay:pay.id,reward:reward.id,amount:1,max:4,lower:true},once:false,moves:[]};
  assert.throws(()=>actionFixture(d,0,0),/暗标/);
});

test("All sample paths use the same spread, retain the first seed and stay within the replay range",()=>{
  assert.equal(sampleSeed(999999,0),999999);
  const seeds=Array.from({length:10000},(_,i)=>sampleSeed(95,i));
  assert.equal(new Set(seeds).size,seeds.length);
  assert(seeds.every(n=>n>0&&n<=999999));
  const opening=seeds.slice(0,100).map(n=>((Math.imul(n,1664525)+1013904223)>>>0)/4294967296);
  assert.equal(new Set(opening.map(v=>Math.floor(v*10))).size,10);
});

test("Spread surveys explain and replay a real obstruction without changing sequential legacy surveys",()=>{
  const d=expedition(), c=scenario(d,d.sequence);
  const run=mode=>{
    const batch=survey(c,42,100,"random",mode);
    for(let i=0;i<100;i++)batch.run(i);
    return batch.summary();
  };
  const old=run("sequential"), next=run("spread");
  assert.deepEqual(run(),old);
  assert.deepEqual(run("spread"),next);
  assert.notEqual(next.example.seed,old.example.seed);
  const {seed,choices}=next.example;
  const game=simulate(c,seed,choices);
  assert.equal(game.done,false);
  assert.equal(game.invalid,false);
  assert(game.blocked.length && game.blocked.every(Boolean));
});

test("Suggested starts never exceed a resource cap, and an opening loss is not attributed to the move",()=>{
  const {draft}=buildIdea(ideaPlan());
  const c=actionFixture(draft,0,2);
  const i=c.resources.findIndex(r=>r.shared);
  c.resources[i].limit=c.resources[i].start=3;
  assert.deepEqual(testCases(c).filter(t=>t.index===i).map(t=>t.amount),[3,2]);
  const loss=tryAction(withCondition(c,i,0),95);
  assert.ok(loss.failure && !loss.allowed);
  const sample=sampleBatch(withCondition(c,i,0),95,emptyBatch(),3);
  assert.deepEqual([sample.legal,sample.losses],[0,0]);
});

test("Hand trials are reproducible across chunks, preserve immediate failure and omit hidden hands",()=>{
  const {draft}=buildIdea(ideaPlan());
  const ref=structuredClone(draft);
  const c=actionFixture(draft,0,2);
  assert.equal(tryAction(c,95).hit,4);
  const shortage=withCondition(c,c.resources.findIndex(r=>r.shared),3);
  assert.equal(tryAction(shortage,95).failure,true);
  const batch=sampleBatch(c,95,emptyBatch(),100);
  assert(batch.legal>0&&batch.legal<100);
  assert.equal(tryAction(c,batch.firstLegal).allowed,true);
  assert.equal(tryAction(c,batch.firstBlocked).allowed,false);
  assert.equal(sampleBatch(shortage,95,emptyBatch(),100).losses,batch.legal);
  const short=sampleBatch(c,95,emptyBatch(),7);
  assert.deepEqual(sampleBatch(c,95,short,93),batch);
  assert.equal(JSON.stringify(batch).includes("飞跃"),false);
  assert.deepEqual(draft,ref);
});

function fixture(){
  const d=create(11);
  d.sequence=sequence();
  const t=part("token");
  d.atlas=blank();
  d.atlas.tiles.push(t);
  const v1=collectParts(d,[t.id],[],"货物");
  t.title="精装货物";
  const v2=collectParts(d,[t.id],[],"货物",v1.part);
  const behavior=collectBehavior(d,[{stage:0,actions:[0]}],"采购");
  return {d,v1,v2,behavior,items:[{...v2,previousPart:v1},behavior]};
}
const info=items=>personal([],items,null,[],null);
test("Malformed, mixed, duplicate and detached old snapshots cannot enter the library",()=>{
  const {d,v1,v2,behavior,items}=fixture();
  assert.equal(validEntries(items),true);
  assert.throws(()=>useAsset(d,v1));
  assert.throws(()=>useAsset(d,behavior));
  for(const list of [[v1,v2],[behavior,behavior],[{...v1,...behavior}],[{...behavior,previousPart:v1}],
    [{...v1,previousPart:v2}],[{...v2,previousPart:{...v1,previousPart:v2}}],[{...v2,part:null}],
    [{...behavior,behavior:null}],[{...v2,previousPart:{...v1,part:{...v1.part,id:"foreign"}}}]]) {
    assert.equal(validEntries(list),false);
  }
});
test("Restore remaps the part, its revision, source and locked linked history together, while isolating behavior assets",()=>{
  const {d,v1,v2,behavior,items}=fixture();
  const dest=create(7);
  previewParts(dest,v1,{mode:"link",layers:partLayers}).commit(dest);
  const locked={label:"首测",at:10,locked:true,data:JSON.stringify(dest)};
  dest.atlas.tiles[0].n=10;
  const archive=parseArchive(JSON.stringify({format:"otgs.archive/1",created:1,personal:info(items),
    rows:[{doc:d,history:[]},{doc:dest,history:[locked]}]}));
  const {rows,next,conflicts}=restorePlan(archive,info(items),false);
  assert.equal(conflicts.length,2);
  assert.equal(validEntries(next.library),true);
  const [origin,target]=rows;
  const [restored,reusable]=next.library.slice(-2);
  assert.notEqual(reusable.behavior.id,behavior.behavior.id);
  assert.equal(reusable.behavior.source.doc,origin.doc.id);
  assert.notEqual(restored.part.id,v2.part.id);
  assert.equal(restored.part.source.doc,origin.doc.id);
  assert.equal(restored.previousPart.part.id,restored.part.id);
  assert.equal(restored.previousPart.part.source.doc,origin.doc.id);
  assert.equal(target.history[0].locked,true);
  const previous=JSON.parse(target.history[0].data);
  for(const doc of [target.doc,previous]){
    assert.equal(doc.atlas.tiles[0].partLink.id,restored.part.id);
    assert.equal(doc.atlas.tiles[0].partLink.item,v1.part.tiles[0].id);
    previewParts(doc,restored,{mode:"update",layers:partLayers}).commit(doc);
    assert.equal(doc.atlas.tiles[0].title,"精装货物");
  }
  assert.equal(target.doc.atlas.tiles[0].n,10);
  assert.doesNotThrow(()=>parseArchive(JSON.stringify({...archive,rows,personal:next})));
});
