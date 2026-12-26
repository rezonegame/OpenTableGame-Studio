import test from "node:test";
import assert from "node:assert/strict";
import { unzipSync,strFromU8 } from "fflate";
import { deliveryZip } from "../src/deliveryZip.ts";
import { delivery } from "../src/familyDelivery.ts";
import { harborFamily } from "../src/family.ts";
import { preview } from "../src/familyPreview.ts";

function sample(){
  const all=harborFamily();
  const [base,storm]=all;
  const selected={selected:[storm.family.key],current:false,choices:{}};
  const target=preview(base,all,selected).draft;
  target.title="../风暴季";
  target.plays=[{notes:"私人笔记"}];
  const plan=delivery(target,base);
  for(const lot of plan.lots)lot.render=async()=>new TextEncoder().encode("%PDF-test");
  return plan;
}

test("Delivery archive only includes final batches and matching quantities, with safe filenames",async()=>{
  const plan=sample();
  const calls=[];
  const contents=unzipSync(await deliveryZip(plan,n=>calls.push(n)));
  assert.deepEqual(calls,[0,1]);
  assert.deepEqual(Object.keys(contents),["delivery.md","delivery.json","print/001-card.pdf"]);
  const manifest=strFromU8(contents["delivery.json"]);
  assert.ok(!manifest.includes("私人笔记"));
  assert.ok(!manifest.includes("\"render\""));
  const info=JSON.parse(manifest);
  assert.equal(info.format,"otgs.delivery/1");
  assert.equal(info.totals.print,5);
  assert.equal(info.lots[0].count,5);
  assert.equal(strFromU8(contents[info.lots[0].file]),"%PDF-test");
  assert.ok(strFromU8(contents["delivery.md"]).includes(info.lots[0].file));
});
test("A cancelled or failed batch does not produce a partial print handoff",async()=>{
  const plan=sample();
  await assert.rejects(deliveryZip(plan,()=>{throw Error("cancel")}),/cancel/);
  plan.lots[0].render=async()=>new Uint8Array();
  await assert.rejects(deliveryZip(plan),/无法生成/);
});
test("No press changes deliver the packing list without empty PDFs",async()=>{
  const [base]=harborFamily();
  const plan=delivery(base,base);
  const contents=unzipSync(await deliveryZip(plan));
  assert.equal(plan.lots.length,0);
  assert.deepEqual(Object.keys(contents),["delivery.md","delivery.json"]);
  assert.ok(strFromU8(contents["delivery.md"]).includes("无需打印"));
});
