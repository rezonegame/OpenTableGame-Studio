import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { evolve, editionPreview, lineage } from "../src/familyEdition.ts";
import { branch, design, familyBundle, harborFamily, locked, readBundle, withDependencies } from "../src/family.ts";
import { materialize, preview, reopen } from "../src/familyPreview.ts";
import { validateDraft } from "../src/model.ts";

const key=g=>g.family.key;
const pick=(game,path,id)=>({[key(game)]:{[path]:id}});
const select=(...games)=>games.map(key);

test("Edition branches preserve old designs, independent edits, IDs and per-member conflict decisions",async()=>{
  const all=harborFamily(),[base,a,b,promo,sequel]=all;
  base.price=4;
  base.items[0].text="按当前价格结算";
  base.plays.push({date:1,price:1,text:"旧纸样的个人反馈"});
  a.items[0].n=2;
  a.family.updates=[{source:"海港",date:0,count:1,kept:0}];
  const mix=await materialize(base,all,{selected:[key(a)],current:false,choices:{}},"首印");
  all.push(mix);
  const original=JSON.stringify(all);
  const selected=select(a,b,promo,sequel);
  const first=editionPreview(base,all,selected);
  assert.equal(first.rows.length,4);
  assert.equal(first.pending,2);
  assert.equal(first.count,2);
  assert.equal(first.changes.length,2);
  await assert.rejects(evolve(base,all,selected,{},"2.0"),/冲突/);
  const path=first.rows[0].conflicts[0].key;
  const choices={...pick(a,path,key(a)),...pick(b,path,"current")};
  const plan=editionPreview(base,all,selected,choices);
  assert.equal(plan.count,0);
  assert.deepEqual(plan.rows.map(r=>r.draft.price),[3,4,4,4]);
  const next=await evolve(base,all,selected,choices," 2.0 ","  海港改价  ");
  assert.equal(next.length,5);
  assert.notEqual(next[0].family.group,base.family.group);
  assert.equal(lineage(next[0]),lineage(base));
  assert.deepEqual(next.map(key),["base",...selected]);
  assert.deepEqual(next.map(g=>g.price),[4,3,4,4,4]);
  for(const g of next){
    assert.equal(g.family.group,next[0].family.group);
    assert.equal(g.family.edition,"2.0");
    assert(!all.some(v=>v.id===g.id));
    assert.equal(g.items[0].text,"按当前价格结算");
    assert.deepEqual(g.plays,[]);
    assert.deepEqual(g.made,{});
    validateDraft(g,true);
  }
  assert.deepEqual(next[1].family.updates,a.family.updates);
  assert.deepEqual(next[3].family.requires,[key(a)]);
  assert.deepEqual(next[4].family.excludes,[key(a)]);
  assert.equal(next[1].items[0].n,2);
  assert.deepEqual(locked(next[0]),design(next[0]));
  const entry=next[0].family.history[0];
  assert.equal(entry.from,"1.0");
  assert.equal(entry.to,"2.0");
  assert.equal(entry.note,"海港改价");
  assert.equal(entry.changes,2);
  assert.match(entry.stamp,/^[a-f0-9]{64}$/);
  assert.deepEqual(entry.members.map(r=>[r.conflicts,r.overrides]),[[1,1],[1,0],[0,0],[0,0]]);
  assert(!(familyBundle(next[0],next)).includes("旧纸样的个人反馈"));
  const restored=readBundle(familyBundle(next[0],next));
  assert.equal(lineage(restored[0]),lineage(base));
  assert.deepEqual(restored[0].family.history,next[0].family.history);
  next[1].items[0].title="独立编辑";
  next[3].family.requires.length=0;
  next[1].family.updates[0].source="独立编辑";
  assert.equal(JSON.stringify(all),original);
  assert.equal((await reopen(base,all,mix)).live,true);
  assert.equal(mix.price,3);
  assert.equal(locked(base).price,2);
});

test("Migration checks only each prerequisite closure. Mutually exclusive members may both be maintained",async()=>{
  const all=harborFamily(),[base,a,,promo,sequel]=all;
  const selected=select(promo,sequel);
  assert.match(editionPreview(base,all,selected).issues.join(" "),/风暴季/);
  await assert.rejects(evolve(base,all,selected,{},"次版"));
  const full=withDependencies(all,selected);
  const next=await evolve(base,all,full,{},"次版");
  assert.deepEqual(next.map(key),["base",key(a),key(promo),key(sequel)]);
  assert.match(preview(next[0],next,{selected:full,current:false,choices:{}}).issues.join(" "),/不能同时/);
  promo.family.requires.push(key(sequel));
  assert.match(editionPreview(base,all,full).issues.join(" "),/不能同时/);
  promo.family.requires.pop();
  a.family.requires.push(key(promo));
  assert.match(editionPreview(base,all,full).issues.join(" "),/循环/);
  a.family.requires=[];
  assert.match(editionPreview(base,[base,promo],select(promo)).issues.join(" "),/缺少依赖/);
  assert(editionPreview(base,all,["absent"]).count>0);
  assert(editionPreview(base,all,[key(a),key(a)]).count>0);
  assert(editionPreview(base,[...all,structuredClone(a)],[key(a)]).count>0);
  a.family.edition="失效版";
  assert(editionPreview(base,all,[key(a)]).count>0);
});

test("Member-specific choices may retain previous lock values but cannot silently accept vanished sources",async()=>{
  const all=harborFamily(),[base,a,b]=all;
  base.price=6;
  const path=editionPreview(base,all,select(a)).rows[0].conflicts[0].key;
  const choices=pick(a,path,"base");
  const next=await evolve(base,all,select(a),choices,"2.0");
  assert.equal(next[1].price,2);
  assert.equal(locked(next[0]).price,6);
  assert.match(editionPreview(base,all,select(a),pick(a,path,key(b))).issues.join(' '),/改动已变化/);
  await assert.rejects(evolve(base,all,select(a),pick(a,"unknown",key(a)),"2.0"));
  const changed=evolve(base,all,select(a),choices,"2.0");
  a.items[0].n=4;
  await assert.rejects(changed,/重新预演/);
  const changedChoice=evolve(base,all,select(a),choices,"2.0");
  choices[key(a)][path]=key(a);
  await assert.rejects(changedChoice,/重新预演/);
});

test("A revised base may be valid alone but remove a card referenced by an expansion",async()=>{
  const all=harborFamily(),[base,a,b]=all;
  const card=base.items.find(item=>item.kind==="card");
  a.rules="使用 [["+card.id+"]]";
  base.links=base.links.filter(edge=>!edge.includes(card.id));
  base.items=base.items.filter(v=>v.id!==card.id);
  const p=editionPreview(base,all,select(a,b));
  assert.equal(p.check.errors.length,0);
  assert.equal(p.pending,0);
  assert.equal(p.rows[0].check.errors.length,2);
  assert.equal(p.rows[1].check.errors.length,0);
  assert.match(p.rows[0].check.errors.join(" "),/未解析引用/);
  await assert.rejects(evolve(base,all,select(a,b),{},"次版"));
  assert.equal((await evolve(base,all,select(b),{},"次版")).length,2);
  const keep=pick(a,JSON.stringify(["items",card.id]),"base");
  assert.equal(editionPreview(base,all,select(a),keep).count,0);
  base.rules="使用 [[未知对象]]";
  assert(editionPreview(base,all,[]).check.errors.length);
  await assert.rejects(evolve(base,all,[],{},"次版"));
});

test("Legacy 1.8 package keeps lineage through reimports, mutable titles, revisions and branches",async()=>{
  const raw=readFileSync(new URL("../docs/examples/harbor.family.json",import.meta.url),"utf8");
  const all=readBundle(raw),[base,a]=all;
  assert.equal(lineage(base),JSON.parse(raw).games[0].family.group);
  const again=readBundle(raw);
  assert.notEqual(base.family.group,again[0].family.group);
  assert.equal(lineage(base),lineage(again[0]));
  assert.notEqual(lineage(base),lineage(harborFamily()[0]));
  base.title="新书名";
  const v2=await evolve(base,all,select(a),{},"纸样 B");
  const v3=await evolve(v2[0],v2,[],{},"纸样 C");
  const fork=await evolve(base,all,[],{},"分支");
  assert.equal(lineage(v3[0]),lineage(fork[0]));
  assert.deepEqual(v3[0].family.history.map(r=>r.from),["1.0","纸样 B"]);
  assert.deepEqual(fork[0].family.history.map(r=>r.from),["1.0"]);
  assert.notEqual(v3[0].family.history[0].stamp,fork[0].family.history[0].stamp);
  assert.equal(v3.length,1);
  a.title="   ";
  assert.match(editionPreview(base,all,select(a)).issues.join(" "),/未命名/);
  a.title="长".repeat(220);
  const long=await evolve(base,all,select(a),{},"次版");
  assert.equal(long[1].title.length,180);
  assert.equal(long[0].family.history[0].members[0].title,long[1].title);
  assert.equal(v2[0].family.history.length,1);
  assert.equal(base.family.history,undefined);
  for(const s of [" ","纸样 B"," 1.0 ","x".repeat(49)])
    await assert.rejects(evolve(v2[0],v2,[],{},s),/版本名称/);
  await assert.rejects(evolve(base,all,[],{},"2.0","x".repeat(501)),/说明/);
});

test("Corrupt version chains or update summaries cannot enter a restored family",async()=>{
  const all=harborFamily(),[base,a]=all;
  a.family.updates=[{source:"部件",date:1,count:3,kept:0}];
  const next=await evolve(base,all,select(a),{},"次版");
  const raw=familyBundle(next[0],next);
  for(const mutate of [
    (b,m)=>{b.lineage="constructor"},
    (b,m)=>{delete b.lineage},
    (b,m)=>{m.history=[]},
    (b,m)=>{b.history[0].from=b.edition},
    (b,m)=>{b.history[0].to="错误"},
    (b,m)=>{b.history[0].stamp="错误"},
    (b,m)=>{b.history[0].members.push(b.history[0].members[0])},
    (b,m)=>{b.history[0].members[0].conflicts=-1},
    (b,m)=>{b.history[0].members[0].key="base"},
    (b,m)=>{m.updates[0].kept=0.1},
    (b,m)=>{m.updates[0].date=-1},
    (b,m)=>{m.updates[0].count=Number.MAX_SAFE_INTEGER+1},
    (b,m)=>{m.updates[0].source="   "},
    (b,m)=>{m.updates[0].source="字".repeat(181)},
    (b,m)=>{m.updates=Array(21).fill(m.updates[0])},
  ]){
    const data=JSON.parse(raw);
    mutate(data.games[0].family,data.games[1].family);
    assert.throws(()=>readBundle(JSON.stringify(data)),String(mutate));
  }
});

test("Edition migration is not limited to a single 64-member game session",async()=>{
  const [base]=harborFamily();
  const entries=Array.from({length:65},(_,i)=>branch(base,"特典 "+i,"promo"));
  const next=await evolve(base,[base,...entries],entries.map(key),{},"2");
  assert.equal(next.length,66);
  assert.equal(next[0].family.history[0].members.length,65);
});
