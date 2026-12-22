import test from "node:test";
import assert from "node:assert/strict";
import { reactive } from "vue";
import { create, validateDraft } from "../src/model.ts";
import { blank, tile, part, confirmPlan, plan, face } from "../src/atlas.ts";
import { initialLayout, layer } from "../src/layout.ts";
import { bind } from "../src/batch.ts";
import { initial } from "../src/setup.ts";
import { collectParts, packPart, unpackPart, previewParts, partLayers, validPart } from "../src/partAsset.ts";
import { validEntries } from "../src/asset.ts";

const copy=v=>JSON.parse(JSON.stringify(v));
const local=d=>validateDraft(copy(d),true);
const art="data:image/png;base64,YQ==";
const options={mode:"link",layers:partLayers,maps:["square","hex","free"],mapping:{"声望":"名望"}};
function make(){
  const d=create(7),a=d.atlas=blank();
  const s=tile("square"),h=tile("hex"),m=part("token"),board=part("panel");
  s.title="补给站";h.title="雪线";m.title="营地";board.title="勘探队";
  a.grids={square:{cols:3,rows:2,size:36}};
  a.tiles=[s,h,m,board];
  d.templates=[{name:"营地版式",layout:initialLayout()}];
  d.templates[0].layout.layers.push(layer("image","crest"),layer("text","{声望*2}"));
  bind(m,d.templates[0]);
  d.media={crest:art,other:"data:image/webp;base64,Yg=="};
  d.variables=[{name:"声望",value:4},{name:"盐",value:1}];
  d.setup=initial(5);
  m.n=3; m.text="获得 {声望+1} 点声望。";
  m.sourceId="legacy";m.baseline={title:"x",text:"y"};
  a.square=[s.id,"",s.id,"","",""];
  a.hex[3]=h.id;
  a.free={width:320,height:220,objects:[
    {id:m.id,x:7,y:13,w:35,h:40},
    {id:board.id,x:40,y:90,w:150,h:95},
    {id:m.id,x:132,y:40,w:26,h:24},
  ]};
  confirmPlan(d);
  return d;
}
function collect(d,prior){return collectParts(d,[],options.maps,"远征配件",prior)}
test("Whole boards carry square, hex and free placements, artwork, template, formulas and independent production",()=>{
  const d=reactive(make());
  const entry=unpackPart(packPart(collect(d)));
  assert.equal(entry.part.tiles.length,4);
  assert.equal(entry.part.tiles[2].baseline,undefined);
  assert.equal(entry.part.tiles[2].sourceId,undefined);
  assert.deepEqual(entry.media,{crest:art});
  assert.equal(entry.part.variables.length,1);
  const dest=reactive(create(7));
  dest.media={shared:art};
  const original=copy(dest);
  const review=previewParts(dest,entry,options);
  assert.deepEqual(copy(dest),original);
  assert.equal(review.replaces,false);
  assert.equal(review.rows.length,4);
  review.commit(dest);
  const out=local(dest),[s,h,m,b]=out.atlas.tiles;
  assert.notEqual(s.id,d.atlas.tiles[0].id);
  assert.equal(s.partLink.item,d.atlas.tiles[0].id);
  assert.equal(out.atlas.grids.square.size,36);
  assert.deepEqual(out.atlas.square,[s.id,"",s.id,"","",""]);
  assert.equal(out.atlas.hex[3],h.id);
  assert.deepEqual(out.atlas.free.objects.map(o=>o.id),[m.id,b.id,m.id]);
  assert.equal(m.templateId,out.templates[0].id);
  assert.notEqual(m.templateId,d.templates[0].id);
  assert.equal(m.layout.layers[3].text,"shared");
  assert.equal(out.templates[0].layout.layers[4].text,"{名望*2}");
  assert.equal(face(out,m).text,"获得 5 点声望。");
  assert.equal(plan(out).loose[2].pending,3);
  assert.equal(plan(out).boards.length,3);
  assert.throws(()=>review.commit(dest));
});
test("Selective reuse freezes values, separates dimensions from artwork and leaves unrelated data unchanged",()=>{
  const d=make(), entry=collectParts(d,[d.atlas.tiles[2].id],[],"营地");
  const dest=create(7), a=dest.atlas=blank(), target=part("token");
  target.title="私有名称";target.text="保留";target.n=7;target.layout.width=44;
  a.tiles=[target];
  const apply=layers=>previewParts(dest,entry,{mode:"apply",layers,targets:[target.id]}).commit(dest);
  apply(["visual"]);
  let m=dest.atlas.tiles[0];
  assert.equal(m.title,"私有名称");assert.equal(m.text,"保留");assert.equal(m.n,7);
  assert.equal(m.layout.width,44);
  assert.equal(m.layout.layers[4].text,"8");
  assert.equal(dest.variables?.length??0,0);
  apply(["content","production"]);
  m=dest.atlas.tiles[0];
  assert.equal(m.text,"获得 5 点声望。");
  assert.equal(m.layout.width,35);
  assert.equal(m.n,3);
  assert.equal(m.partLink,undefined);
  local(dest);
});
test("An update respects local edits, protects placed maps, preserves removed pieces and reuses templates",()=>{
  const d=make(),entry=collect(d),dest=create(7);
  previewParts(dest,entry,options).commit(dest);
  const a=dest.atlas;
  a.free.objects[0].x=83;
  a.tiles[2].n=9;a.tiles[2].title="本地营地";
  d.atlas.free.objects.pop();
  d.atlas.free.objects.pop();
  d.atlas.tiles[2].title="大本营";d.atlas.tiles[2].text="发放 {声望}。";d.atlas.tiles[2].n=2;
  const next=collect(d,entry.part);
  const review=previewParts(dest,next,{...options,mode:"update"});
  assert.equal(review.rows.at(-1).kind,"missing");
  assert.equal(review.replaces,true);
  assert.equal(review.rows[2].changes.filter(c=>c.protect).length,2);
  const before=copy(dest);
  assert.throws(()=>review.commit(dest));
  assert.deepEqual(copy(dest),before);
  previewParts(dest,next,{...options,mode:"update",maps:[]}).commit(dest);
  let m=dest.atlas.tiles[2];
  assert.equal(m.n,9);assert.equal(m.title,"本地营地");
  assert.equal(m.text,"发放 {名望}。");assert.equal(m.partLink.version,2);
  assert.equal(dest.atlas.free.objects[0].x,83);
  assert.equal(dest.templates.length,1);
  assert.equal(dest.atlas.tiles.length,4);
  previewParts(dest,next,{...options,mode:"update",override:[m.partLink.item]}).commit(dest,true);
  assert.equal(dest.atlas.free.objects.length,1);
  assert.equal(dest.atlas.tiles[2].n,2);
  assert.equal(dest.atlas.tiles[2].title,"大本营");
  local(dest);
});
test("Bad input and stale previews cannot overwrite a destination or pollute the library",()=>{
  const e=collect(make());
  for(const damage of [
    x=>x.part.tiles[0].id="constructor",x=>x.part.tiles[0].partLink={},
    x=>x.part.boards.free.objects[0].x=99999,x=>x.part.boards.square[0]="gone",
    x=>x.part.grids.square.cols=1e12,x=>x.part.tiles[2].templateId="gone",
    x=>x.part.templates[0].layout.layers[0].kind="script",x=>x.media.crest="http://example.com"
  ]){
    const corrupt=copy(e);damage(corrupt);
    assert.equal(validPart(corrupt.part,corrupt.media),false);
    assert.equal(validEntries([corrupt]),false);
    assert.throws(()=>unpackPart(JSON.stringify({format:"otgs.part/1",entry:corrupt})));
  }
  const dest=create(7);
  const review=previewParts(dest,e,options);
  dest.atlas=blank();
  dest.atlas.tiles.push(part("stand"));
  const before=copy(dest);
  assert.throws(()=>review.commit(dest));
  assert.deepEqual(copy(dest),before);
  const again=previewParts(dest,e,options);
  e.part.source.title="changed";
  assert.throws(()=>again.commit(dest));
  assert.deepEqual(copy(dest),before);
});
test("Two independent copies deduplicate artwork, keep local quantities and do not duplicate part links",()=>{
  const d=make(),e=collect(d);
  const dest=create(7);
  previewParts(dest,e,options).commit(dest);
  assert.throws(()=>previewParts(dest,e,options));
  previewParts(dest,e,{...options,mode:"copy",maps:[]}).commit(dest);
  assert.equal(dest.atlas.tiles.length,8);
  assert.equal(dest.atlas.tiles[6].partLink,undefined);
  assert.equal(Object.keys(dest.media).length,1);
  assert.equal(dest.templates.length,1);
  assert.equal(collectParts(dest,[dest.atlas.tiles[2].id],[],"副本").part.tiles[0].partLink,undefined);
  local(dest);
});

test("Every physical part type, including dials, screens and boxes, can travel with production settings",()=>{
  const source=create(7), a=source.atlas=blank();
  a.tiles=["terrain","token","panel","stand","dial","stickers","screen","box"].map(kind=>part(kind));
  const entry=unpackPart(packPart(collectParts(source,a.tiles.map(t=>t.id),[],"整盒配件")));
  const dest=create(7);
  previewParts(dest,entry,{mode:"copy",layers:partLayers}).commit(dest);
  const accepted=local(dest);
  assert.deepEqual(accepted.atlas.tiles.map(t=>face(accepted,t)),a.tiles.map(t=>face(source,t)));
  assert.deepEqual(accepted.atlas.tiles.map(t=>t.n),a.tiles.map(t=>t.n));
  assert.deepEqual(accepted.atlas.tiles.map(t=>t.perPlayer),a.tiles.map(t=>t.perPlayer));
});
test("An asset can change a picture under the same source ID without replacing unrelated local media",()=>{
  const d=make(),e=collect(d),dest=create(7);
  previewParts(dest,e,options).commit(dest);
  const before=dest.atlas.tiles[2].layout.layers[3].text;
  const replacement="data:image/png;base64,Yw==";
  d.media.crest=replacement;
  const next=collect(d,e.part);
  previewParts(dest,next,{...options,mode:"update",maps:[]}).commit(dest);
  const after=dest.atlas.tiles[2].layout.layers[3].text;
  assert.notEqual(before,after);
  assert.equal(dest.media[before],art);
  assert.equal(dest.media[after],replacement);
  assert.equal(dest.templates.length,2);
  assert.equal(dest.templates[1].layout.layers[3].text,after);
  local(dest);
});
test("Applying one source to many works only for the same physical family",()=>{
  const d=make(),e=collectParts(d,[d.atlas.tiles[2].id],[],"一款标记"),dest=create(7);
  const a=dest.atlas=blank(),left=part("token"),right=part("token"),panel=part("panel");
  a.tiles=[left,right,panel];
  left.title="左岸";right.title="右岸";
  assert.throws(()=>previewParts(dest,e,{mode:"apply",layers:["visual"],targets:[left.id,panel.id]}));
  previewParts(dest,e,{mode:"apply",layers:["visual"],targets:[left.id,right.id]}).commit(dest);
  const accepted=local(dest).atlas.tiles;
  assert.equal(accepted[0].templateId,accepted[1].templateId);
  assert.equal(accepted[2].templateId,undefined);
  assert.deepEqual(accepted.map(t=>t.title),["左岸","右岸","玩家面板"]);
});
