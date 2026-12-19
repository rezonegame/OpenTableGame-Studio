import {test} from "node:test";
import assert from "node:assert/strict";
import {create,imported,manifest} from "../src/model.ts";
import {refreshCounts,editCount} from "../src/variables.ts";
import {proposal,propose} from "../src/transfer.ts";
import {reconcile} from "../src/reconcile.ts";
import {preview,commit} from "../src/batch.ts";

test("A converted note keeps a live quantity in the manifest and portable JSON",()=>{
  const d=create();
  d.variables=[{name:"货源",value:3}];
  const source={object:d.items[0],label:"构思",to:"新增卡牌",text:"获取货物"};
  const v=proposal(d,source);
  v.formula="货源*2+1";
  const next=propose(d,source,v);
  assert.equal(d.items.length,1);
  Object.assign(d,next.patch);
  const p=d.items[1];
  assert.equal(p.n,7);
  d.variables[0].value=4;
  refreshCounts(d);
  assert.equal(manifest(d)[0].total,9);
  editCount(p,5);
  const copy=imported(JSON.stringify(d));
  assert.equal(copy.items[1].n,5);
  delete copy.items[1].countLink.override;
  refreshCounts(copy);
  assert.equal(copy.items[1].n,9);
  for(const formula of ["货源-4","货源*99","缺失","1+2"]){
    assert.throws(()=>propose(d,source,{...v,formula}));
  }
  p.countLink.formula="已删除";
  assert.throws(()=>imported(JSON.stringify(d)));
});
test("Profile exceptions, CSV overrides and out-of-range values keep valid quantities",()=>{
  const d=create(6,true),p=d.items[1];
  p.countLink={formula:"人数*2"};
  const profile=d.setup.profiles[0];
  profile.players=3;
  profile.cards[p.id]=4;
  refreshCounts(d);
  assert.equal(p.n,6);
  assert.equal(manifest(d)[0].total,4);
  p.countLink.formula="价格*60";
  refreshCounts(d);
  assert.equal(p.n,6);
  commit(d,preview(d,"名称,数量,ID\n散货,7,"+p.id));
  assert.equal(p.countLink.override,true);
  assert.equal(p.n,7);
});
test("Reconcile independent card fields and preserve same-field local edits",()=>{
  const base=create(1),mine=structuredClone(base),other=structuredClone(base);
  mine.title="本地";other.title="外部";
  mine.items[0].text="送货";other.items[0].n=7;
  const result=reconcile(base,mine,other);
  assert.equal(result.changes.filter(c=>c.conflict).length,1);
  assert.equal(result.draft.title,"本地");
  assert.equal(result.draft.items[0].text,"送货");
  assert.equal(result.draft.items[0].n,7);
  assert.equal(mine.items[0].n,1);
  assert.equal(other.title,"外部");
  assert.throws(()=>reconcile(base,mine,create()));
});
test("Conflicting deletion never reintroduces an object silently",()=>{
  const base=create(1),mine=structuredClone(base),other=structuredClone(base);
  mine.items=[];
  other.items[0].n=9;
  const plan=reconcile(base,mine,other);
  assert.equal(plan.changes[0].conflict,true);
  assert.deepEqual(plan.draft.items,[]);
});