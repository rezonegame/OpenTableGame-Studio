import test from "node:test";
import assert from "node:assert/strict";
import {create,manifest,piece,validateDraft} from "../src/model.ts";
import {cardJobs,profileView} from "../src/printVariants.ts";
import {complete,snapshot,adopt,partial,canRecount,recount,cardLots,restrictRun} from "../src/production.ts";
import {blank,tile,plan} from "../src/atlas.ts";
import {supply,tokenPlan} from "../src/setup.ts";

function game(){
 const d=create(11);
 d.items=[{...piece("领航","card"),n:7},{...piece("援助","card"),n:4}];
 return d;
}
const remaining=d=>manifest(d).map(r=>r.n);
function issue(d,kind="made",only=false){
 const r=snapshot(d,kind,only);
 (d.runs??=[]).unshift(r);
 return r;
}
function reload(d){return validateDraft(JSON.parse(JSON.stringify(d)),true)}

test("Partial shipment cannot overstate the tally after restoration or adoption",()=>{
 const d=game(),[a,b]=d.items;
 const r=issue(d);
 complete(d,r,new Map([[a.id,3],[b.id,0]]));
 assert.ok(partial(r));
 assert.deepEqual(remaining(d),[4,4]);
 assert.deepEqual(r.rows.map(row=>row.printed),[7,4]);
 const reopened=reload(d);
 assert.deepEqual(remaining(reopened),[4,4]);
 complete(d,issue(d,"made",true));
 assert.deepEqual(remaining(d),[0,0]);
 adopt(d,r);
 assert.deepEqual(remaining(d),[4,0]);
});

test("Count errors are atomic and a zero receipt cannot block an older valid shipment",()=>{
 const d=game(),[a,b]=d.items;
 const old=issue(d),r=issue(d);
 for(const n of [-1,NaN,5,1.5]){
   assert.throws(()=>complete(d,r,new Map([[a.id,1],[b.id,n]])),/整数/);
   assert.equal(r.done,undefined);
   assert.equal(r.rows[0].received,undefined);
   assert.deepEqual(d.made,{});
 }
 assert.throws(()=>complete(d,r,new Map([[a.id,0],[b.id,0]])),/作废/);
 complete(d,r,new Map([[a.id,0],[b.id,2]]));
 complete(d,old);
 assert.deepEqual(remaining(d),[0,2]);
 assert.throws(()=>reload({...d,runs:[{...r,rows:[{...r.rows[0],received:99}]}]}));
});

test("Recount loses only the specified pieces, a later run protects all its own revised rows",()=>{
 const d=game(),a=d.items[0],r=issue(d);
 complete(d,r);
 assert.ok(canRecount(d,r));
 assert.throws(()=>recount(d,r,new Map([[a.id,8]])));
 recount(d,r,new Map([[a.id,4]]));
 assert.deepEqual(remaining(d),[3,0]);
 const patch=issue(d,"made",true);
 complete(d,patch,new Map([[a.id,2]]));
 assert.deepEqual(remaining(d),[1,0]);
 assert.throws(()=>recount(d,r,new Map([[a.id,0]])),/基准/);
 a.text="修改版";
 assert.deepEqual(remaining(d),[7,0]);
 const late=issue(d);
 a.text="第三版";
 complete(d,late,new Map([[a.id,3]]));
 assert.deepEqual(remaining(reload(d)),[7,0]);
});

test("Missing tokens and map sheets do not disturb completed cards or each other",()=>{
 const d=game(),a=d.atlas=blank(),t=tile("square");
 a.tiles.push(t);a.square[0]=t.id;
 d.setup.supplies.push({...supply("船"),per:2,print:true});
 const cards=issue(d),tokens=issue(d,"tokenMade"),maps=issue(d,"tileMade");
 complete(d,cards);
 complete(d,tokens,new Map([[d.setup.supplies[1].id,1]]));
 complete(d,maps);
 recount(d,maps,new Map([["map/square",0]]));
 const copy=reload(d);
 assert.deepEqual(remaining(copy),[0,0]);
 assert.equal(tokenPlan(copy)[1].pending,3);
 assert.deepEqual(plan(copy).rows.map(r=>r.pending),[0,1]);
});

test("Mixed player-count faces resume a partially received split batch at the correct copy",()=>{
 const d=game(),[a]=d.items;
 d.items=[a];a.n=99;a.text="{人数} 人";d.setup.mode="multi";
 d.setup.profiles.forEach(p=>p.tables=10);
 const r=issue(d);
 restrictRun(r,cardLots(manifest(d),false)[0]);
 complete(d,r,new Map([[a.id,1000]]));
 const copy=reload(d);
 assert.deepEqual(cardJobs(copy,true).map(j=>[j.profile,j.copies]),[[1,980]]);
 const r2=issue(copy,"made",true);
 complete(copy,r2,new Map([[a.id,200]]));
 assert.deepEqual(cardJobs(copy,true).map(j=>[j.profile,j.copies]),[[1,780]]);
});

test("A selected proof does not mutate the production configuration or receipt history",()=>{
 const d=game();
 d.setup.mode="multi";d.items[0].text="{人数}";
 complete(d,issue(d));
 const before=structuredClone(d);
 const proof=profileView(d,1);
 assert.deepEqual(cardJobs(proof,false,true).map(j=>[j.profile,j.copies]),[[1,7],[1,4]]);
 assert.deepEqual(before,d);
});
