import { test } from "node:test";
import assert from "node:assert/strict";
import { create, piece, manifestRow } from "../src/model.ts";
import { blank, tile, confirmPlan, plan } from "../src/atlas.ts";
import { scenario, sequence } from "../src/engine.ts";
import { targetOptions, currentTarget, sameTarget, snapshotNow, targetLocation,
  previewTargetChange, applyTargetChange, validTargetChange } from "../src/target160.ts";

const snap=(d,kind,id)=>currentTarget(d,{kind,id});
test("Decisions preserve card evidence and quoted bindings, without marking six replacement cards as produced",()=>{
  const d=create(5,true), p=d.items[1];
  p.n=6;
  d.made[p.id]={key:manifestRow(d,p).key,n:6};
  const before=snap(d,"card",p.id);
  assert.equal(before.resolved,"支付 2 枚金币，获得 1 份木材。");
  assert.deepEqual(targetLocation(d,before),{tool:1,id:p.id});
  const original=structuredClone(d);
  assert.throws(()=>previewTargetChange(d,before,"支付 1 枚金币。"),/公式/);
  const change=previewTargetChange(d,before,"支付 {价格} 枚金币，获得 2 份木材。");
  assert.ok(validTargetChange(change));
  assert.match(change.impact,/待印 6 张/);
  assert.deepEqual(d,original);
  const preview=JSON.stringify(change);
  applyTargetChange(d,JSON.parse(preview));
  assert.equal(manifestRow(d,p).n,6);
  assert.deepEqual(d.made,original.made);
  assert.equal(p.text,change.after.text);
  assert.equal(change.before.text,original.items[1].text);
  assert.throws(()=>applyTargetChange(d,change),/更改/);
  p.text="本轮另作修改";
  assert.equal(snapshotNow(d,change).before.text,p.text);
  assert.equal(JSON.stringify(change),preview);
  d.items=[];
  assert.equal(snapshotNow(d,change),undefined);
  assert.equal(targetLocation(d,before),undefined);
  applyTargetChange(d,{before,impact:""});
});

test("An intervening card edit, price change, tampered preview or live reference cannot be silently overwritten",()=>{
  const d=create(5,true), p=d.items[1];
  const before=snap(d,"card",p.id);
  const change=previewTargetChange(d,before,"弃掉 {价格} 枚金币。");
  d.price++;
  assert.throws(()=>applyTargetChange(d,change));
  d.price--;
  assert.throws(()=>applyTargetChange(d,{...change,impact:"改过"}));
  p.reference={live:true};
  assert.throws(()=>applyTargetChange(d,change),/引用/);
  assert.equal(p.text,before.text);
  for(const bad of [null,{}, {...change,after:{...change.after,id:"other"}}, {...change,before:{...before,kind:"__proto__"}}])
    assert.equal(validTargetChange(bad),false);
});

test("A rule edit preserves adjacent lines, chapters, original newlines and references",()=>{
  const d=create();
  d.rules="# 游戏\r\n\r\n先发 [[数量:card]] 张\r\n\r\n掷骰\r\n";
  d.chapters=[{name:"双人版",players:2,body:"留一枚\n发三张"}];
  const base=snap(d,"rule","-1:2"), alt=snap(d,"rule","0:1");
  assert.equal(targetOptions(d,"rule").length,5);
  assert.throws(()=>previewTargetChange(d,base,"发三张"),/公式/);
  assert.throws(()=>previewTargetChange(d,alt,"发三张\n再补牌"),/一行/);
  const main=previewTargetChange(d,base,"每人 [[数量:card]] 张");
  const chapter=previewTargetChange(d,alt,"发五张");
  applyTargetChange(d,main);
  applyTargetChange(d,chapter);
  assert.equal(d.rules,"# 游戏\r\n\r\n每人 [[数量:card]] 张\r\n\r\n掷骰\r\n");
  assert.equal(d.chapters[0].body,"留一枚\n发五张");
  d.chapters[0].name="多人版";
  assert.equal(targetLocation(d,alt),undefined);
});

test("Changing one free action delta retains its bindings, past trace, and unrelated choices",()=>{
  const d=create(5,true);
  d.sequence=sequence();
  const s=d.sequence;
  s.run={key:JSON.stringify(scenario(d,s)),seed:15,choices:[0]};
  const history=JSON.stringify(s.run),first=snap(d,"move","0:0");
  assert.equal(first.effects.length,1);
  assert.throws(()=>previewTargetChange(d,first,"1",s.resources[0].id),/独立/);
  const delta=first.effects[0];
  const change=previewTargetChange(d,first,"2",delta.id);
  assert.deepEqual(targetLocation(d,first),{tool:11,stage:0,action:0});
  assert.match(change.impact,/旧推演/);
  assert.equal(s.phases[0].moves[0].effects[1].delta,1);
  applyTargetChange(d,change);
  assert.equal(s.phases[0].moves[0].effects[1].delta,2);
  assert.equal(s.phases[0].moves[0].effects[0].price,true);
  assert.equal(JSON.stringify(s.run),history);
  assert.ok(sameTarget(snap(d,"move","0:0"),change.after));
  s.phases.reverse();
  assert.equal(targetLocation(d,first),undefined);
});

test("Shared price preview checks count formulas, local overrides and the confirmed print diff",()=>{
  const d=create(5,true);
  const p=d.items[1];
  p.countLink={formula:"价格*2"};
  p.n=4;
  d.items.push({...piece("临时","card"),price:1,text:"支付 {价格}"});
  const b=snap(d,"price","price");
  assert.throws(()=>previewTargetChange(d,b,"50"),/张数公式/);
  d.bindings=[{source:"other",name:"价格",last:2}];
  assert.throws(()=>previewTargetChange(d,b,"3"),/其他文档/);
  delete d.bindings;
  const c=previewTargetChange(d,b,"3");
  assert.match(c.impact,/卡牌 1 款，待印 6 张/);
  assert.equal(p.n,4);
  assert.equal(d.price,2);
  applyTargetChange(d,c);
  assert.equal(p.n,6);
  assert.equal(d.price,3);
  assert.equal(d.items.at(-1).price,1);
});

test("A tile edit updates board and loose parts together, preserving the old sheet until confirmed",()=>{
  const d=create();
  d.atlas=blank();
  const t=tile("square");
  t.n=3;
  d.atlas.tiles.push(t);
  d.atlas.square[0]=t.id;
  confirmPlan(d);
  const old=structuredClone(d.tileMade);
  const c=previewTargetChange(d,snap(d,"tile",t.id),"可移动两格");
  assert.match(c.impact,/散件待印 3 件.*版图待印 1 份/);
  applyTargetChange(d,c);
  assert.deepEqual(d.tileMade,old);
  assert.deepEqual(plan(d).rows.map(v=>v.pending),[3,1]);
  const note=d.items[0];
  const change=previewTargetChange(d,snap(d,"note",note.id),"重新核对印件");
  applyTargetChange(d,change);
  assert.equal(note.text,"重新核对印件");
});
