import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {delivery,deliveryPdf,deliveryMarkdown,deliveryJSON} from "../src/familyDelivery.ts";
import {create,piece} from "../src/model.ts";
import {supply} from "../src/setup.ts";
import {blank,tile,part} from "../src/atlas.ts";
import {initialLayout,layer} from "../src/layout.ts";
import {defaults} from "../src/press.ts";
import {locked,readBundle} from "../src/family.ts";

const card=(name,n=1,text="")=>({...piece(name,"card",0,0,text),n});
const byId=(d,id)=>d.rows.find(r=>r.id===id);
function check(d){
  const qty=new Map();
  for(const lot of d.lots){
    assert.ok(lot.count>0);
    assert.equal(lot.count,lot.entries.reduce((n,e)=>n+e.count,0));
    assert.ok(lot.entries.length<=96);
    for(const {key,count} of lot.entries)qty.set(key,(qty.get(key)??0)+count);
  }
  assert.equal(d.totals.print,d.lots.reduce((n,e)=>n+e.count,0));
  assert.equal(new Set(d.rows.map(r=>r.key)).size,d.rows.length);
  for(const r of d.rows){
    assert.equal(r.before,r.reuse+r.remove);
    assert.equal(r.after,r.make+r.reuse);
    assert.equal(qty.get(r.key)??0,r.kind==="supply"?0:r.make);
  }
}
test("Harbor can ship a complete game, an expansion upgrade or only the extra promo",()=>{
  const family=readBundle(readFileSync(new URL("../docs/examples/harbor.family.json",import.meta.url),"utf8"));
  const game=family.find(g=>g.title==="雾港集市 · 联合航线");
  const full=delivery(game), delta=delivery(game,locked(family[0]));
  const extra=delivery(family.find(g=>g.title.endsWith("联合航线与灯塔")),game);
  assert.deepEqual(full.totals,{print:8,buy:32,reuse:0,remove:0});
  assert.deepEqual(delta.totals,{print:7,buy:0,reuse:33,remove:1});
  assert.deepEqual(extra.totals,{print:1,buy:0,reuse:40,remove:0});
  assert.equal(delta.rows.find(r=>r.title==="木材商人").status,"替换重印");
  assert.equal(extra.rows.find(r=>r.make).title,"守灯人");
  for(const d of [full,delta,extra])check(d);
});

test("Removed items, smaller runs, changed artwork and larger runs preserve balance by identity",()=>{
  const d=create(8);
  d.items=[card("同名",3),card("同名",2),card("第三",2),card("第四",5)];
  const n=structuredClone(d);
  n.items[0].n=1;
  n.items[1].text="重制";
  n.items[2].n=6;
  n.items.pop();
  n.items.push(card("第四",1));
  const p=delivery(n,d);
  assert.deepEqual(p.rows.map(r=>r.status),["减量","替换重印","增补","新增","移除"]);
  assert.deepEqual(p.totals,{print:7,buy:0,reuse:3,remove:9});
  check(p);
  const same=delivery(d,d);
  assert.deepEqual(same.totals,{print:0,buy:0,reuse:12,remove:0});
  assert.deepEqual(same.lots,[]);
});

test("Shared variables, common backs and changing bytes in a reused image slot change the print face",()=>{
  const d=create(8);
  d.items=[card("正面",2,"{价格}"),card("局部",1,"{价格}"),card("图像")];
  d.items[1].price=5;
  d.items[2].layout=initialLayout();
  d.items[2].layout.layers.push(layer("image","port"));
  d.media={port:"data:image/png;base64,QQ=="};
  d.back=initialLayout();
  const n=structuredClone(d);
  n.price=3;
  n.back.layers[1].text="新牌背";
  n.media.port="data:image/png;base64,Qg==";
  assert.deepEqual(delivery(n,d).rows.map(r=>r.make),[2,0,1]);
  d.press=n.press={...defaults(),flip:"long"};
  assert.deepEqual(delivery(n,d).rows.map(r=>r.make),[2,1,1]);
  d.items[1].back=n.items[1].back=initialLayout();
  assert.deepEqual(delivery(n,d).rows.map(r=>r.make),[2,0,1]);
});

test("Map changes reprint the affected assembled boards and loose parts, not unrelated pieces",()=>{
  const d=create(8),a=d.atlas=blank();
  const t=tile("square"),u=tile("hex");
  a.tiles.push(t,u);
  a.square[0]=t.id;
  a.hex[1]=u.id;
  a.free={width:410,height:275,objects:[{id:t.id,x:0,y:0,w:32,h:32}]};
  t.layout=initialLayout();
  t.layout.layers.push(layer("image","terrain"));
  d.media={terrain:"data:image/png;base64,QQ=="};
  const n=structuredClone(d);
  n.media.terrain="data:image/png;base64,Qg==";
  const p=delivery(n,d);
  assert.deepEqual(p.rows.filter(r=>r.make).map(r=>r.id),["tile/"+t.id,"map/square","map/free"]);
  assert.match(byId(p,"map/free").spec,/3 页/);
  assert.equal(p.lots[0].kind,"part");
  check(p);
});

test("Do not count private stock or prior production as delivered, and distinguish tokens from purchased goods",()=>{
  const d=create(11);
  const token={...supply("粮食"),print:true,per:3,own:8,borrow:4,other:7,stockId:"PRIVATE"};
  d.setup.supplies.push(token);
  d.tokenMade={[token.id]:{n:99,key:"already printed"}};
  d.setup.supplies[0].own=100;
  const old=structuredClone(d);
  assert.deepEqual(delivery(d).totals,{print:6,buy:32,reuse:0,remove:0});
  assert.deepEqual(d,old);
  const n=structuredClone(d);
  n.setup.supplies[1].print=false;
  const p=delivery(n,d);
  assert.deepEqual(p.totals,{print:0,buy:6,reuse:32,remove:6});
  assert.equal(p.rows.find(r=>r.kind==="token").status,"移除");
  assert.ok(!deliveryJSON(p).includes("PRIVATE"));
  check(p);
});

test("Box takes maximum per identical face, multi sums tables, overrides win over count formulas",()=>{
  const d=create(11);
  const c=card("行动",1),panel=part("panel");
  d.items=[c];
  d.atlas=blank();
  d.atlas.tiles.push(panel);
  c.countLink={formula:"人数*2"};
  d.setup.profiles[0].cards[c.id]=3;
  d.setup.mode="box";
  const box=delivery(d);
  assert.deepEqual(box.totals,{print:12,buy:44,reuse:0,remove:0});
  assert.equal(byId(box,c.id).make,8);
  d.setup.mode="multi";
  const multi=delivery(d);
  assert.equal(byId(multi,c.id).make,14);
  assert.deepEqual(multi.totals,{print:22,buy:108,reuse:0,remove:0});
  assert.equal(c.n,1);
  check(multi);
});

test("Face variants are counted separately even with identical IDs and different profile order",()=>{
  const d=create(11);
  const c=card("船位",2,"{人数} 人航线");
  d.items=[c];
  d.setup.mode="multi";
  const old=structuredClone(d);
  const all=delivery(d);
  assert.deepEqual(all.rows.filter(r=>r.id===c.id).map(r=>r.make),[4,2]);
  assert.deepEqual(all.lots.map(r=>r.count),[4,2]);
  d.setup.profiles.reverse();
  assert.equal(delivery(d,old).totals.print,0);
  d.setup.profiles[0].players=6;
  const delta=delivery(d,old);
  assert.equal(delta.totals.print,2);
  assert.equal(delta.totals.remove,2);
  assert.equal(delta.rows.find(r=>r.id===c.id&&r.reuse).reuse,4);
  check(delta);
});

test("Over-limit quantities split single designs and large supply and assembly runs without loss",()=>{
  const d=create(11);
  d.setup.mode="multi";
  d.setup.profiles[0].tables=25;
  d.setup.profiles[1].tables=0;
  d.items=[card("大批",99)];
  d.setup.supplies.push({...supply("木"),per:220,print:true});
  d.atlas=blank();
  d.atlas.tiles.push({...tile("hex"),n:99});
  const p=delivery(d);
  assert.deepEqual(p.lots.map(l=>l.count),[1200,1200,75,900,900,675,10800,200]);
  check(p);
  const mass=create(8);
  mass.items=Array.from({length:2005},(_,i)=>card("卡"+i,2));
  const plan=delivery(mass);
  assert.equal(plan.lots.length,21);
  check(plan);
});

test("Tiled boards are also split by page budget",()=>{
  const d=create(11);
  d.setup.mode="multi";
  d.setup.profiles[0].tables=99;
  d.setup.profiles[1].tables=0;
  d.atlas=blank();
  const t=tile("square");
  t.n=0;
  d.atlas.tiles.push(t);
  d.atlas.free={width:1200,height:1200,objects:[{id:t.id,x:0,y:0,w:30,h:30}]};
  const p=delivery(d);
  assert.equal(p.totals.print,99);
  assert.ok(p.lots.every(l=>l.count*35<=900));
  assert.equal(p.lots.length,4);
  check(p);
});

test("Avoid splitting a design when it fits intact in the next batch",()=>{
  const d=create(8);
  d.items=Array.from({length:13},(_,i)=>card("卡"+i,99));
  const p=delivery(d);
  assert.deepEqual(p.lots.map(l=>l.count),[1188,99]);
  check(p);
});

test("Markdown escapes imported fields and JSON contains a portable checklist without live or hidden data",()=>{
  const d=create(8);
  d.title="![](https://sample.test)\n# bad";
  d.items=[card("<img> | test")];
  d.items[0].pile="![](https://test)\n* link";
  d.items[0].text="仅供牌面";
  d.plays=[{text:"PRIVATE"}];
  const p=delivery(d);
  const md=deliveryMarkdown(p);
  assert.doesNotMatch(md,/https:\/\/|\n# bad|<img>|PRIVATE|仅供牌面/);
  assert.match(md,/&lt;img&gt; \\\|/);
  const raw=deliveryJSON(p);
  const data=JSON.parse(raw);
  assert.equal(data.format,"otgs.delivery/1");
  assert.doesNotMatch(raw,/PRIVATE|仅供牌面|render/);
  assert.equal(data.lots[0].entries[0].key,data.rows[0].key);
  assert.equal(deliveryJSON(delivery(d)),raw);
});

test("Invalid tables, unresolved count bindings or unavailable lots fail before printing",async()=>{
  const d=create(11);
  d.setup.mode="multi";
  d.setup.profiles.forEach(p=>p.tables=0);
  assert.throws(()=>delivery(d),/一桌/);
  d.setup.mode="single";
  d.items=[card("船")];
  d.items[0].countLink={formula:"人数*99"};
  assert.throws(()=>delivery(d),/公式/);
  d.items[0].countLink.override=true;
  await assert.rejects(deliveryPdf(delivery(d),-1),/批次/);
});
