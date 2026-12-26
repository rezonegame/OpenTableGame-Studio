import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { create, imported, piece, validateDraft } from "../src/model.ts";
import { mergeDesign } from "../src/familyMerge.ts";
import { initialLayout } from "../src/layout.ts";
import { selectProfile } from "../src/setup.ts";
import { move, phase, sequence } from "../src/engine.ts";
import { blank, part, tile } from "../src/atlas.ts";

const clone = structuredClone;
const source = (d,id="a")=>({id,name:"扩展 "+id,draft:clone(d)});
const frost = ()=>imported(readFileSync(new URL("../docs/examples/frost-balance.json",import.meta.url),"utf8"));
const keepBase = changes=>Object.fromEntries(changes.map(c=>[c.key,"base"]));
const valid = d=>validateDraft(clone(d),true);

test("An expansion edits the design only, independent of UI context or personal records",()=>{
  const d=frost(), before=JSON.stringify(d), a=source(d);
  Object.assign(a.draft,{title:"新名字",tool:4,date:987,plays:[],sessions:[],made:{},decisions:[]});
  const noOp=mergeDesign(d,[a]);
  assert.deepEqual(noOp.changes,[]);
  assert.equal(JSON.stringify(noOp.draft),before);
  noOp.draft.items[0].title="预演内容";
  noOp.draft.setup.profiles[0].name="另一方案";
  assert.equal(JSON.stringify(d),before);
  assert.deepEqual(mergeDesign(d,[]).draft,d);
});

test("A+B and B+A agree, including co-authored and explicitly rejected fields",()=>{
  const d=create(1,true), a=source(d), b=source(d,"b"), c=source(d,"c");
  a.draft.price=3; b.draft.price=1; c.draft.price=3;
  a.draft.items[1].text=b.draft.items[1].text="按潮位结算。";
  b.draft.items[1].layout=initialLayout();
  c.draft.items[1].n=4;
  const inputs=[d,a,b,c],before=JSON.stringify(inputs);
  const m=mergeDesign(d,[a,b,c]);
  assert.deepEqual(m,mergeDesign(d,[c,a,b]));
  assert.equal(m.changes.length,4);
  assert.equal(m.conflicts.length,1);
  const conflict=m.conflicts[0];
  assert.equal(conflict.label,"共享价格");
  assert.equal(conflict.chosen,undefined);
  assert.equal(m.draft.price,2);
  assert.equal(m.draft.items[1].text,a.draft.items[1].text);
  assert.equal(m.draft.items[1].n,4);
  const copy=m.changes.find(t=>t.options.length===2);
  assert.equal(copy.chosen,"a");
  const ok=mergeDesign(d,[c,b,a],{[conflict.key]:"c",[copy.key]:"base"});
  assert.equal(ok.conflicts[0].chosen,"c");
  assert.equal(ok.draft.price,3);
  assert.equal(ok.draft.items[1].text,d.items[1].text);
  assert.equal(ok.draft.items[1].n,4);
  const unknown=mergeDesign(d,[b,a],{[conflict.key]:"c"});
  assert.equal(unknown.conflicts[0].chosen,undefined);
  assert.equal(JSON.stringify(mergeDesign(d,[b,a,c],keepBase(m.changes)).draft),JSON.stringify(d));
  ok.draft.items[1].layout.layers[0].color="#000000";
  assert.equal(JSON.stringify(inputs),before);
  assert.throws(()=>mergeDesign(d,[a,a]),/重复/);
  assert.throws(()=>mergeDesign(d,[source(d,"base")]),/base/);
});

test("Independent card, quantity, cost, pile, rule chapter and profile edits compose",()=>{
  const d=frost(), a=source(d), b=source(d,"b");
  d.chapters=[{name:"交付",players:0,body:"第一稿"}];
  a.draft.chapters=[{name:"交付",players:0,body:"新版"}];
  b.draft.chapters=[...d.chapters,{name:"附录",players:4,body:"建议"}];
  a.draft.setup.profiles[0].cards[d.items[1].id]=3;
  b.draft.setup.profiles[0].cards[d.items[2].id]=7;
  a.draft.items[1].pile="调度牌";
  b.draft.items[1].price=1;
  a.draft.items[2].layout=initialLayout();
  b.draft.items[2].n=9;
  const m=mergeDesign(d,[b,a]);
  assert.deepEqual(m.conflicts,[]);
  assert.deepEqual(m.draft.chapters,[a.draft.chapters[0],b.draft.chapters[1]]);
  assert.equal(m.draft.items[1].pile,"调度牌");
  assert.equal(m.draft.items[1].price,1);
  assert.equal(m.draft.items[2].n,9);
  assert.deepEqual(m.draft.items[2].layout,initialLayout());
  assert.equal(m.draft.setup.profiles[0].cards[d.items[2].id],7);
  assert.equal(m.draft.setup.profiles[0].cards[d.items[1].id],3);
  valid(m.draft);
});

test("Deletion versus edit requires a choice, same-ID additions never silently overwrite",()=>{
  const d=create(1),a=source(d),b=source(d,"b");
  a.draft.items=[];
  b.draft.items[0].text="更改效果";
  const m=mergeDesign(d,[b,a]);
  assert.equal(m.conflicts.length,1);
  const key=m.conflicts[0].key;
  assert.equal(mergeDesign(d,[a,b],{[key]:"a"}).draft.items.length,0);
  assert.equal(mergeDesign(d,[b,a],{[key]:"b"}).draft.items[0].text,"更改效果");
  a.draft.items=clone(d.items);
  b.draft.items=clone(d.items);
  const card=piece("升降机","card");
  a.draft.items.unshift(card);b.draft.items.unshift({...card,n:4});
  const n=mergeDesign(d,[a,b]);
  assert.equal(n.conflicts.length,1);
  assert.deepEqual(n.draft.items,d.items);
  assert.equal(mergeDesign(d,[b,a],{[n.conflicts[0].key]:"b"}).draft.items[0].n,4);
});

test("Stable insertions merge by identity; ambiguous orders and duplicate names remain atomic",()=>{
  const d=create(11);d.sequence=sequence();
  const a=source(d),b=source(d,"b");
  a.draft.sequence.phases[0].moves.splice(1,0,move("委托"));
  b.draft.sequence.phases[0].moves.push(move("帮工"));
  b.draft.sequence.resources[1].start=2;
  a.draft.sequence.resources[1].limit=10;
  const m=mergeDesign(d,[b,a]);
  assert.deepEqual(m.conflicts,[]);
  assert.deepEqual(m.draft.sequence.phases[0].moves.map(v=>v.name),["进货","委托","筹资","帮工"]);
  assert.equal(m.draft.sequence.resources[1].limit,10);
  assert.equal(m.draft.sequence.resources[1].start,2);
  valid(m.draft);
  a.draft.sequence.phases.reverse();
  assert.equal(mergeDesign(d,[a,b]).conflicts.length,1);
  a.draft.sequence.phases=[phase("同名"),phase("同名")];
  assert.equal(mergeDesign(d,[a,b]).conflicts.length,1);
});

test("Media keys, links and new board objects compose; source bytes never appear in summaries",()=>{
  const d=create(1),a=source(d),b=source(d,"b");
  const first="data:image/png;base64,SGVsbG8=",second="data:image/png;base64,V29ybGQ=";
  a.draft.media={sky:first}; b.draft.media={sea:second};
  a.draft.assets=["sky"];b.draft.assets=["sea"];
  a.draft.atlas=blank(); b.draft.atlas=blank();
  const ta=tile("square"),tb=tile("square");
  a.draft.atlas.tiles.push(ta,part("token"));b.draft.atlas.tiles.push(tb,part("panel"));
  a.draft.atlas.square[0]=ta.id;b.draft.atlas.square[1]=tb.id;
  const p=piece("补给","note"),q=piece("救援","note");
  a.draft.items.push(p);a.draft.links.push([p.id,d.items[0].id]);
  b.draft.items.push(q);b.draft.links.push([q.id,d.items[0].id]);
  const m=mergeDesign(d,[a,b]);
  assert.equal(m.conflicts.length,0);
  assert.deepEqual(m.draft.media,{sky:first,sea:second});
  assert.equal(m.draft.atlas.tiles.length,4);
  assert.equal(m.draft.atlas.square[1],tb.id);
  assert.equal(m.draft.links.length,2);
  assert(!JSON.stringify(m.changes).includes(first));
  valid(m.draft);
  assert.equal(JSON.stringify(mergeDesign(d,[a,b],keepBase(m.changes)).draft),JSON.stringify(d));
});

test("Ordered profiles retain their active table, or require a choice as one unit",()=>{
  const d=create(6); d.table={w:400,h:400,objects:[]};
  const a=source(d),b=source(d,"b");
  selectProfile(a.draft,1);
  b.draft.table.w=700;
  const m=mergeDesign(d,[b,a]);
  assert.equal(m.conflicts.length,1);
  const result=mergeDesign(d,[b,a],{[m.conflicts[0].key]:"a"}).draft;
  assert.equal(result.setup.selected,1);
  assert.deepEqual(result.setup.profiles[0].layout,d.table);
  assert.equal(result.table,undefined);
});

test("Conflicting field paths are opaque, distinct, and cannot apply inherited decisions",()=>{
  const d=create(1);
  d.items[0].id='a","text';
  const a=source(d), b=source(d,"b");
  for(const s of [a,b]){
    s.draft.items[0].text=s.id;
    s.draft.items[0].title=s.id;
  }
  const m=mergeDesign(d,[a,b]);
  assert.equal(new Set(m.conflicts.map(x=>x.key)).size,2);
  const inherited=Object.create({[m.conflicts[0].key]:"a"});
  assert.equal(mergeDesign(d,[a,b],inherited).conflicts[0].chosen,undefined);
  const layer=source(d);
  layer.draft.media=JSON.parse('{"__proto__":{"danger":"value"}}');
  const result=mergeDesign(d,[layer]);
  assert.equal(Object.prototype.danger,undefined);
  assert.equal(result.draft.media.danger,undefined);
  assert.throws(()=>valid(result.draft));
});

test("Same-size grid rotations cannot retarget a painted cell to a different coordinate",()=>{
  const d=create(1);
  d.atlas=blank();
  const field=tile("square");field.title="市场";
  d.atlas.tiles.push(field);
  const a=source(d),b=source(d,"b");
  a.draft.atlas.grids={square:{cols:6,rows:4,size:40}};
  b.draft.atlas.square[5]=field.id;
  b.draft.atlas.tiles.push(part("panel"));
  const result=mergeDesign(d,[a,b]);
  assert.equal(result.conflicts.length,1);
  const k=result.conflicts[0].key;
  assert.equal(result.draft.atlas.tiles.length,2);
  const left=mergeDesign(d,[a,b],{[k]:"a"}).draft;
  const right=mergeDesign(d,[a,b],{[k]:"b"}).draft;
  assert.equal(left.atlas.grids.square.cols,6);
  assert.equal(left.atlas.square[5],"");
  assert.equal(right.atlas.grids,undefined);
  assert.equal(right.atlas.square[5],field.id);
  valid(left);valid(right);
});

test("Printed counts track resolved formulas without a duplicate conflict on the cached quantity",()=>{
  const d=create(1);
  d.items[0].countLink={formula:"价格*2"};
  d.items[0].n=4;
  const a=source(d),b=source(d,"b");
  a.draft.price=4;a.draft.items[0].n=8;
  b.draft.price=3;b.draft.items[0].n=6;
  const result=mergeDesign(d,[a,b]);
  assert.equal(result.changes.length,1);
  assert.equal(result.conflicts.length,1);
  const out=mergeDesign(d,[a,b],{[result.conflicts[0].key]:"b"}).draft;
  assert.equal(out.items[0].n,6);
  a.draft.items[0].countLink={formula:"价格*2",override:true};
  b.draft.items[0].countLink={formula:"价格*3"};
  const withOverrides=mergeDesign(d,[b,a]);
  assert.equal(withOverrides.conflicts.length,2);
  assert.match(withOverrides.conflicts[1].options[0].value,/覆盖/);
});

test("Rule and layout conflicts show a meaningful difference even after a long common prefix",()=>{
  const d=create(1);
  d.items[0].layout=initialLayout();
  d.rules="原有段落".repeat(130)+"旧的结尾";
  const a=source(d),b=source(d,"b");
  a.draft.rules=d.rules.replace("旧的结尾","第一季");
  b.draft.rules=d.rules.replace("旧的结尾","第二季");
  a.draft.items[0].layout.layers[1].color="#aaffff";
  b.draft.items[0].layout.layers[1].color="#ffffcc";
  const m=mergeDesign(d,[b,a]);
  assert.equal(m.conflicts.length,2);
  const r=m.conflicts.find(v=>v.group==="规则");
  assert.match(r.before,/旧的结尾/);
  assert.match(r.options[0].value,/第一季/);
  assert.match(r.options[1].value,/第二季/);
  assert.match(m.conflicts[0].options[0].value,/#aaffff/);
  assert(m.changes.every(v=>v.before.length<=180&&v.options.every(o=>o.value.length<=180)));
});
