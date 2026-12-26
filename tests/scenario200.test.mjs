// ROADMAP §3. Pure Node checks of the shared design and simulation core.
// No physical printing, native dialogs, or device transport are simulated here.
import test from "node:test";
import assert from "node:assert/strict";
import {create, imported, piece, validateDraft} from "../src/model.ts";
import {initialLayout, layer} from "../src/layout.ts";
import {move, resource, sequence, scenario, concerns} from "../src/engine.ts";
import {strategies} from "../src/strategy.ts";
import {balanceBatch} from "../src/balance.ts";
import {exampleFor} from "../src/arenaReport.ts";
import {openRoute} from "../src/replay.ts";
import {captureStep} from "../src/traceEvidence.ts";
import {selectProfile} from "../src/setup.ts";
import {collectBehavior, behaviorDefaults, previewBehavior, packBehavior, unpackBehavior} from "../src/behaviorAsset.ts";
import {newFamily, branch, locked, familyBundle, readBundle, withDependencies} from "../src/family.ts";
import {collect} from "../src/project.ts";
import {previewSync,applySync} from "../src/familySync.ts";
import {inspectFamily} from "../src/familyCheck.ts";
import {preview, materialize, reopen} from "../src/familyPreview.ts";
import {editionPreview, evolve, lineage} from "../src/familyEdition.ts";
import {delivery, deliveryJSON} from "../src/familyDelivery.ts";
import {snapshot, complete} from "../src/production.ts";

const icon="data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";
const key=g=>g.family.key;
const choose=(...games)=>({selected:games.map(key),current:false,choices:{}});
const card=(name,n)=>({...piece(name,"card",0,0,"在港口使用。"),n});
const oil=g=>g.sequence.resources.find(v=>v.name==="灯油");

// The night sailing action costs two oil. An otherwise valid stand-alone
// day sailing edition limits oil to one. Neither name nor load order can
// decide whether the combined game is playable.
function island(){
  const source=create(11);
  source.title="盐灯群岛";
  source.project={id:"old-project",name:"原项目"};
  source.items=[card("航图",4),card("港令",2)];
  source.media={lamp:icon};
  source.assets=["lamp"];
  source.items[0].layout=initialLayout();
  source.items[0].layout.layers.push({...layer("image","lamp"),x:45,y:2,w:10,h:10});
  source.rules="进货需支付 {价格} 枚金币。\n\n[[流程]]";
  const s=source.sequence=sequence();
  s.rotate=false;
  s.hand={pile:"主牌堆",start:1,limit:4};
  const fuel={...resource("灯油"),limit:3};
  s.resources.push(fuel);
  s.phases[0].moves.push(move("领油",[{id:fuel.id,min:0,delta:1}]));
  const base=newFamily(source,source.title);
  const a=branch(base,"夜航团","expansion");
  const b=branch(base,"日航局","standalone");
  const promo=branch(base,"瞭望员","promo",[key(a)]);
  const sequel=branch(base,"群岛外海","series",[],[key(a)]);
  const all=[base,a,b,promo,sequel];
  a.price=3;
  a.setup.profiles[1].coins=7;
  a.items.push(card("夜航证",3));
  oil(a).limit=5;
  a.sequence.phases[0].moves.push(move("夜航",[
    {id:fuel.id,min:2,delta:-2},{id:s.resources[2].id,min:0,delta:2},
  ]));
  b.price=1;
  b.setup.profiles[0].coins=5;
  b.items.push(card("日航证",2));
  oil(b).limit=1;
  promo.items.push(card("瞭望员",1));
  // Simulate losing the source project after the independent snapshots exist.
  source.media={};source.rules="原稿已修改";source.sequence.phases=[];
  return {base,a,b,promo,sequel,all};
}

function resolve({base,a,b,all},allowNight=true){
  const selection=choose(a,b);
  const p=preview(base,all,selection);
  assert.equal(p.pending,2);
  for(const row of p.conflicts){
    const field=JSON.parse(row.key).at(-1);
    assert.ok(["price","limit"].includes(field));
    selection.choices[row.key]=key(field==="limit"&&allowNight?a:b);
  }
  return selection;
}

function exercise(d,profile){
  const v=structuredClone(d);
  selectProfile(v,profile);
  const c=scenario(v,v.sequence);
  assert.deepEqual(concerns(c),[]);
  const plan={scenario:c,strategies:strategies().slice(0,c.players),seed:207,count:8,rotate:true};
  const batch=balanceBatch(plan);
  for(let i=0;i<plan.count;i++)batch.run();
  const result=batch.summary();
  assert.equal(result.games,plan.count*c.players);
  assert.equal(result.settled,result.games);
  const {run}=exampleFor({plan,result,label:d.title},result.examples[0]);
  assert.equal(openRoute(run).steps.length,run.choices.length+1);
  return {coins:c.resources[0].start,players:c.players,cards:c.piles[0].cards.reduce((n,p)=>n+p.n,0)};
}

test("Salt Lanterns · isolated expansions, promotion dependencies and a spin-off with a mapped economy",()=>{
  const {base,a,b,promo,sequel,all}=island();
  const original=JSON.stringify([base,a,b,promo]);
  assert.equal(collect([a],[a]).missing,1);
  const independent=imported(JSON.stringify(b));
  assert.equal(collect([independent],[independent]).missing,0);
  assert.deepEqual(exercise(independent,0),{coins:5,players:2,cards:8});
  assert.match(preview(base,all,choose(promo)).issues.join(" "),/需要同时启用/);
  const selection=choose(promo);
  selection.selected=withDependencies(all,selection.selected);
  const withPromo=preview(base,all,selection);
  assert.equal(withPromo.count,0);
  assert.equal(withPromo.check.after.cards,10);
  assert.match(preview(base,all,choose(a,sequel)).issues.join(" "),/不能同时启用/);

  const asset=unpackBehavior(packBehavior(collectBehavior(a,[{stage:0,actions:[0,2,3]}],"港口贸易")));
  sequel.price=4;
  sequel.sequence=sequence();
  const coin=sequel.sequence.resources[0];
  coin.name="潮贝";
  const map=behaviorDefaults(sequel,asset.behavior);
  map.resources[asset.behavior.script.resources.findIndex(r=>r.coins)]=coin.id;
  const staged=previewBehavior(sequel,asset,map);
  assert.equal(staged.added.resources,1);
  staged.commit(sequel);
  const local=scenario(sequel,sequel.sequence);
  const payment=local.phases.at(-1).moves[0].effects[0];
  assert.equal(payment.id,coin.id);
  assert.notEqual(payment.id,a.sequence.resources[0].id);
  assert.equal(payment.delta,-4);
  assert.equal(local.phases.at(-1).moves.at(-1).name,"夜航");
  assert.equal(sequel.project,undefined);
  assert.equal(sequel.rules,base.rules);
  assert.equal(sequel.media.lamp,icon);
  assert.deepEqual(sequel.items[0].layout,base.items[0].layout);
  assert.deepEqual(inspectFamily(sequel).errors,[]);
  assert.equal(JSON.stringify([base,a,b,promo]),original);
});

test("Salt Lanterns · minimal oil conflict, reversible resolution, four live configurations in two player counts",async()=>{
  const f=island(),{base,a,b,all}=f;
  const untouched=JSON.stringify(all);
  const blocked=resolve(f,false);
  const problem=preview(base,all,blocked);
  assert.equal(problem.pending,0);
  assert.match(problem.check.errors.join(" "),/夜航.*灯油.*上限为 1/);
  await assert.rejects(materialize(base,all,blocked,"不可用"));
  const selection=resolve(f);
  const accepted=preview(base,all,selection);
  assert.equal(accepted.count,0);
  assert.equal(accepted.draft.price,1);
  assert.equal(oil(accepted.draft).limit,5);
  const reversed=preview(base,[...all].reverse(),{...selection,selected:[...selection.selected].reverse()});
  assert.deepEqual(reversed,accepted);
  const editions=[];
  for(const [title,s,n,m,coins] of [
    ["基础",choose(),6,4,[6,6]],
    ["夜航",choose(a),9,5,[6,7]],
    ["日航",choose(b),8,4,[5,6]],
    ["昼夜",selection,11,5,[5,7]],
  ]){
    const v=await materialize(base,all,s,title);
    editions.push(v);
    const report=inspectFamily(v);
    assert.deepEqual(report.errors,[]);
    assert.equal(report.after.actions,m);
    assert.equal(report.after.cards,n);
    assert.equal(delivery(v).totals.print,n);
    for(const [i,players] of [2,4].entries()){
      assert.deepEqual(exercise(v,i),{coins:coins[i],players,cards:n});
    }
  }
  const combo=editions.at(-1);
  // Collect oil twice in two full rounds, then make the new move.
  const route=openRoute({key:JSON.stringify(scenario(combo,combo.sequence)),seed:207,
    choices:[2,2,-1,-1,2,2,-1,-1,3]});
  const step=captureStep(route,9);
  assert.equal(step.action,"夜航");
  assert.ok(step.changes.some(c=>c.label.includes("灯油")&&c.before===2&&c.after===0));
  const restored=readBundle(familyBundle(base,[...all,...editions]));
  for(const saved of restored.filter(v=>v.family.kind==="mix")){
    const r=await reopen(restored[0],restored,saved);
    assert.ok(r.live);
    const rebuilt=preview(restored[0],restored,r.selection);
    assert.deepEqual(rebuilt.draft.sequence,saved.sequence);
    assert.deepEqual(rebuilt.draft.items,saved.items);
    assert.equal(rebuilt.draft.media.lamp,icon);
  }
  assert.equal(JSON.stringify(all),untouched);
});

test("Salt Lanterns · immutable earlier configuration, explicit member migration, replacement and supplemental runs",async()=>{
  const f=island(),{base,a,b,promo,all}=f;
  const first=locked(base);
  const saved=await materialize(base,all,resolve(f),"昼夜");
  const previous=JSON.stringify([a,b,promo,saved]);
  base.price=4;
  base.items[0].text="新版航图";
  oil(base).limit=4;
  const selected=[a,b,promo].map(key);
  const pending=editionPreview(base,all,selected);
  assert.equal(pending.pending,4);
  assert.equal(pending.changes.length,3);
  await assert.rejects(evolve(base,all,selected,{},"二刷"));
  const choices=Object.fromEntries(pending.rows.map(row=>[key(row.game),
    Object.fromEntries(row.conflicts.map(field=>[field.key,key(row.game)]))]));
  const next=await evolve(base,all,selected,choices,"二刷");
  assert.equal(lineage(next[0]),lineage(base));
  assert.notEqual(next[0].family.group,base.family.group);
  assert.deepEqual(next.map(key),["base",...selected]);
  assert.deepEqual(next.map(g=>g.price),[4,3,1,4]);
  assert.deepEqual(next.map(g=>oil(g).limit),[4,5,1,4]);
  assert.deepEqual(next[3].family.requires,[key(a)]);
  assert.equal(next[1].items[0].text,"新版航图");
  assert.deepEqual(locked(base),first);
  assert.equal((await reopen(base,all,saved)).live,true);
  await assert.rejects(reopen(next[0],next,saved));
  assert.equal(JSON.stringify([a,b,promo,saved]),previous);

  assert.equal(delivery(saved,first).totals.print,5);
  const replacement=delivery(next[0],first);
  assert.equal(replacement.totals.print,4);
  assert.equal(replacement.rows.find(r=>r.id===first.items[0].id).status,"替换重印");
  const physical=structuredClone(saved);
  for(const [mode,n] of [["box",11],["multi",33],["single",11]]){
    physical.setup.mode=mode;
    const plan=JSON.parse(deliveryJSON(delivery(physical)));
    assert.equal(plan.totals.print,n);
    assert.deepEqual(physical.made,{});
  }
  const run=snapshot(physical,"made",false);
  physical.runs=[run];
  const [night,day]=[a.items.at(-1).id,b.items.at(-1).id];
  complete(physical,run,new Map([[night,1],[day,0]]));
  const remaining=snapshot(physical,"made",true).rows;
  assert.deepEqual(new Map(remaining.map(r=>[r.id,r.printed])),new Map([[night,2],[day,2]]));
  validateDraft(physical,true);
  assert.equal(JSON.stringify([a,b,promo,saved]),previous);
});

test("Salt Lanterns · update a shared graphic without resetting the spin-off price, local wording or historical paper",()=>{
  const {base,sequel}=island();
  const first=locked(base);
  sequel.price=4;
  sequel.items[0].text="潮贝交易。";
  const run=snapshot(sequel,"made",false);
  sequel.runs=[run];
  complete(sequel,run);
  base.price=5;
  base.items[0].layout.layers[0].color="#445544";
  const before=JSON.stringify([base,sequel]);
  const initial=previewSync(base,sequel,base);
  assert.equal(initial.pending,1);
  const conflict=initial.rows.find(r=>r.conflict);
  assert.equal(conflict.label,"共享价格");
  const keep={[conflict.key]:"keep"};
  const review=previewSync(base,sequel,base,keep);
  assert.equal(review.ready,true);
  const updated=applySync(base,sequel,base,keep,review);
  assert.equal(updated.price,4);
  assert.equal(updated.items[0].text,"潮贝交易。");
  assert.deepEqual(updated.items[0].layout,base.items[0].layout);
  assert.deepEqual(updated.runs,[run]);
  assert.deepEqual(snapshot(updated,"made",true).rows.map(r=>r.printed),[4]);
  assert.equal(delivery(updated,sequel).totals.print,4);
  assert.equal(JSON.stringify([base,sequel]),before);
  assert.deepEqual(locked(base),first);
});
