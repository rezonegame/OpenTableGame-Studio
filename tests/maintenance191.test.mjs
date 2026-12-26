import test from "node:test";
import assert from "node:assert/strict";
import { create } from "../src/model.ts";
import { branch, harborFamily, locked } from "../src/family.ts";
import { evolve, lineage } from "../src/familyEdition.ts";
import { materialize, reopen } from "../src/familyPreview.ts";
import { bundle, collect, copyGroup, unpack } from "../src/project.ts";
import { conflictCopy, reconcile } from "../src/reconcile.ts";
import { parseArchive, personal, restorePlan, summary } from "../src/archive.ts";
import { archiveStamp, previousRestore, restoreSession } from "../src/restoreSession.ts";
import { collectCard, insertCard } from "../src/cardAsset.ts";
import { collectSet, previewSet, commitSet } from "../src/cardSet.ts";
import { blank, part } from "../src/atlas.ts";
import { collectParts, previewParts, partLayers } from "../src/partAsset.ts";
import { reference } from "../src/workspace.ts";
import { initial } from "../src/setup.ts";

const project = {id:"harbor",name:"雾港"};
const profile = (library = []) => personal([],library,null,[],null);
function archive(docs, incoming = profile()) {
  const rows = docs.map(doc => ({doc,history:[
    {label:"定稿",locked:true,at:1,data:JSON.stringify(doc)},
  ]}));
  return parseArchive(JSON.stringify({format:"otgs.archive/1",created:12,rows,personal:incoming}));
}

test("Recovering a conflicted project draft cannot duplicate its source or active family membership", () => {
  const [root] = harborFamily();
  const [d] = copyGroup([root],project);
  d.made[d.items[1].id] = {n:4,key:"旧版"};
  d.items[1].reference = reference(d,d.items[2].id);
  d.plays.push({text:"测试",date:13,price:2});
  const prior = JSON.stringify(d);
  const copy = conflictCopy(d);
  assert.notEqual(copy.id,d.id);
  assert.deepEqual(copy.project,project);
  assert.notEqual(copy.family.group,d.family.group);
  assert.equal(lineage(copy),lineage(d));
  assert.deepEqual(locked(copy),locked(d));
  assert.equal(copy.items[1].reference.doc,copy.id);
  assert.deepEqual(copy.plays,d.plays);
  assert.deepEqual(copy.made,d.made);
  copy.plays[0].text = "改动";
  assert.equal(JSON.stringify(d),prior);
});

test("An external file with another edition's identity cannot supply unrelated automatic edits", () => {
  const [base] = harborFamily(), mine = structuredClone(base), other = structuredClone(base);
  mine.title = "修订中";
  other.price = 7;
  other.family.group = "other";
  const plan = reconcile(base,mine,other);
  assert.equal(plan.changes[0].conflict,true);
  assert.deepEqual(plan.draft,mine);
  other.family = structuredClone(base.family);
  assert.equal(reconcile(base,mine,other).draft.price,7);
});

test("New members, mixes and revised editions stay in the project and never inherit copy provenance", async () => {
  const [original] = harborFamily();
  const [base] = copyGroup([original],project);
  const child = branch(base,"新港","series");
  child.price = 3;
  const mix = await materialize(base,[base,child],{selected:[child.family.key],current:false,choices:{}},"首印");
  const revised = await evolve(base,[base,child],[child.family.key],{},"第二版");
  for (const g of [child,mix,...revised]) assert.deepEqual(g.project,project);
  assert.ok(base.project.source && base.project.familySource);
  const all = [base,child,mix,...revised];
  const loaded = unpack(bundle(project.name,all.filter(d=>d.project?.id===project.id)));
  assert.equal(loaded.length,5);
  assert.equal(new Set(loaded.map(d=>d.project.id)).size,1);
  assert.equal(new Set(loaded.map(d=>d.family.group)).size,2);
  assert.equal(lineage(loaded[0]),lineage(loaded[3]));
  assert.equal((await reopen(loaded[0],loaded.slice(0,3),loaded[2])).live,true);
  assert.deepEqual(loaded[3].family.history,revised[0].family.history);
});

test("A local project prerequisite works after its original leaves, without reusing another project's IDs", () => {
  const [base,a,,promo] = harborFamily();
  const imported = copyGroup([base,a],project);
  const pending = collect([promo,...imported],[promo],true,imported);
  assert.equal(pending.missing,0);
  assert.deepEqual(pending.docs,[promo]);
  const [joined] = copyGroup(pending.docs,project,imported);
  assert.equal(joined.family.group,imported[0].family.group);
  const [other] = copyGroup([promo],{id:"elsewhere",name:"独立"},imported);
  assert.notEqual(other.family.group,imported[0].family.group);
  assert.equal(summary(archive([promo])).missing,2);
  assert.equal(summary(archive([...imported,joined])).missing,0);
});

test("Project export strips inventory references without deleting ordinary object IDs called stockId", () => {
  const d = create(1);
  d.setup = initial(6);
  d.setup.supplies[0].stockId = "local-private-ID";
  d.items[0].id = "stockId";
  d.setup.profiles[0].cards.stockId = 7;
  const payload = bundle("备用项目",[d]);
  const [local] = unpack(payload);
  assert.equal(local.setup.profiles[0].cards.stockId,7);
  assert.ok(!payload.includes("local-private-ID"));
  assert.equal(d.setup.supplies[0].stockId,"local-private-ID");
});

test("Missing assets in an old archive cannot bind to unrelated card, set and part IDs in the local library", () => {
  const source = create(1,true), target = create(8);
  source.atlas = blank();
  source.atlas.tiles.push(part("token"));
  const card = collectCard(source,source.items[1]);
  const set = collectSet(source,source.items.slice(1),"货物");
  const parts = collectParts(source,source.atlas.tiles.map(t=>t.id),[],"纸样");
  insertCard(target,card,true);
  commitSet(target,previewSet(target,set,{mode:"link"}));
  previewParts(target,parts,{mode:"link",layers:partLayers}).commit(target);
  const ids = d => [
    d.items.find(p=>p.assetLink).assetLink.id,
    ...d.items.filter(p=>p.setLink).map(p=>p.setLink.id),
    d.atlas.tiles[0].partLink.id,
  ];
  const local = profile([card,set,parts]);
  const backup = archive([target]);
  const plan = restorePlan(backup,local,false);
  const copy = plan.rows[0];
  assert.equal(plan.conflicts.length,3);
  const links = ids(copy.doc);
  assert.ok(links.every((id,i)=>id!==ids(target)[i]));
  assert.equal(new Set(links).size,3);
  assert.deepEqual(ids(JSON.parse(copy.history[0].data)),links);
  assert.equal(copy.history[0].locked,true);
  assert.deepEqual(plan.next.library,local.library);
  const intact = restorePlan(archive([target],local),local,false);
  assert.equal(intact.conflicts.length,0);
  assert.equal(intact.next.library.length,3);
  assert.deepEqual(ids(intact.rows[0].doc),ids(target));
});

test("A restore plan owns its inventory and workspace until publication", () => {
  const src = archive([create()],personal([{id:"coin",name:"金币",count:4}],[],null,[],null));
  const p = restorePlan(src,profile(),true);
  p.next.stock[0].count = 8;
  p.next.space.active.length = 0;
  assert.equal(src.personal.stock[0].count,4);
  assert.ok(src.personal.space.active.length);
});

for (const failure of ["history","library"]) {
  test("A lost "+failure+" write reply preserves the receipt and recovers the exact same IDs once", async () => {
    const [root] = harborFamily();
    const card = collectCard(root,root.items[1]);
    const local = profile([card]), backup = archive([root],local);
    const stamp = await archiveStamp(backup);
    const raw = Object.fromEntries(Object.entries(local).map(([k,v])=>[k,JSON.stringify(v)]));
    const memory = new Map(), hist = new Map(), published = [];
    let fault = failure;
    const io = {
      storage:{getItem:k=>memory.get(k)??null,setItem:(k,v)=>memory.set(k,v),removeItem:k=>memory.delete(k)},
      read:async k=>raw[k],
      replace:async (k,v,expected)=>{
        assert.equal(raw[k],expected);
        raw[k]=v;
        if(fault===k) { fault=""; throw Error("lost reply") }
      },
      history:async id=>hist.get(id)??[],
      putHistory:async (id,v,expected)=>{
        assert.deepEqual(hist.get(id)??[],expected);
        if(v.length)hist.set(id,v);else hist.delete(id);
        if(fault==="history") { fault=""; throw Error("lost reply") }
      },
      inspect:async()=>({ids:new Set(published.map(d=>d.id)),pending:false}),
      publish:async docs=>published.push(...docs),
    };
    const prepare = () => restoreSession(backup,false,
      Object.fromEntries(Object.entries(raw).map(([k,v])=>[k,JSON.parse(v)])),{...raw},io,stamp);
    await assert.rejects((await prepare()).commit(),/lost reply/);
    assert.equal(previousRestore(io.storage,stamp),"interrupted");
    const priorId = failure==="history" ? [...hist.keys()][0] : JSON.parse(raw.library)[1].card.source.doc;
    assert.equal(published.length,0);
    const retry = await prepare();
    assert.ok(retry.resume);
    await retry.commit();
    assert.equal(previousRestore(io.storage,stamp),"done");
    assert.equal(published.length,1);
    assert.equal(published[0].id,priorId);
    assert.equal(hist.size,1);
    assert.equal(JSON.parse(hist.get(priorId)[0].data).family.group,published[0].family.group);
    assert.equal(JSON.parse(raw.library).length,2);
    assert.equal(JSON.parse(raw.library)[1].card.source.doc,priorId);
  });
}
