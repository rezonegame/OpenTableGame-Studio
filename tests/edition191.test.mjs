import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { harborFamily, readBundle, familyBundle, locked } from "../src/family.ts";
import { preview, materialize, reopen, signature } from "../src/familyPreview.ts";
import { evolve } from "../src/familyEdition.ts";
import { inspectFamily, checkFamily } from "../src/familyCheck.ts";

const key=g=>g.family.key;
const selection=(...rows)=>({selected:rows.map(key),current:false,choices:{}});
function fixture(){
  const all=harborFamily(),[base,a,b]=all;
  const s=selection(a,b);
  const field=preview(base,all,s).conflicts[0].key;
  s.choices[field]=key(a);
  return {base,a,b,s,field,all};
}

test("An old edition's expansion cannot alter a same-key preview or masquerade as the live member",async()=>{
  const {base,a,all}=fixture();
  const s=selection(a);
  const saved=await materialize(base,all,s,"风暴纸样");
  const next=await evolve(base,all,s.selected,{},"二刷");
  const wrong=[base,next[1]];
  const failed=preview(base,wrong,s);
  assert.ok(failed.count);
  assert.equal(failed.draft.price,locked(base).price);
  assert.deepEqual(failed.changes,[]);
  const again=await reopen(base,wrong,saved);
  assert.equal(again.live,false);
  assert.equal(again.missing,true);
  await assert.rejects(materialize(base,wrong,s,"错误"));
  assert.ok(preview(base,all,selection(a,a)).count);
  assert.ok(preview(base,[base,a,next[1]],s).count);
  next[1].family.group=base.family.group;
  next[1].family.edition=base.family.edition;
  next[1].family.name="其他家族";
  assert.ok(preview(base,wrong,s).count);
  assert.deepEqual(preview(base,wrong,s).changes,[]);
  saved.family.edition="其他版本";
  await assert.rejects(reopen(base,all,saved),/基础版本/);
});

test("Renaming a member preserves new decisions, changing its actual price suspends them",async()=>{
  const {base,a,b,all,s}=fixture();
  const saved=await materialize(base,all,s,"纸样");
  assert.equal(saved.family.recipe.stamp,await signature(base,all,s));
  a.title="风暴季 · 二刷";
  const copy=readBundle(familyBundle(base,[...all,saved]));
  const restored=await reopen(copy[0],copy,copy.at(-1));
  assert.equal(restored.live,true);
  assert.deepEqual(restored.selection.choices,s.choices);
  assert.equal(preview(copy[0],copy,restored.selection).draft.price,3);
  b.price=7;
  const stale=await reopen(base,all,saved);
  assert.equal(stale.live,false);
  assert.deepEqual(stale.selection.choices,{});
  assert.equal(saved.price,3);
});

test("A changed or expired decision is stopped in the preview before the save button",async()=>{
  const {base,a,b,s,all,field}=fixture();
  const saved=await materialize(base,all,s,"纸样");
  saved.family.recipe.choices=[[field,key(b)]];
  assert.equal((await reopen(base,all,saved)).live,false);
  saved.family.recipe.choices=[[field,key(a)]];
  delete saved.family.recipe.basis;
  assert.equal((await reopen(base,all,saved)).live,true);
  saved.family.recipe.choices=[["expired",key(a)]];
  assert.equal((await reopen(base,all,saved)).live,false);
  s.choices.expired=key(a);
  assert.match(preview(base,all,s).issues.join(" "),/重新核对/);
  await assert.rejects(materialize(base,all,s,"纸样"),/重新核对/);
});

test("All five published 1.8 combinations still reopen with their old stamp",async()=>{
  const data=readFileSync(new URL("../docs/examples/harbor.family.json",import.meta.url),"utf8");
  const all=readBundle(data);
  const mixes=all.filter(g=>g.family.kind==="mix");
  assert.equal(mixes.length,5);
  for(const mix of mixes){
    const r=await reopen(all[0],all,mix);
    assert.equal(r.live,true,mix.title);
    assert.equal(preview(all[0],all,r.selection).draft.price,mix.price);
  }
});

test("A source changed during deferred replay, creation or migration never receives stale choices",async()=>{
  const {base,a,s,all}=fixture();
  const saved=await materialize(base,all,s,"纸样");
  const replay=reopen(base,all,saved);
  a.price=5;
  assert.equal((await replay).live,false);
  const creating=materialize(base,all,s,"纸样二");
  a.price=6;
  await assert.rejects(creating,/已变化/);
  const migrating=evolve(base,all,[key(a)],{},"二刷");
  a.family.group="elsewhere";
  await assert.rejects(migrating,/已变化/);
  assert.equal(saved.price,3);
  assert.equal(locked(base).price,2);
});

test("Standalone dispatch cannot hide pre-existing errors the family comparison intentionally downgrades",()=>{
  const [base]=harborFamily();
  const p=base.setup.profiles[0];
  p.fixed=true;p.bank=1;
  const before=JSON.stringify(base);
  const compare=checkFamily(base,base);
  assert.deepEqual(compare.errors,[]);
  assert.match(compare.warnings.join(" "),/金币不足/);
  const standalone=inspectFamily(base);
  assert.match(standalone.errors.join(" "),/金币不足/);
  assert.match(standalone.profiles[0].errors.join(" "),/金币不足/);
  assert.deepEqual(standalone.profiles[1].errors,[]);
  assert.equal(JSON.stringify(base),before);
  base.setup.selected=1;
  assert.deepEqual(inspectFamily(base).errors,[]);
  assert.match(inspectFamily(base).warnings.join(" "),/未参与本次制作/);
  base.setup.mode="multi";
  p.tables=0;
  assert.deepEqual(inspectFamily(base).errors,[]);
  p.tables=1;
  assert.match(inspectFamily(base).errors.join(" "),/金币不足/);
  base.setup.mode="box";
  p.tables=0;
  assert.match(inspectFamily(base).errors.join(" "),/金币不足/);
});
