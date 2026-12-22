import test from "node:test";
import assert from "node:assert/strict";
import { create, imported, validateDraft } from "../src/model.ts";
import { blank, tile, part, plan, placedCounts, looseCount } from "../src/atlas.ts";
import { snapshot, complete } from "../src/production.ts";

function game(){
 const d=create(6), a=d.atlas=blank();
 const ice=tile("square"), panel=part("panel");
 ice.n=0;
 a.tiles.push(ice,panel);
 a.square[1]=a.square[9]=ice.id;
 a.free={width:320,height:240,objects:[{id:panel.id,x:0,y:0,w:100,h:50}]};
 return {d,a,ice,panel};
}

test("Placed terrain does not inflate loose demand, and player panels follow production scope",()=>{
 const {d,a,ice,panel}=game();
 assert.equal(placedCounts(a.square).get(ice.id),2);
 assert.equal(placedCounts(a.square).size,1);
 for(const [mode,panels,maps] of [["single",2,1],["box",4,1],["multi",8,3]]){
   d.setup.mode=mode;
   const p=plan(d);
   assert.equal(looseCount(d,ice),0);
   assert.equal(looseCount(d,panel),panels);
   assert.deepEqual(p.loose.map(r=>r.total),[0,panels]);
   assert.deepEqual(p.boards.map(r=>r.total),[maps,maps]);
   assert.equal(p.boards[1].pages.length,2);
 }
});
test("Export is pending until confirmed and later edits reprint only affected parts",()=>{
 const {d,a,panel}=game();
 const r=snapshot(d,"tileMade",false);
 d.runs=[r];
 assert.equal(plan(d).loose[1].pending,2);
 complete(d,r);
 assert.ok(plan(validateDraft(JSON.parse(JSON.stringify(d)),true)).rows.every(r=>!r.pending));
 const copy=imported(JSON.stringify(d));
 assert.ok(copy.runs[0].archive);
 assert.equal(plan(copy).loose[1].pending,2);
 panel.n=2;
 assert.deepEqual(snapshot(d,"tileMade",true).rows.map(r=>r.printed),[2]);
 a.square[1]="";
 assert.deepEqual(plan(d).boards.map(b=>b.pending),[1,0]);
 panel.title="工程师";
 assert.deepEqual(plan(d).rows.map(r=>r.pending),[0,4,1,1]);
});
