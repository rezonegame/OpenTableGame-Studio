import test from "node:test";
import assert from "node:assert/strict";
import {create,manifest,piece} from "../src/model.ts";
import {cardJobs} from "../src/printVariants.ts";
import {initialLayout,layer} from "../src/layout.ts";
import {supply,runCount} from "../src/setup.ts";
import {defaults,pageCount} from "../src/press.ts";
import {blank,tile,plan,confirmPlan,looseCount} from "../src/atlas.ts";
import {snapshot,complete,cardLots,restrictRun} from "../src/production.ts";
import {delivery} from "../src/familyDelivery.ts";
import {deliveryZip} from "../src/deliveryZip.ts";
import {checkFamily} from "../src/familyCheck.ts";
import {unzipSync,strFromU8} from "fflate";

function source(){
  const d=create(11);
  d.setup.mode="multi";
  const card=piece("冬季补给","card",0,0,"每个开局人数不同");
  card.countLink={formula:"人数*2"};
  d.items=[card];
  return d;
}
const jobs=(d,only=false,counts)=>cardJobs(d,only,false,counts).map(j=>[j.profile,j.copies]);
const one=d=>manifest(d)[0];
function finish(d,kind="made",only=false){
  const r=snapshot(d,kind,only);
  complete(d,r);
  return r;
}

test("Regular kit, family check and independent output resolve every table formula and explicit override",()=>{
  const d=source(),p=d.items[0];
  for(const selected of [0,1]){
    d.setup.selected=selected;
    assert.equal(runCount(d,p),16);
    assert.equal(one(d).total,16);
    assert.deepEqual(jobs(d),[[0,16]]);
    assert.equal(delivery(d).totals.print,16);
    assert.equal(checkFamily(d,d).after.cards,16);
    assert.equal(snapshot(d,"made",false).rows[0].printed,16);
  }
  d.setup.profiles[1].cards[p.id]=0;
  assert.equal(one(d).total,8);
  assert.deepEqual(jobs(d),[[0,8]]);
  d.setup.profiles[0].cards[p.id]=1;
  assert.equal(one(d).total,2);
  assert.equal(p.n,1);
});

test("Duplicate fronts with different dynamic backs need their own quantities, including a boxed set",()=>{
  const d=source(),p=d.items[0];
  d.setup.mode="box";
  d.back=initialLayout();
  d.back.layers[1].text="{人数} 人";
  assert.equal(runCount(d,p),8);
  d.press={...defaults(),flip:"long"};
  assert.equal(one(d).total,12);
  assert.equal(delivery(d).totals.print,12);
  assert.deepEqual(jobs(d),[[0,4],[1,8]]);
  assert.equal(pageCount(manifest(d),d.press),2);
  finish(d);
  d.setup.selected=1;
  d.press.flip="short";
  assert.equal(one(d).n,0);
  d.setup.profiles[1].players=5;
  assert.equal(one(d).n,10);
  assert.deepEqual(jobs(d,true),[[1,10]]);
  finish(d,"made",true);
  assert.equal(one(d).n,0);
  d.setup.profiles.reverse();
  assert.equal(one(d).n,0);
  p.back=initialLayout();
  assert.equal(runCount(d,p),10);
  assert.equal(one(d).n,10);
});

test("A partial multi-face batch resumes on the right face without losing a valid earlier one",()=>{
  const d=source(),p=d.items[0];
  delete p.countLink;
  p.n=99;
  p.text="当前 {人数} 人";
  d.setup.profiles[0].tables=10;
  d.setup.profiles[1].tables=10;
  const first=cardLots(manifest(d),false)[0];
  assert.deepEqual(jobs(d,false,first.counts),[[0,990],[1,210]]);
  const r=snapshot(d,"made",false);
  restrictRun(r,first);
  complete(d,r);
  assert.equal(one(d).n,780);
  const second=cardLots(manifest(d),true)[0];
  assert.deepEqual(jobs(d,true,second.counts),[[1,780]]);
  finish(d,"made",true);
  assert.equal(one(d).n,0);
  d.setup.profiles[0].tables+=1;
  assert.deepEqual(jobs(d,true),[[0,99]]);
});

test("Per-player tiles and assembled maps use distinct faces without inflating unrelated quantities",()=>{
  const d=source(),t=tile("square");
  d.items=[];
  t.text="在 {人数} 人局使用";t.perPlayer=true;
  const a=d.atlas=blank();
  a.tiles.push(t);
  a.square[0]=t.id;
  d.setup.mode="box";
  assert.equal(looseCount(d,t),6);
  assert.deepEqual(plan(d).rows.map(r=>r.total),[6,2]);
  assert.equal(delivery(d).totals.print,8);
  const report=checkFamily(d,d).after;
  assert.equal(report.parts,6);
  assert.equal(report.boards,2);
  confirmPlan(d);
  d.setup.profiles[1].players=5;
  assert.deepEqual(plan(d).rows.map(r=>r.pending),[5,1]);
  finish(d,"tileMade",true);
  assert.deepEqual(plan(d).rows.map(r=>r.pending),[0,0]);
  d.setup.mode="multi";
  assert.deepEqual(plan(d).rows.map(r=>r.pending),[2,1]);
});

test("Updating bytes in place reprints only visible linked fronts, duplex backs and placed maps",()=>{
  const d=create(11),t=tile("square"),a=d.atlas=blank();
  const media=d.media={wood:"data:image/png;base64,QQ=="};
  const images={...initialLayout(),layers:[layer("image","wood")]};
  const cards=d.items=[piece("正面","card"),piece("背面","card"),piece("隐藏图层","card")];
  cards[0].layout=images;
  cards[1].back=images;
  cards[2].layout={...images,layers:images.layers.map(i=>({...i,hidden:true}))};
  t.layout=images;a.tiles.push(t);a.square[0]=t.id;
  finish(d);confirmPlan(d);
  media.wood="data:image/png;base64,Qg==";
  assert.deepEqual(manifest(d).map(r=>r.n),[1,0,0]);
  assert.deepEqual(plan(d).rows.map(r=>r.pending),[1,1]);
  d.press={...defaults(),flip:"long"};
  finish(d);
  media.wood="data:image/png;base64,Qw==";
  assert.deepEqual(manifest(d).map(r=>r.n),[1,1,0]);
  assert.doesNotMatch(JSON.stringify(d.made),/data:image/);
});

test("Zero-table profiles do not print and invalid bindings on included tables cannot silently print",()=>{
  const d=source();
  d.setup.profiles[1].players=80;d.setup.profiles[1].tables=0;
  assert.equal(delivery(d).totals.print,8);
  d.setup.profiles[1].tables=1;
  assert.throws(()=>jobs(d),/张数公式/);
  assert.throws(()=>delivery(d),/张数公式/);
  d.setup.profiles[1].cards[d.items[0].id]=0;
  assert.deepEqual(jobs(d),[[0,8]]);
});

test("Multi-table tokens retain their own lots; the zipped index is complete and cannot accept wrong sheets",async()=>{
  const d=source();
  d.setup.supplies.push({...supply("货物"),per:2,print:true});
  const set=delivery(d);
  const pdf=async()=>new TextEncoder().encode("%PDF-test");
  for(const l of set.lots)l.render=pdf;
  const file=unzipSync(await deliveryZip(set));
  const data=JSON.parse(strFromU8(file["delivery.json"]));
  assert.deepEqual(data.lots.map(l=>[l.kind,l.count]),[["card",16],["token",16]]);
  for(const lot of data.lots)assert.ok(file[lot.file]);
  set.lots[1].render=async()=>new TextEncoder().encode("wrong bytes");
  await assert.rejects(deliveryZip(set),/无法生成/);
  set.lots[1].render=pdf;
  set.lots[1].entries[0].count--;
  await assert.rejects(deliveryZip(set),/不一致/);
});
