import test from "node:test";
import assert from "node:assert/strict";
import {planCounts,reviewCounts,applyCounts} from "../src/quantityPlan.ts";
const cards=()=>[2,3,4].map((n,i)=>({id:String(i),n,kind:"card"}));
test("Preview is isolated and applying only changes quantities",()=>{
 const a=cards(),p=planCounts(a,1);
 const {from,to}=reviewCounts(a,p);
 assert.deepEqual([from,to],[9,12]);
 assert.deepEqual(a,cards());
 assert.ok(applyCounts(a,p));
 assert.deepEqual(a.map(x=>x.n),[3,4,5]);
 assert.equal(applyCounts(a,p),false);
});
test("Conflicting, missing or newly bound cards prevent partial changes",()=>{
 for(const edit of [a=>a.pop(),a=>a[1].n++,a=>a[2].countLink={formula:"3"}]){
  const a=cards(),p=planCounts(a,-1);
  edit(a);
  const before=structuredClone(a);
  assert.equal(applyCounts(a,p),false);
  assert.deepEqual(a,before);
 }
});
test("Bounds, bindings, notes and invalid increments are protected",()=>{
 const a=cards();
 a[0].n=1;a[1].countLink={formula:"3"};a[2].n=99;
 a.push({id:"x",kind:"note",n:2});
 assert.deepEqual(planCounts(a,-1).rows.map(r=>r.id),["2"]);
 assert.deepEqual(planCounts(a,1).rows.map(r=>r.id),["0"]);
 assert.equal(planCounts(a,0).rows.length,0);
});
