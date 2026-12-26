import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { create, imported, validateDraft } from "../src/model.ts";
import { reference } from "../src/workspace.ts";
import {
  newFamily, branch, locked, harborFamily, design, restoreGame, layer, members,
  dependencyIssues, withDependencies, familyBundle, readBundle,
} from "../src/family.ts";
import { parseArchive, personal, restorePlan } from "../src/archive.ts";
import { materialize, preview, reopen } from "../src/familyPreview.ts";
import { bundle, collect, copyGroup, unpack } from "../src/project.ts";

const key=d=>d.family.key;
const id=d=>d.id;
const identity=d=>d.family.group;
const privateText="测试记录不随家族包转移";
const blank=()=>personal([],[],null,[],null);
function withRecipe() {
  const all=harborFamily();
  const [base,a,b]=all;
  const recipe={selected:[key(a),key(b)],current:false,stamp:"0".repeat(64),choices:[['["price"]',key(b)]]};
  const tag={...a.family,kind:"mix",key:"recipe1",recipe};
  return [...all,restoreGame(b,tag,"两个扩展的组合")];
}
function assertFamily(original,copy){
  assert.equal(copy.length,original.length);
  assert.equal(new Set(copy.map(identity)).size,1);
  assert.notEqual(identity(copy[0]),identity(original[0]));
  assert.equal(new Set([...copy,...original].map(id)).size,copy.length*2);
  assert.deepEqual(copy.map(key),original.map(key));
  assert.deepEqual(copy.map(d=>d.family.requires),original.map(d=>d.family.requires));
  assert.deepEqual(copy.map(d=>d.family.excludes),original.map(d=>d.family.excludes));
  assert.deepEqual(copy.map(d=>d.family.recipe),original.map(d=>d.family.recipe));
  assert.deepEqual(locked(copy[0]),locked(original[0]));
  assert.deepEqual(copy.map(d=>d.items.map(id)),original.map(d=>d.items.map(id)));
  for(const d of copy)validateDraft(d,true);
}

test("A game asset snapshots design and player preferences without private play data, stock or print history",()=>{
  const raw=readFileSync(new URL("../docs/examples/frost-balance.json",import.meta.url),"utf8");
  const source=validateDraft(JSON.parse(raw),true);
  source.plays[0].text=privateText;
  source.playDraft=privateText;
  source.project={id:"p",name:privateText};
  source.made[source.items[0].id]={key:privateText,n:3};
  source.items[0].reference=reference(create(1),"");
  Object.assign(source.setup.supplies[0],{stockId:privateText,own:7,other:3,borrow:1});
  const prior=JSON.stringify(source);
  const base=newFamily(source,"  霜轨  ","  纸样 B  ");
  assert.equal(JSON.stringify(source),prior);
  assert.notEqual(identity(base),source.id);
  assert.equal(base.family.name,"霜轨");
  assert.equal(base.family.edition,"纸样 B");
  assert.equal(base.family.kind,"base");
  for(const d of [base,locked(base)]){
    assert.equal(d.items[0].reference,undefined);
    assert.deepEqual(d.plays,[]);
    assert.deepEqual(d.made,{});
    for(const k of ["sessions","forms","goals","decisions","runs","project","playDraft"])assert.equal(d[k],undefined);
    assert.deepEqual(d.arena,source.arena);
    assert.deepEqual(d.sequence.phases,source.sequence.phases);
    assert.equal(d.sequence.run,undefined);
    assert.equal(d.sequence.branches,undefined);
    const s=d.setup.supplies[0];
    assert.equal(s.stockId,undefined);
    assert.equal(s.own+s.other+s.borrow,0);
    assert(!JSON.stringify(d).includes(privateText));
  }
  assert.throws(()=>newFamily(source,"  "));
  assert.throws(()=>newFamily(source,"霜轨","  "));
});

test("Branching keeps locked designs separate from current changes and lets a sequel inherit a named expansion",()=>{
  const all=harborFamily(),[base,storm,standalone,promo,sequel]=all;
  assert.deepEqual(all.map(d=>d.family.kind),["base","expansion","standalone","promo","series"]);
  assert.deepEqual(all.filter(layer),[storm,standalone,promo,sequel]);
  const lock=locked(base);
  base.price=7;
  const child=branch(base,"新城市","series");
  assert.equal(child.price,lock.price);
  const derived=branch(base,"续作","series",[],[],storm);
  assert.equal(derived.price,storm.price);
  assert.equal(derived.family.origin,storm.title);
  derived.items.at(-1).title="不同的港口";
  derived.sequence.phases[0].name="备航";
  assert.notEqual(derived.items.at(-1).title,storm.items.at(-1).title);
  assert.notEqual(derived.sequence.phases[0].name,storm.sequence.phases[0].name);
  assert.deepEqual(locked(base),lock);
  assert.throws(()=>branch(base,"串族","series",[],[],harborFamily()[1]));
  assert.throws(()=>locked(storm));
  assert.throws(()=>branch(base,"","promo"));
  assert.deepEqual(members([...all,create(),...harborFamily()],identity(base)),all);
  assert.deepEqual(design(imported(JSON.stringify(standalone))),design(standalone));
});

test("Dependency closure is finite, catches missing layers, mismatched versions, exclusions and cycles",()=>{
  const [base,a,b,c,next]=harborFamily();
  const d=branch(base,"随特典赠送","promo",[key(c)]);
  const layers=[a,b,c,d,next];
  const closure=withDependencies(layers,[key(d)]);
  assert.deepEqual(new Set(closure),new Set([key(a),key(c),key(d)]));
  assert.deepEqual(dependencyIssues(base,layers,closure),[]);
  assert.match(dependencyIssues(base,layers,[key(c)]).join(" "),/风暴季/);
  assert.match(dependencyIssues(base,[b,c],[key(c)]).join(" "),/依赖/);
  assert(dependencyIssues(base,layers,["absent"]).length);
  const issues=dependencyIssues(base,layers,[key(next),key(a)]);
  assert.match(issues.join(" "),/不能同时/);
  assert.deepEqual(dependencyIssues(base,[...layers].reverse(),[key(a),key(next)]),issues);
  b.family.edition="旧版";
  assert(dependencyIssues(base,layers,[key(b)]).length);
  b.family.edition=base.family.edition;
  a.family.requires.push(key(d));
  assert.equal(withDependencies(layers,[key(d)]).length,3);
  assert.match(dependencyIssues(base,layers,closure).join(" "),/循环/);
});

test("Family pack imports isolate IDs, preserve locked version and decisions, and strip private fields from each member",()=>{
  const all=withRecipe();
  all[0].price=6;
  for(const d of all){
    d.plays.push({date:7,text:privateText,price:1});
    d.made[d.items[0].id]={key:privateText,n:3};
  }
  const before=JSON.stringify(all),pack=familyBundle(all[0],all);
  assert(!pack.includes(privateText));
  assert.equal(JSON.stringify(all),before);
  const restored=readBundle(pack);
  assertFamily(all,restored);
  assert.equal(restored[0].price,6);
  assert.notEqual(locked(restored[0]).price,6);
  assertFamily(restored,readBundle(pack));
  assert.deepEqual(restored.map(design),all.map(design));
  assert.throws(()=>familyBundle(all[0],[harborFamily()[1]]));
  assert.throws(()=>familyBundle(all[0],[all[1],all[1]]));
});

test("Reject malformed family files and invalid recipe choices before adding any works",()=>{
  const all=withRecipe(),pack=familyBundle(all[0],all);
  for(const mutate of [
    rows=>rows.shift(),
    rows=>rows.push(rows[1]),
    rows=>rows[1].family.key="__proto__",
    rows=>rows[1].family.name="other",
    rows=>rows[1].family.group="other",
    rows=>rows[1].family.edition="next",
    rows=>rows[1].family.kind="unexpected",
    rows=>rows[1].family.requires=[key(rows[1])],
    rows=>rows[1].family.requires=rows[1].family.excludes=[key(rows[2])],
    rows=>rows[1].family.lock=rows[0].family.lock,
    rows=>rows[0].family.lock="{",
    rows=>rows[0].family.lock=JSON.stringify(rows[1]),
    rows=>rows[0].family.key="invalid",
    rows=>rows.at(-1).family.recipe.stamp="?",
    rows=>rows.at(-1).family.recipe.selected=["a","a"],
    rows=>rows.at(-1).family.recipe.choices=[["same","base"],["same",key(rows[2])]],
    rows=>rows.at(-1).family.recipe.choices=[["path","constructor"]],
  ]){
    const data=JSON.parse(pack);
    mutate(data.games);
    assert.throws(()=>readBundle(JSON.stringify(data)),String(mutate));
  }
  assert.throws(()=>readBundle('{"format":"otgs.family/2","games":[]}'));
});

test("Project copies preserve family membership inside the copy and isolate separate imports",()=>{
  const source=withRecipe();
  const project={name:"试装副本",id:"sandbox"};
  const copy=copyGroup(source,project);
  assertFamily(source,copy);
  assert.deepEqual(copy.map(d=>d.project.source),source.map(id));
  const exported=bundle(project.name,copy);
  const loaded=unpack(exported);
  assertFamily(copy,loaded);
  assert.equal(new Set(loaded.map(d=>d.project.id)).size,1);
  assert.notEqual(loaded[0].project.id,project.id);
  assert.notEqual(identity(imported(JSON.stringify(source[2]))),identity(source[2]));
});

test("Archive restores re-key two families and locked historical versions consistently, retaining private draft data",()=>{
  const a=withRecipe(),b=harborFamily();
  const rows=[...a,...b].map(doc=>{
    doc.made[doc.items[0].id]={key:privateText,n:5};
    const old={...doc,title:"此前 · "+doc.title};
    return {doc,history:[{data:JSON.stringify(old),locked:true,at:19,label:"定稿"}]};
  });
  const raw=JSON.stringify({format:"otgs.archive/1",created:28,rows,personal:blank()});
  const source=parseArchive(raw);
  const before=JSON.stringify(source);
  const restored=restorePlan(source,blank(),true).rows;
  assert.equal(JSON.stringify(source),before);
  const docs=restored.map(row=>row.doc);
  assertFamily(a,docs.slice(0,a.length));
  assertFamily(b,docs.slice(a.length));
  assert.notEqual(identity(docs[0]),identity(docs.at(-1)));
  for(const {doc,history} of restored){
    const old=JSON.parse(history[0].data);
    assert.equal(doc.id,old.id);
    assert.equal(history[0].locked,true);
    assert.deepEqual(old.family,doc.family);
    assert.equal(old.made[doc.items[0].id].n,5);
  }
  const broken=JSON.parse(raw);
  const old=JSON.parse(broken.rows[0].history[0].data);
  old.family.lock="{}";
  broken.rows[0].history[0].data=JSON.stringify(old);
  assert.throws(()=>parseArchive(JSON.stringify(broken)));
});

test("Adding a promo later follows the missing dependencies and joins the existing family copy",()=>{
  const all=withRecipe();
  const [base,a,b,c]=all, mix=all.at(-1);
  const project={id:"p",name:"分次试装"};
  const [root]=copyGroup([base],project);
  const pending=collect(all,[c],true,[root]);
  assert.equal(pending.missing,0);
  assert.deepEqual(new Set(pending.docs.map(id)),new Set([a.id,c.id]));
  assert.deepEqual(collect(all,[c],false,[root]),{docs:[c],missing:1});
  const copies=copyGroup(pending.docs,project,[root]);
  for(const d of copies){
    assert.equal(d.project.familySource,identity(base));
    assert.equal(identity(d),identity(root));
    assert.notEqual(identity(d),identity(base));
  }
  const next=collect(all,[mix],true,[root,...copies]);
  assert.deepEqual(new Set(next.docs.map(id)),new Set([b.id,mix.id]));
  const members=[root,...copies,...copyGroup(next.docs,project,[root,...copies])];
  assert.equal(new Set(members.map(identity)).size,1);
  const archive={format:"otgs.archive/1",created:4,personal:blank(),
    rows:[...all,root].map(doc=>({doc,history:[]}))};
  const restored=restorePlan(parseArchive(JSON.stringify(archive)),blank(),false).rows.map(r=>r.doc);
  const projectRoot=restored.at(-1);
  assert.equal(projectRoot.project.familySource,identity(restored[0]));
  assert.notEqual(projectRoot.project.familySource,identity(base));
  const added=copyGroup([restored[1]],projectRoot.project,[projectRoot]);
  assert.equal(identity(added[0]),identity(projectRoot));
});

test("Saved source choices survive family, project and archive transport until the selected design changes",async()=>{
  const all=harborFamily(),[base,a,b]=all;
  const selection={selected:[key(a),key(b)],current:false,choices:{}};
  const priced=preview(base,all,selection).conflicts.find(row=>row.label==="共享价格");
  selection.choices[priced.key]=key(a);
  const mix=await materialize(base,all,selection,"风暴港");
  all.push(mix);
  const archive={format:"otgs.archive/1",created:1,personal:blank(),rows:all.map(doc=>({doc,history:[]}))};
  for(const copy of [
    readBundle(familyBundle(base,all)),
    unpack(bundle("合订本",all)),
    restorePlan(parseArchive(JSON.stringify(archive)),blank(),false).rows.map(r=>r.doc),
  ]){
    const saved=copy.at(-1);
    const result=await reopen(copy[0],copy,saved);
    assert.equal(result.live,true);
    assert.equal(result.missing,false);
    assert.deepEqual(result.selection.choices,selection.choices);
    assert.equal(preview(copy[0],copy,result.selection).draft.price,a.price);
    copy[1].price+=4;
    const stale=await reopen(copy[0],copy,saved);
    assert.equal(stale.live,false);
    assert.deepEqual(stale.selection.choices,{});
    assert.equal(saved.price,a.price);
    assert.equal(preview(copy[0],copy,stale.selection).pending,1);
  }
});
