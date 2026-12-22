import test from "node:test";
import assert from "node:assert/strict";
import { reactive, ref } from "vue";
import { create, piece, validateDraft, imported, resolved, manifestRow } from "../src/model.ts";
import { initialLayout, layer, expand } from "../src/layout.ts";
import { initial } from "../src/setup.ts";
import { bind } from "../src/batch.ts";
import { refreshCounts } from "../src/variables.ts";
import {
  collectSet, packSet, unpackSet, previewSet, commitSet, detachSet, validSet, validSetLink,
} from "../src/cardSet.ts";

const image = "data:image/png;base64,YQ==";
const reverse = "data:image/jpeg;base64,Yg==";
const unused = "data:image/webp;base64,Yw==";
const copy = d => JSON.parse(JSON.stringify(d));
const local = d => validateDraft(copy(d),true);
function original() {
  const d=create(8);
  d.title="雪线远征";
  d.items=[piece("风雪","card"),piece("晴空","card")];
  d.variables=[{name:"寒潮",value:3},{name:"不相关",value:1}];
  d.price=4;
  d.setup=initial(3);
  d.templates=[{name:"天气正面",layout:initialLayout()}];
  d.media={image,reverse,unused};
  d.press={flip:"long",bleed:1,marks:true,offset:{flip:"long",x:1,y:-1}};
  d.back=initialLayout();
  d.back.layers.push(layer("image","reverse"));
  const t=d.templates[0];
  t.layout.layers.push(layer("image","image"),layer("text","{寒潮 + 1}"));
  for (const p of d.items) {
    p.pile="天气";
    bind(p,t);
  }
  d.items[0].text="花费 {价格×2+1} 个金币，移除 {寒潮} 枚标记。";
  d.items[0].countLink={formula:"寒潮*2"};
  d.items[1].n=4;
  d.items[1].text="补充 {人数*2} 枚标记，得到 {起始金币}。";
  d.items[1].layout.layers[0].color="#ffffff";
  refreshCounts(d);
  return d;
}
function fixture(){
  const d=original(), entry=collectSet(d,d.items,"天气牌");
  return {d,entry};
}

test("Sets capture only used dependencies, both faces, template plus overrides and unexpanded formulas",()=>{
  const {d,entry}=fixture();
  const [a,b]=entry.set.cards;
  assert.equal(entry.set.version,1);
  assert.equal(entry.set.source.doc,d.id);
  assert.equal(a.item,d.items[0].id);
  assert.deepEqual(a.data.layout,d.templates[0].layout);
  assert.deepEqual(b.template,d.templates[0]);
  assert.notDeepEqual(b.template.layout,b.data.layout);
  assert.deepEqual(entry.media,{image,reverse});
  assert.deepEqual(entry.set.variables,[d.variables[0]]);
  assert.equal(a.data.n,6);
  assert.equal(entry.set.press.offset,undefined);
  assert.deepEqual(unpackSet(packSet(entry)),entry);
  assert.deepEqual(unpackSet(packSet({...entry,previousSet:copy(entry)})),entry);
  d.items[0].layout.layers.pop();
  d.variables[0].value=9;
  d.templates[0].layout.layers[0].color="#abcdef";
  assert.equal(entry.set.variables[0].value,3);
  assert.deepEqual(a.data.layout,b.template.layout);
  assert.throws(()=>collectSet(d,[d.items[0],d.items[0]],"重复"));
  assert.throws(()=>collectSet(create(8),[],"空白"));
  assert.throws(()=>collectSet(original(),d.items,"跨稿",entry.set));
});

test("Copy and linked imports bind live destination variables, preserve local templates and share media",()=>{
  const {entry}=fixture();
  const d=reactive(create(8));
  d.price=8;
  d.setup=initial(4);
  d.variables=[{name:"风力",value:5}];
  d.media={image:unused,alias:reverse};
  d.press={flip:"long",bleed:3,marks:false,offset:{flip:"long",x:0.5,y:0}};
  const before=JSON.stringify(d);
  const options={mode:"link",mapping:{寒潮:"风力"},keepSharedPrice:true,press:true};
  const plan=ref(previewSet(d,entry,options));
  assert.equal(before,JSON.stringify(d));
  assert.equal(plan.value.rows.length,2);
  assert.equal(plan.value.variables.length,0);
  assert.deepEqual(plan.value.press.offset,d.press.offset);
  const [a,b]=commitSet(d,plan.value);
  assert.equal(a,d.items[0]);
  assert.equal(a.countLink.formula,"风力*2");
  assert.equal(a.n,10);
  assert.equal(a.price,null);
  assert.equal(resolved(d,a),"花费 17 个金币，移除 5 枚标记。");
  assert.equal(expand(d,a).layers.at(-1).text,"6");
  assert.equal(resolved(d,b),"补充 4 枚标记，得到 4。");
  assert.equal(d.templates.length,1);
  assert.equal(a.templateId,b.templateId);
  assert.equal(a.templateId,d.templates[0].id);
  assert.notEqual(a.templateId,entry.set.cards[0].template.id);
  assert.equal(b.layout.layers[0].color,"#ffffff");
  assert.equal(a.back.layers.at(-1).text,"alias");
  assert.equal(d.media.image,unused);
  assert.equal(Object.keys(d.media).length,3);
  assert.equal(d.media[a.layout.layers.at(-2).text],image);
  assert.equal(d.press.bleed,1);
  assert.equal(d.press.offset.x,0.5);
  d.variables[0].value=6;
  refreshCounts(d);
  assert.equal(a.n,12);
  assert.equal(validSetLink(a.setLink),true);
  assert.deepEqual(local(d).items[0].setLink,copy(a.setLink));
  assert.deepEqual(imported(JSON.stringify(d)).items[0].setLink,copy(a.setLink));
  assert.deepEqual(previewSet(d,entry,{mode:"update"}).rows.map(r=>r.kind),["same","same"]);
  assert.throws(()=>previewSet(d,entry,{mode:"link"}));
  const cloned=commitSet(d,previewSet(d,entry,{mode:"copy",layers:["content","production"]}));
  assert.equal(cloned[0].setLink,undefined);
  assert.equal(cloned[0].layout,undefined);
  assert.equal(cloned[0].text,"花费 9 个金币，移除 3 枚标记。");
  assert.equal(cloned[1].text,"补充 4 枚标记，得到 3。");
  assert.equal(d.templates.length,1);
  assert.equal(detachSet(d,entry.set.id),2);
  assert.equal(a.setLink,undefined);
  assert.equal(a.n,12);
});

test("Partial update handles additions, local overrides and removed source cards without losing target IDs",()=>{
  const {d,entry}=fixture(), target=create(8);
  target.setup=initial(6);
  const [a,b]=commitSet(target,previewSet(target,entry,{mode:"link",pile:"极夜"}));
  a.title="本稿风雪";
  const oldKey=manifestRow(target,a).key;
  target.made[a.id]={n:6,key:oldKey};
  d.items[0].title="暴雪";
  d.items[0].text="消耗 {寒潮} 枚标记";
  d.items.splice(1,1,piece("冰雹","card"));
  const next=collectSet(d,d.items,"天气 v2",entry.set);
  const before=JSON.stringify(target);
  const plan=previewSet(target,next,{mode:"update"});
  assert.equal(before,JSON.stringify(target));
  assert.deepEqual(plan.rows.map(r=>r.kind),["update","add","missing"]);
  assert.ok(plan.rows[0].changes.find(r=>r.label==="卡名"&&r.edited&&r.changed));
  assert.ok(plan.rows[0].changes.find(r=>r.label==="牌堆"&&r.edited&&!r.changed));
  commitSet(target,plan,false,[plan.rows[0].item]);
  assert.equal(target.items[0],a);
  assert.equal(a.title,"本稿风雪");
  assert.equal(a.text,"消耗 {寒潮} 枚标记");
  assert.equal(a.pile,"极夜");
  assert.equal(a.setLink.version,2);
  assert.equal(target.items.length,2);
  assert.equal(target.items[1],b);
  assert.equal(target.made[a.id].key,oldKey);
  assert.equal(manifestRow(target,a).n,6);
  assert.throws(()=>commitSet(target,plan));
  assert.throws(()=>previewSet(target,entry,{mode:"update"}));
  const retry=previewSet(target,next,{mode:"update"});
  commitSet(target,retry,[retry.rows[0].item]);
  assert.equal(a.title,"暴雪");
  assert.equal(target.items[2].title,"冰雹");
  assert.equal(target.items.length,3);
  assert.equal(local(JSON.parse(before)).items[0].title,"本稿风雪");
  assert.equal(local(target).items[0].setLink.version,2);
});

test("One visual layer applies to multiple cards without changing prices, counts or extant source links",()=>{
  const {d}=fixture(), target=create(1,true);
  const cards=target.items.slice(1);
  const [a,b]=cards;
  const entry=collectSet(d,[d.items[0]],"版式");
  a.price=9;
  const plan=previewSet(target,entry,{mode:"apply",layers:["visual"],targets:cards.map(p=>p.id)});
  assert.deepEqual(plan.rows.map(r=>r.item),cards.map(p=>p.id));
  commitSet(target,plan,false,[b.id]);
  assert.equal(a.layout,undefined);
  assert.equal(a.price,9);
  assert.equal(b.title,"港口");
  assert.equal(b.n,1);
  assert.equal(b.setLink,undefined);
  assert.equal(b.layout.layers.at(-1).text,"4");
  assert.equal(target.templates.length,1);
  assert.equal(b.templateId,target.templates[0].id);
  assert.equal(target.press,undefined);
  assert.equal(target.variables,undefined);
  local(target);
});

test("Formula only applies matching slots and counts independently, quantity override survives changes",()=>{
  const {d}=fixture(), target=create(1);
  const src=d.items[0],p=target.items[0];
  p.text="支付 {价格}，获得 {人数}";
  const entry=collectSet(d,[src],"公式");
  commitSet(target,previewSet(target,entry,{mode:"apply",targets:[p.id],layers:["formula"],mapping:{寒潮:"运力"}}));
  assert.equal(p.title,"新卡牌");
  assert.equal(p.text,"支付 {价格×2+1}，获得 {运力}");
  assert.equal(p.n,6);
  assert.equal(p.countLink.formula,"运力*2");
  assert.deepEqual(target.variables,[{name:"运力",value:3}]);
  assert.equal(target.templates,undefined);
  assert.equal(target.media,undefined);
  assert.equal(p.layout,undefined);
  assert.equal(p.price,4);
  assert.equal(p.pile,undefined);
  src.n=8;
  delete src.countLink;
  commitSet(target,previewSet(target,collectSet(d,[src],"张数"),{mode:"apply",targets:[p.id],layers:["production"]}));
  assert.equal(p.countLink.override,true);
  assert.equal(p.n,8);
  target.variables[0].value=1;
  refreshCounts(target);
  assert.equal(p.n,8);
  local(target);
});

test("Selective insert stages references only for the chosen rows, including distinct source image changes",()=>{
  const {d}=fixture(), target=create(8);
  d.items.push(piece("急流","card",1,1,"来源之外的牌"));
  const entry=collectSet(d,d.items,"天气与河岸");
  const plan=previewSet(target,entry,{mode:"link"});
  const [plain]=commitSet(target,plan,false,[plan.rows[2].item]);
  assert.equal(plain.title,"急流");
  assert.equal(target.templates,undefined);
  assert.equal(target.variables,undefined);
  assert.deepEqual(Object.values(target.media),[reverse]);
  const [a,b]=commitSet(target,previewSet(target,entry,{mode:"update"}));
  assert.equal(a.templateId,b.templateId);
  const original=a.layout.layers.at(-2).text;
  assert.equal(target.media[original],image);
  d.media.image=unused;
  const next=collectSet(d,d.items,"更换插画",entry.set);
  const changed=previewSet(target,next,{mode:"update"});
  assert.equal(changed.rows[0].changes.find(r=>r.label==="正面排版").edited,false);
  commitSet(target,changed,false,[changed.rows[0].item]);
  assert.equal(target.media[original],image);
  assert.equal(target.media[a.layout.layers.at(-2).text],unused);
  assert.equal(b.layout.layers.at(-2).text,original);
  assert.notEqual(a.templateId,b.templateId);
  assert.equal(target.templates.length,2);
  commitSet(target,previewSet(target,next,{mode:"update"}));
  assert.equal(target.templates.length,2);
  assert.equal(a.templateId,b.templateId);
  local(target);
});
test("Bad data, future formats and late changes cannot partially overwrite a draft",()=>{
  const {entry}=fixture();
  for(const corrupt of [
    x=>delete x.media.image, x=>x.set.cards.push(x.set.cards[0]),
    x=>x.set.cards[1].template.name="歧义来源",
    x=>x.set.source.doc="",x=>x.set.version=0,
    x=>x.set.cards[0].countLink.formula="空白变量*1",
    x=>x.set.cards[0].countLink.formula="寒潮 * {价格}",
    x=>x.set.cards[0].data.layout.layers[0].color="red",
    x=>x.set.cards[0].data.n=100,x=>x.set.cards[0].data.price=-1,
    x=>x.set.press.bleed=6,x=>x.set.press.offset={x:1,y:1,flip:"long"},
    x=>x.set.cards[1].template.layout.layers.at(-2).text="不存在",
    x=>x.media.unused=unused,x=>x.set.cards[1].data.unrecognized=true,
  ]){
    const value=copy(entry);
    corrupt(value);
    assert.equal(validSet(value.set,value.media),false);
    assert.throws(()=>packSet(value));
    assert.throws(()=>unpackSet(JSON.stringify({format:"otgs.card-set/1",entry:value})));
  }
  const d=create(8), before=copy(d);
  assert.throws(()=>unpackSet(JSON.stringify({format:"otgs.card-set/2",entry})));
  assert.throws(()=>previewSet(d,entry,{mode:"apply",targets:[]}));
  assert.throws(()=>previewSet(d,entry,{mode:"link",layers:[]}));
  assert.throws(()=>previewSet(d,entry,{mode:"link",mapping:{寒潮:"12"}}));
  const plan=previewSet(d,entry,{mode:"link"});
  entry.set.version++;
  assert.throws(()=>commitSet(d,plan));
  assert.deepEqual(copy(d),before);
  const later=previewSet(d,entry,{mode:"link"});
  d.coins++;
  assert.throws(()=>commitSet(d,later));
  assert.deepEqual(copy(d),{...before,coins:before.coins+1});
});
test("An incompatible page size aborts before writes, including formula and template stores",()=>{
  const {d,entry}=fixture();
  const target=create(8);
  target.items=[piece("地图","card")];
  target.items[0].layout={width:190,height:260,layers:[]};
  const before=copy(target);
  assert.throws(()=>commitSet(target,previewSet(target,entry,{mode:"copy",press:true})));
  assert.deepEqual(copy(target),before);
  const [p]=commitSet(target,previewSet(target,entry,{mode:"link"}));
  assert.equal(p.n,d.items[0].n);
  assert.equal(target.press,undefined);
  target.items.push({...copy(p),id:crypto.randomUUID()});
  assert.throws(()=>previewSet(target,entry,{mode:"update"}));
  assert.equal(detachSet(target,entry.set.id),3);
});
test("Link baselines stay valid after local template and variable removal; only actual print changes trigger reprints",()=>{
  const {d,entry}=fixture();
  const target=create(8);
  target.setup=initial(3);
  const [p]=commitSet(target,previewSet(target,entry,{mode:"link"}));
  target.made[p.id]={n:p.n,key:manifestRow(target,p).key};
  d.items[0].pile="暴雪";
  const next=collectSet(d,d.items,"更改牌堆",entry.set);
  commitSet(target,previewSet(target,next,{mode:"update",layers:["production"]}));
  assert.equal(p.pile,"暴雪");
  assert.equal(p.countLink.override,undefined);
  assert.equal(manifestRow(target,p).n,0);
  target.templates=[];
  target.variables=[];
  for (const row of target.items) {
    delete row.templateId;
    delete row.countLink;
  }
  local(target);
  assert.equal(p.setLink.version,2);
  assert.equal(validSetLink(p.setLink),true);
  const corrupt=copy(p.setLink);
  corrupt.mapping={寒潮:17};
  assert.equal(validSetLink(corrupt),false);
});
