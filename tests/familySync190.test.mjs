import test from "node:test";
import assert from "node:assert/strict";
import { create, piece, validateDraft } from "../src/model.ts";
import { blank, tile } from "../src/atlas.ts";
import { reference } from "../src/workspace.ts";
import { sequence } from "../src/engine.ts";
import { initial, supply } from "../src/setup.ts";
import { snapshot, complete } from "../src/production.ts";
import { branch, harborFamily, locked, newFamily } from "../src/family.ts";
import { materialize } from "../src/familyPreview.ts";
import { applySync, batchSync, previewSync } from "../src/familySync.ts";

function edit(state, choices = {}) {
  const p = previewSync(...state, choices);
  assert.ok(p.ready, JSON.stringify([p.pending, p.taken, p.check.errors]));
  return applySync(...state, choices, p);
}
function family(game = create(1)) {
  const base = newFamily(game, "远航");
  return [base, branch(base, "北海", "series"), branch(base, "新补给", "expansion")];
}
const key = (...path) => JSON.stringify(path);
const price = key("price");

test("Three-way sync keeps target-only fields, hides equal changes and resolves price explicitly", () => {
  const [base, storm, harbor] = harborFamily();
  const state = [base, storm, harbor];
  storm.items[1].text = "当前草稿自己编写的规则";
  storm.items[1].x = harbor.items[1].x = 212;
  harbor.items[1].n = 6;
  const saved = JSON.stringify(state);
  const p = previewSync(...state);
  assert.equal(p.pending, 1);
  assert.equal(p.taken, 2);
  assert.equal(p.ready, false);
  assert.equal(p.draft.price, 3);
  assert.equal(p.rows.length, 3);
  assert.deepEqual(p.rows.find(r => r.key === price), {
    key: price, group:"经济与变量", label:"共享价格", before:"2", current:"3", incoming:"1",
    choice:undefined, conflict:true, remove:false,
  });
  assert.throws(() => applySync(...state, {}, p), /逐项/);
  const keep = edit(state, {[price]:"keep"});
  assert.equal(keep.price, 3);
  assert.equal(keep.items[1].text, storm.items[1].text);
  assert.equal(keep.items[1].n, 6);
  assert.equal(keep.items[1].x, 212);
  assert.ok(keep.items.some(i => i.title === "防波堤"));
  assert.ok(keep.items.some(i => i.title === "摆渡人"));
  const take = edit(state, {[price]:"take"});
  assert.equal(take.price, 1);
  assert.equal(take.id, storm.id);
  assert.deepEqual(take.family, storm.family);
  assert.deepEqual(previewSync(base, take, harbor).rows, []);
  take.family.requires.push("other");
  take.items[0].title = "不会改变来源";
  assert.equal(JSON.stringify(state), saved);
});

test("Scope by domain or by field, with no bulk adoption of conflicts, removals or list replacements", () => {
  const state = family(), [,target, source] = state;
  target.price = 4;
  source.price = 9;
  source.rules = "先行动";
  source.coins = 5;
  source.items = [];
  source.chapters = [{name:"入门", body:"第一回合",players:0}];
  const p = previewSync(...state);
  const deletion = p.rows.find(r => r.remove);
  assert.equal(deletion.choice, "keep");
  const all = batchSync(p.rows, {}, undefined, "take");
  assert.ok(!(price in all) && !(deletion.key in all));
  const keep = batchSync(p.rows, {}, undefined, "keep");
  const s = batchSync(p.rows, keep, "规则", "take");
  assert.equal(keep[key("rules")], "keep");
  assert.ok(!previewSync(...state,keep).ready);
  const next = edit(state,s);
  assert.deepEqual(next.items,target.items);
  assert.equal(next.coins,target.coins);
  assert.equal(next.price,target.price);
  assert.equal(next.rules,source.rules);
  assert.deepEqual(next.chapters,source.chapters);
  assert.equal(edit(state,{...s,[deletion.key]:"take"}).items.length,0);

  const d = create(1,true);
  const [b,t,a] = family(d);
  a.items = [a.items[2],a.items[1]];
  a.links = [];
  const list = previewSync(b,t,a).rows.find(r => r.key === key("items"));
  assert.ok(list.remove);
  assert.equal(list.choice,"keep");
});

test("Deletion versus local edit remains explicit and dangling links block a partial update", () => {
  const state = family(create(1,true)), [,t,s] = state;
  t.items[0].title = "我的海岸";
  const removed = s.items.shift();
  s.links = s.links.slice(1);
  const p = previewSync(...state);
  const object = p.rows.find(r => r.key === key("items",removed.id));
  assert.ok(object.remove && object.conflict && !object.choice);
  assert.equal(object.current.includes("我的海岸"),true);
  const only = {[object.key]:"take"};
  const broken = previewSync(...state,only);
  assert.ok(!broken.ready && broken.check.errors.some(v=>v.includes("画板连线")));
  assert.throws(() => applySync(...state,only,broken), /画板连线/);
  const both = Object.fromEntries(p.rows.map(r=>[r.key,"take"]));
  assert.deepEqual(edit(state,both).items,s.items);
});

test("Updating a card and part preserves local history, production, links, inventory and playback", () => {
  const d = create(1,true);
  d.atlas = blank();
  d.atlas.tiles.push(tile("square"));
  d.sequence = sequence();
  d.setup = initial(6);
  const state = family(d), [,t,s] = state;
  t.project = {id:"old",name:"我的本地项目"};
  t.playDraft = "测试中";
  t.bindings = [{source:"a",name:"价格",last:2}];
  t.plays = [{date:1,text:"试玩原话",price:2}];
  t.items[1].reference = reference(d,d.items[1].id);
  t.items[1].assetLink = {id:"a",version:1,base:{price:2,title:"牌",text:"文字",n:1,pile:"",category:""}};
  t.atlas.tiles[0].partLink = {id:"tile",item:"a",version:1,base:{}};
  t.sequence.run = {choices:[],seed:1,key:"旧回放"};
  t.sequence.branches = [{...t.sequence.run,name:"测试分支"}];
  Object.assign(t.setup.supplies[0],{own:8,borrow:1,other:2,stockId:"个人金库"});
  t.runs = [snapshot(t,"made",false)];
  complete(t,t.runs[0]);
  t.tokenMade = {gold:{n:8,key:"先前印量"}};
  t.tileMade = {board:{n:1,key:"已完成"}};
  s.items[1].title = "领航员";
  s.atlas.tiles[0].text = "可躲避风暴";
  s.sequence.rounds = 9;
  s.setup.supplies[0].print = true;
  Object.assign(s.setup.supplies[0],{own:500,stockId:"来源的库存"});
  s.plays = [{date:2,text:"来源的记录",price:2}];
  s.items[0].reference = reference(d,"");
  const n = edit(state);
  for(const k of ["plays","playDraft","made","tileMade","tokenMade","runs","project","bindings","family","id","title"])
    assert.deepEqual(n[k],t[k]);
  assert.deepEqual(n.items[1].assetLink,t.items[1].assetLink);
  assert.deepEqual(n.items[1].reference,t.items[1].reference);
  assert.deepEqual(n.atlas.tiles[0].partLink,t.atlas.tiles[0].partLink);
  assert.equal(n.items[0].reference,undefined);
  assert.deepEqual(n.sequence.run,t.sequence.run);
  assert.deepEqual(n.sequence.branches,t.sequence.branches);
  assert.deepEqual(n.setup.supplies[0],{...t.setup.supplies[0],print:true});
  assert.equal(n.sequence.rounds,9);
  assert.equal(n.items[1].title,"领航员");
  assert.equal(n.atlas.tiles[0].text,"可躲避风暴");
  assert.ok(!JSON.stringify(n).includes("来源的"));
  validateDraft(n,true);
});

test("Local stock and replay cannot be silently lost even if the incoming design removes them", () => {
  const d = create(1);
  d.sequence = sequence();
  d.setup = initial(6);
  d.setup.supplies.push(supply("木材"));
  const state = family(d), [,t,s] = state;
  t.setup.supplies[1].own = 8;
  t.sequence.run = {choices:[],seed:31,key:"旧回放"};
  s.setup.supplies.pop();
  delete s.sequence;
  const p = previewSync(...state);
  assert.equal(p.taken,0);
  assert.equal(p.rows.length,2);
  const choices = Object.fromEntries(p.rows.map(r=>[r.key,"take"]));
  const v = previewSync(...state,choices);
  assert.ok(!v.ready && v.check.errors.some(t=>t.includes("库存")) && v.check.errors.some(t=>t.includes("回放")));
  assert.throws(() => applySync(...state,choices,v));
});

test("A partially accepted formula requires its variable and validated counts", () => {
  const state = family(), [base,t,s] = state;
  s.variables = [{name:"潮位",value:3}];
  s.items[0].countLink = {formula:"潮位*2"};
  const p = previewSync(...state);
  const without = batchSync(p.rows, {}, "经济与变量", "keep");
  const unsafe = previewSync(...state,without);
  assert.ok(!unsafe.ready && unsafe.check.errors.some(x=>x.includes("张数公式")));
  assert.equal(edit(state).items[0].n,6);
  assert.ok(!t.variables && !base.variables);
});

test("Both revisions of the base and saved mixes can serve as sources without touching their originals", async () => {
  const all = harborFamily(), [base, storm, , promo, next] = all;
  const mix = await materialize(base,all,{selected:[storm.family.key],current:false,choices:{}},"联合稿");
  const original = JSON.stringify(mix);
  const result = edit([base, promo, mix]);
  assert.equal(result.price,3);
  assert.equal(result.items.length,5);
  assert.equal(JSON.stringify(mix),original);
  assert.throws(() => previewSync(base,mix,promo));
  const advanced = edit([base,base,next]);
  assert.equal(advanced.rules,next.rules);
  assert.deepEqual(locked(advanced),locked(base));
  assert.equal(edit([advanced,promo,advanced]).rules,next.rules);
});

test("Every approval is scoped to one family, edition, source, target, choice and complete untruncated design", () => {
  const state = family(), [base,t,s] = state;
  const other = branch(base,"北海","series");
  s.rules = "航海".repeat(150)+"甲";
  const p = previewSync(...state);
  assert.throws(() => previewSync(base,t,t));
  assert.throws(() => previewSync(base,t,harborFamily()[1]));
  assert.throws(() => previewSync(base,t,{...s,family:{...s.family,edition:"新"}}));
  assert.throws(() => previewSync(base,t,{...s,family:{...s.family,key:"base"}}));
  assert.throws(() => applySync(base,other,s,{},p), /变化/);
  assert.throws(() => applySync(...state,{[key("rules")]:"keep"},p), /变化/);
  s.rules = "航海".repeat(150)+"乙";
  assert.throws(() => applySync(...state,{},p), /变化/);
  s.rules = "航海".repeat(150)+"甲";
  t.items.push(piece("新加的牌","card"));
  assert.throws(() => applySync(...state,{},p), /变化/);
  t.items.pop();
  p.draft.title = "忽略被篡改的预演稿";
  assert.equal(applySync(...state,{},p).title,t.title);
});

test("Removing a tile and clearing a board cell requires both choices and keeps the local board intact", () => {
  const d = create(1);
  d.atlas = blank();
  const land = tile("square");
  d.atlas.tiles.push(land);
  d.atlas.square[0] = land.id;
  const state = family(d), [,t,s] = state;
  s.atlas.tiles = [];
  s.atlas.square[0] = "";
  const p = previewSync(...state);
  assert.equal(p.rows.length,2);
  assert.ok(p.rows.every(r=>r.remove && r.choice==="keep"));
  assert.deepEqual(batchSync(p.rows, {}, "版图与配件", "take"),{});
  const isolated = {[key("atlas","tiles",land.id)]:"take"};
  assert.equal(previewSync(...state,isolated).ready,false);
  const n = edit(state,{...isolated,[key("atlas","square","0")]:"take"});
  assert.deepEqual(n.atlas,s.atlas);
  assert.deepEqual(t.atlas,locked(state[0]).atlas);
});

test("A source that restores a locked value never rolls another member back automatically", () => {
  const [base, t, s] = family();
  s.items[0].title = "首版修改";
  const advanced = edit([base,t,s]);
  s.items[0].title = locked(base).items[0].title;
  s.coins = 8;
  const result = edit([base,advanced,s]);
  assert.equal(result.items[0].title,"首版修改");
  assert.equal(result.coins,8);
  assert.equal(t.items[0].title,s.items[0].title);
});
