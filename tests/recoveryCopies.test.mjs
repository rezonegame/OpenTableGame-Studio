import test from "node:test";
import assert from "node:assert/strict";
import { create, piece } from "../src/model.ts";
import { recoveryCopies } from "../src/recoveryCopies.ts";
import { editorContext, carryContext, releaseContext } from "../src/editorContext.ts";

test("Both types of journal recover into independent projects and preserve internal links", () => {
  const a = create(8), b = create(1), c=create(2);
  const p = {id:crypto.randomUUID(),name:"冰海"};
  a.project=b.project=p;
  a.items=[piece("天气","card")];
  b.items=[piece("雾","card")];
  b.items[0].reference={doc:a.id,item:a.items[0].id,title:"天气",text:""};
  const raw=[a,b,c].map(d=>JSON.stringify(d));
  for(const journal of [raw,raw.map(data=>({id:JSON.parse(data).id,data}))]){
    const [x,y,z] = recoveryCopies(journal);
    assert.notEqual(x.id,a.id);
    assert.notEqual(x.project.id,p.id);
    assert.equal(y.project.id,x.project.id);
    assert.equal(y.items[0].reference.doc,x.id);
    assert.equal(z.project,undefined);
    assert.match(z.title,/恢复副本$/);
  }
  assert.equal(b.items[0].reference.doc,a.id);
});
test("Malformed or inconsistent recovery rows cannot give a partial import", () => {
  const a=JSON.stringify(create(8)),b=JSON.stringify(create(1));
  for(const invalid of [[a],[a,a],[a,'{'],[a,{}],null,[a,JSON.stringify({version:3})],
      [{id:"wrong",data:a},{id:JSON.parse(b).id,data:b}]]){
    assert.throws(()=>recoveryCopies(invalid));
  }
});
test("Editor positions follow undo in the same tab only",()=>{
  const a=create(8), b=create(8), restored=structuredClone(a);
  editorContext(a).batch={page:17,filter:"天气",ids:[]};
  carryContext(a,restored);
  carryContext(a,b);
  assert.equal(editorContext(restored).batch.page,17);
  assert.equal(editorContext(b).batch,undefined);
  releaseContext(restored);
  assert.equal(editorContext(restored).batch,undefined);
});
