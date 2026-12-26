import {test} from "node:test";
import assert from "node:assert/strict";
import {create} from "../src/model.ts";
import {sequence, scenario} from "../src/engine.ts";
import {setupArena} from "../src/arena.ts";
import {validEntries, useAsset} from "../src/asset.ts";
import {personal, parseArchive, restorePlan} from "../src/archive.ts";
import {collectStrategy, packStrategy, previewStrategy, strategyOptions, unpackStrategy} from "../src/strategyAsset.ts";

function game(){
  const d=create(11);
  d.sequence=sequence();
  d.arena=setupArena(d,4);
  Object.assign(d.arena.strategies[0],{action:"进货",resource:"金币"});
  return d;
}
test("A strategy asset carries only preferences and source metadata, never live progress or feedback",()=>{
  const d=game();
  d.plays.push({text:"private interview",date:1,price:2,configuration:"test"});
  const a=collectStrategy(d,0," 追分 ",[]);
  const raw=packStrategy(a);
  assert.equal(a.name,"追分");
  assert.deepEqual(unpackStrategy(raw),a);
  assert.ok(!raw.includes("private interview")&&!raw.includes("sequence"));
  d.arena.strategies[0].risk=8;
  const b=collectStrategy(d,0,"追分",[a]);
  assert.notEqual(a.strategy.id,b.strategy.id);
  assert.equal(a.strategy.model.risk,5);
  assert.equal(b.strategy.version,2);
  assert.equal(collectStrategy(d,1,"追分",[a,b]).strategy.version,1);
  assert.ok(validEntries([a,b]));
  assert.throws(()=>useAsset(d,a));
});
test("Imported strategy revisions reject mixed assets, extra code, malformed weights and duplicate IDs",()=>{
  const entry=collectStrategy(game(),0,"运货",[]);
  assert.equal(validEntries([entry,entry]),false);
  for(const change of [
    e=>{e.strategy.source.seat=-1},e=>{e.strategy.version=0},e=>{e.strategy.id="__proto__"},
    e=>{e.script="extra"},e=>{e.strategy.model.run="extra"},e=>{e.strategy.model.points=1.1},
    e=>{e.media.x="data:"},e=>{e.behavior={}},e=>{e.strategy.model.name="other"},
  ]){
    const bad=structuredClone(entry);
    change(bad);
    assert.equal(validEntries([bad]),false);
    assert.throws(()=>unpackStrategy(JSON.stringify({format:"otgs.strategy/1",entry:bad})));
  }
  assert.throws(()=>unpackStrategy(" ".repeat(65537)));
  assert.throws(()=>unpackStrategy(JSON.stringify({format:"otgs.behavior/1",entry})));
});
test("Cross-game names require unique matches, support explicit removal and affect one selected player only",()=>{
  const a=collectStrategy(game(),0,"运货",[]);
  const d=game();
  d.sequence.phases[0].moves[0].name="补给";
  d.sequence.resources[1].name=" 金币 ";
  const opt=strategyOptions(scenario(d,d.sequence));
  assert.ok(!opt.resource.includes("金币"));
  assert.ok(opt.action.includes("补给"));
  assert.throws(()=>previewStrategy(d,a,1),/找不到行动/);
  assert.throws(()=>previewStrategy(d,a,1,{action:"补给"}),/重名/);
  assert.throws(()=>previewStrategy(d,a,2),/玩家/);
  const before=structuredClone(d);
  const p=previewStrategy(d,a,1,{action:"补给",resource:""});
  assert.deepEqual(d,before);
  assert.equal(p.after.resource,undefined);
  assert.equal(p.after.action,"补给");
  p.commit(d);
  before.arena.strategies[1]=p.after;
  assert.deepEqual(d,before);
  d.arena.strategies[1].name="新策略";
  assert.equal(a.name,"运货");
  assert.equal(a.strategy.model.name,"运货");
  assert.equal(a.strategy.model.action,"进货");
});
test("Cross-window seat or rules changes invalidate a stale strategy preview",()=>{
  const d=game();
  const a=collectStrategy(d,0,"运货",[]);
  const stale=previewStrategy(d,a,1);
  d.arena.strategies[1].reserve=7;
  assert.throws(()=>stale.commit(d),/变化/);
  assert.equal(d.arena.strategies[1].reserve,7);
  const changed=previewStrategy(d,a,1);
  d.sequence.phases[0].moves[0].name="补给";
  assert.throws(()=>changed.commit(d),/变化/);
});
test("Library backup restore isolates copied source IDs and preserves conflicting strategy revisions",()=>{
  const d=game();
  const a=collectStrategy(d,0,"运货",[]);
  const local=personal([],[a],null,[],null);
  const src={format:"otgs.archive/1",created:1,rows:[{doc:d,history:[]}],personal:local};
  const plan=restorePlan(parseArchive(JSON.stringify(src)),local,false);
  assert.equal(plan.next.library.length,2);
  const restored=plan.next.library[1];
  assert.notEqual(restored.strategy.id,a.strategy.id);
  assert.equal(restored.strategy.source.doc,plan.rows[0].doc.id);
  assert.notEqual(restored.strategy.source.doc,d.id);
  assert.deepEqual(restored.strategy.model,a.strategy.model);
  assert.ok(validEntries(plan.next.library));
  assert.equal(plan.conflicts.length,1);
  src.rows=[];
  assert.equal(restorePlan(parseArchive(JSON.stringify(src)),local,false).next.library.length,1);
});
