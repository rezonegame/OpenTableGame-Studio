import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {design, harborFamily, locked} from "../src/family.ts";
import {mergeDesign} from "../src/familyMerge.ts";
import {checkFamily} from "../src/familyCheck.ts";
import {create, piece} from "../src/model.ts";
import {supply} from "../src/setup.ts";
import {initialLayout, layer} from "../src/layout.ts";
import {blank, tile} from "../src/atlas.ts";
import {sequence} from "../src/engine.ts";
import {defaults} from "../src/press.ts";

const frost=()=>JSON.parse(readFileSync(new URL("../docs/examples/frost-balance.json",import.meta.url),"utf8"));
const zone=(id)=>({id:"T",name:"起手位",role:"piece",source:id,x:10,y:20,w:63,h:88,round:false});
const table=(players,id)=>({players,w:500,h:700,objects:[zone(id)]});
const draw=(n=1)=>{const p=piece("香料","card");p.n=n;return p};
function freeze(o){
  if(o && typeof o==="object"){Object.freeze(o);for(const v of Object.values(o))freeze(v)}
  return o;
}

test("Full Frost Rail draft with strategy, triggers and prior human sessions has no spurious diagnostics",()=>{
  const d=freeze(frost());
  const r=checkFamily(d,d);
  assert.deepEqual(r.errors,[]);
  assert.deepEqual(r.warnings,[]);
  assert.deepEqual(r.before,r.after);
  assert.deepEqual(r.after,{price:2,types:5,piles:2,cards:28,boards:0,parts:4,supplies:46,actions:4,phases:3});
  assert.deepEqual(r.profiles.map(p=>[p.players,p.cards]),[[2,28],[4,28]]);
  assert.deepEqual(r.profiles.map(p=>p.supplies.find(s=>s.name==="燃料").after),[8,14]);
  const alt=structuredClone(d);
  alt.price=3;
  const analysis=checkFamily(d,alt);
  assert.equal(analysis.errors.length,0);
  assert.match(analysis.warnings.join(" "),/自动试玩对照/);
});

test("Player-dependent formulas, explicit per-profile overrides and print quantities use disposable views",()=>{
  const d=create(11);
  const p=draw(88);
  p.countLink={formula:"人数*2"};
  d.items=[p];
  d.setup.profiles[0].cards[p.id]=1;
  d.rules="[[数量:"+p.id+"]] 张，起始 {起始金币}。";
  d.setup.mode="multi";
  const a=structuredClone(d);
  a.setup.profiles[1].players=6;
  a.setup.profiles[1].name="六人局";
  a.setup.profiles[1].cards[p.id]=8;
  const b=draw(3);b.pile="航海";
  a.items.push(b);
  const r=checkFamily(freeze(d), freeze(a));
  assert.deepEqual(r.errors,[]);
  assert.deepEqual(r.profiles.map(p=>[p.cards,p.before]),[[4,1],[11,0]]);
  assert.equal(r.after.cards,19);
  assert.equal(r.after.supplies,2*32+56);
  assert.ok(r.warnings.some(t=>t.includes("不再包含")));
  assert.equal(d.items[0].n,88);
  assert.equal(a.items[0].n,88);
  const unchanged=checkFamily(d,d);
  assert.deepEqual(unchanged.profiles.map(p=>p.cards),[1,8]);
});

test("Deleted piles and renamed supplies stay visible, new decks and board copies respect the selected mode",()=>{
  const d=create(11);
  d.items=[draw(3)];
  const food=supply("干粮");food.per=2;
  d.setup.supplies.push(food);
  d.setup.mode="multi";
  const a=structuredClone(d);
  a.setup.supplies[1].name="口粮";a.setup.supplies[1].per=3;
  a.items[0].pile="风浪";
  const map=a.atlas=blank();
  const t=tile("square");
  t.perPlayer=true;t.n=1;
  map.tiles.push(t);
  map.square[0]=t.id;
  a.table=table(2,"map/square");
  const r=checkFamily(d,a);
  assert.deepEqual(r.errors,[]);
  assert.equal(r.after.boards,3);
  assert.equal(r.after.parts,8);
  assert.deepEqual(r.profiles[0].piles,[{name:"风浪",before:0,after:3},{name:"主牌堆",before:3,after:0}]);
  assert.deepEqual(r.profiles[1].supplies[1],{name:"口粮",before:8,after:12});
  const deleted=structuredClone(a);deleted.atlas.square[0]="";
  assert.match(checkFamily(a,deleted).errors.join(" "),/摆件来源/);
});

test("Profile order cannot change the baseline and only the affected opening is marked broken",()=>{
  const d=frost();
  const a=structuredClone(d);
  a.setup.profiles.reverse();
  a.setup.selected=0;
  const p=a.setup.profiles[1];
  p.hand={pile:"行动牌",start:10,limit:12};
  p.layout=table(2,"missing");
  p.cards["removed"]=2;
  p.bank=1;p.fixed=true;
  const r=checkFamily(d,a);
  assert.deepEqual(r.profiles.map(x=>x.before),[28,28]);
  assert.deepEqual(r.profiles[0].errors,[]);
  assert.ok(r.errors.every(s=>s.includes("双队探路")));
  for(const needle of ["开局手牌不足","固定金币不足","摆件来源","找不到卡牌"])assert.match(r.errors.join(" "),new RegExp(needle));
  assert.equal(d.setup.profiles[0].layout,undefined);
});

test("Missing dependencies block execution, including inactive seat preferences and deleted resources",()=>{
  const d=frost();
  const a=structuredClone(d);
  a.setup.selected=0;
  a.sequence.resources=a.sequence.resources.filter(r=>r.name!=="声望");
  a.arena.strategies[3]={...a.arena.strategies[0],action:"不存在",resource:"石油"};
  a.sequence.recycle.push("扩展事件");
  const r=checkFamily(d,a);
  assert.ok(r.errors.some(s=>s.includes("洗回")));
  assert.ok(r.errors.some(s=>s.includes("缺少资源")));
  assert.ok(r.profiles[1].errors.some(s=>s.includes("玩家 4")));
  assert.ok(!r.profiles[0].errors.some(s=>s.includes("玩家 4")));
  const broken=structuredClone(d);
  broken.sequence.triggers[0].card="missing";
  assert.ok(checkFamily(d,broken).errors.some(s=>s.includes("抽牌触发")));
});

test("Qualified rule references, price, layout, template and formula failures produce useful diagnostics",()=>{
  const d=create(11);d.sequence=sequence();
  const p=draw();
  p.text="{成本 + 1}";
  p.layout=initialLayout();
  p.layout.layers.push(layer("text","{成本}"));
  p.layout.layers.push(layer("image","icon"));
  p.templateId="plate";
  d.media={icon:"data:image/png;base64,AA=="};
  d.templates=[{id:"plate",name:"徽记",layout:initialLayout()}];
  d.items.push(p);
  d.variables=[{name:"成本",value:1}];
  d.rules="[[流程]] [[牌库:主牌堆]] [[数量:gold]] [[数量:"+p.id+"]] {价格}";
  d.chapters=[{name:"四人细则",body:"{{桌面}}",players:4}];
  d.setup.profiles[1].layout=table(4,p.id);
  assert.deepEqual(checkFamily(d,d).warnings,[]);
  const failures=[
    [x=>delete x.templates,"模板"],
    [x=>delete x.media,"图片"],
    [x=>delete x.variables,"未解析变量"],
    [x=>delete x.sequence,"缺少关联"],
    [x=>x.items=[],"未解析引用"],
    [x=>delete x.setup.profiles[1].layout,"桌面布局"],
    [x=>x.items[0].countLink={formula:"人数*45"},"张数公式"],
    [x=>x.items[0].flow={role:"pool",amount:2,binding:"已删"},"收支公式"],
    [x=>x.items[0].pile="改名","找不到牌堆"],
    [x=>x.links=[[p.id,"gone"]],"连线"],
    [x=>{x.press={...defaults(),bleed:2};x.items[0].layout.width=190},"出血"],
  ];
  for(const [mutate,word] of failures){
    const x=structuredClone(d);mutate(x);
    const r=checkFamily(d,x);
    assert.ok(r.errors.some(s=>s.includes(word)),word+" · "+r.errors.join(" "));
  }
});

test("Optional drafts remain usable and inherited problems are separated from new incompatibilities",()=>{
  const d=create(1);
  assert.deepEqual(checkFamily(d,d).warnings,[]);
  d.rules="[[已删除]]";
  const a=structuredClone(d);
  a.rules+=" [[另一个来源]]";
  const r=checkFamily(d,a);
  assert.ok(r.warnings.some(s=>s.includes("基础稿已有")&&s.includes("已删除")));
  assert.equal(r.errors.length,1);
  assert.match(r.errors[0],/另一个来源/);
  const p=draw();
  p.sourceId="detached";
  a.items.push(p);
  assert.ok(checkFamily(d,a).warnings.some(v=>v.includes("保留当前副本")));
});

test("Structural errors always block unsafe combinations without throwing",()=>{
  const base=create(8);
  const invalid=structuredClone(base);
  invalid.atlas=blank();invalid.atlas.square[0]="missing";
  assert.match(checkFamily(base,invalid).errors.join(" "),/版图/);
  for(const bad of [null,{},[1],{items:[]},{...base,items:[null]},{...base,links:"oops"},invalid]){
    assert.ok(checkFamily(base,bad).errors.length>0);
    assert.ok(checkFamily(bad,bad).errors.length>0);
  }
});

test("The harbor family reports one price conflict, no artificial blockers and nine cards with both expansions and promo",()=>{
  const [base,...rows]=harborFamily();
  const source=locked(base);
  const layers=rows.slice(0,3).map(g=>({id:g.family.key,name:g.title,draft:design(g)}));
  const {draft,conflicts}=mergeDesign(source,layers);
  const report=checkFamily(source,draft);
  assert.equal(conflicts.length,1);
  assert.deepEqual(report.warnings,[]);
  assert.deepEqual(report.errors,[]);
  assert.equal(report.before.cards,2);
  assert.equal(report.after.cards,9);
});

test("A cap and a price can be valid separately but make an action impossible together",()=>{
  const d=create(11);
  d.sequence=sequence();
  const cash=d.sequence.resources[0];
  cash.coins=false;cash.start=1;
  const low=structuredClone(d);low.sequence.resources[0].limit=2;
  const high=structuredClone(d);high.price=3;
  assert.deepEqual(checkFamily(d,low).errors,[]);
  assert.deepEqual(checkFamily(d,high).errors,[]);
  const {draft,conflicts}=mergeDesign(d,[{id:"cap",name:"上限",draft:low},{id:"fee",name:"费用",draft:high}]);
  assert.deepEqual(conflicts,[]);
  assert.match(checkFamily(d,draft).errors.join(" "),/进货.*金币.*上限为 2/);
});
