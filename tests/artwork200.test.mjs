import test from "node:test";
import assert from "node:assert/strict";
import {create,manifest} from "../src/model.ts";
import {initialLayout, layer} from "../src/layout.ts";
import {legacyCardStock,confirmLegacyCard,snapshot,complete} from "../src/production.ts";

function oldCard(){
  const d=create(1),p=d.items[0];
  p.n=4;
  p.layout=initialLayout();
  p.layout.layers.unshift(layer("image","art"));
  d.media={art:"data:image/png;base64,YWJj"};
  const [layout]=JSON.parse(manifest(d)[0].key);
  d.made[p.id]={key:JSON.stringify(layout),n:2};
  return d;
}
test("Legacy art reuse needs a manual check, keeps the old run and handles later image replacement",()=>{
  const d=oldCard();
  const row=manifest(d)[0];
  assert.equal(row.n,4);
  assert.deepEqual(legacyCardStock(d,row),{count:2,waiting:false});
  const run=snapshot(d,"made",true);
  d.runs=[run];
  assert.equal(legacyCardStock(d,row).waiting,true);
  assert.equal(confirmLegacyCard(d,row),false);
  run.archive=true;
  const history=JSON.stringify(d.runs);
  assert.equal(confirmLegacyCard(d,row),true);
  assert.equal(manifest(d)[0].n,2);
  assert.equal(JSON.stringify(d.runs),history);
  assert.equal(confirmLegacyCard(d,row),false);
  d.media.art="data:image/png;base64,YWJk";
  assert.equal(manifest(d)[0].n,4);
  assert.equal(legacyCardStock(d,manifest(d)[0]),undefined);
  const fresh=snapshot(d,"made",true);
  d.runs.unshift(fresh);
  complete(d,fresh);
  assert.equal(manifest(d)[0].n,0);
});
test("Legacy comparison is unavailable for changed layouts and discarded cards",()=>{
  const d=oldCard(),row=manifest(d)[0];
  d.items[0].layout.width+=2;
  assert.equal(legacyCardStock(d,manifest(d)[0]),undefined);
  assert.equal(confirmLegacyCard(d,row),false);
  d.items.shift();
  assert.equal(confirmLegacyCard(d,row),false);
});
