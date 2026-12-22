import test from "node:test";
import assert from "node:assert/strict";
import {create,piece} from "../src/model.ts";
import {collectCard,insertCard,cardChanges,applyCardUpdate} from "../src/cardAsset.ts";
import {validEntries,packCard,unpackCard} from "../src/asset.ts";
import {personal,parseArchive,restorePlan} from "../src/archive.ts";

function sample() {
  const original=create(1);
  original.items=[piece("风雪","card",50,50,"支付 {价格} 枚金币。")];
  const first=collectCard(original,original.items[0]);
  const expansion=create(8);
  const linked=insertCard(expansion,first,true);
  linked.n=7;
  original.items[0].n=3;
  original.items[0].text="损失 1 份补给。";
  const next=collectCard(original,original.items[0],first.card);
  return {original,expansion,first,next};
}
const personalWith=library=>personal([],library,null,[],null);
test("Single card export is standalone, versioned and validated before writing",()=>{
  const {first}=sample();
  assert.deepEqual(unpackCard(packCard(first)),first);
  for(const malformed of [{format:"otgs.card/2",entry:first},
    {format:"otgs.card/1",entry:{...first,card:{...first.card,version:0}}},
    {format:"otgs.card/1",entry:{...first,media:{icon:"file:///private"}}},
    {format:"otgs.card/1",entry:{...first,template:{}}}])
    assert.throws(()=>unpackCard(JSON.stringify(malformed)));
  assert.equal(validEntries([first,first]),false);
});
test("Conflicting collections fork the incoming source, linked cards and locked history together",()=>{
  const {original,expansion,first,next}=sample();
  const archive=parseArchive(JSON.stringify({format:"otgs.archive/1",created:500,personal:personalWith([next]),rows:[
    {doc:original,history:[]},
    {doc:expansion,history:[{label:"初稿",at:100,locked:true,data:JSON.stringify(expansion)}]},
  ]}));
  const plan=restorePlan(archive,personalWith([first]),false);
  const [existing,restored]=plan.next.library;
  const target=plan.rows[1].doc;
  assert.deepEqual(existing,first);
  assert.notEqual(restored.card.id,existing.card.id);
  assert.equal(restored.card.source.doc,plan.rows[0].doc.id);
  assert.equal(restored.card.source.item,plan.rows[0].doc.items[0].id);
  assert.equal(target.items[0].assetLink.id,restored.card.id);
  assert.equal(JSON.parse(plan.rows[1].history[0].data).items[0].assetLink.id,restored.card.id);
  const accepted=cardChanges(target,target.items[0],restored).filter(r=>r.changed&&!r.edited).map(r=>r.key);
  assert.deepEqual(accepted,["text"]);
  applyCardUpdate(target,target.items[0],restored,accepted);
  assert.equal(target.items[0].text,"损失 1 份补给。");
  assert.equal(target.items[0].n,7);
  assert.equal(expansion.items[0].assetLink.id,first.card.id);
  assert.equal(archive.personal.library[0].card.id,first.card.id);
});
