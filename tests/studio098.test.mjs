import test from "node:test";
import assert from "node:assert/strict";
import {defaults,compensate,slot,sheetGrid,selectPages} from "../src/press.ts";
import {pages} from "../src/atlas.ts";
import {create, imported} from "../src/model.ts";
import {catalog,empty,find,checklist} from "../src/resources.ts";
test("back corrections use front-view axes for both flips and survive JSON",()=>{
  for(const flip of ["long","short"]){
    const d=create(1);
    d.press={...defaults(),flip,offset:{flip,x:1.5,y:-2}};
    const grid=sheetGrid(63,88,d.press);
    for(let i=0;i<grid.per;i++){
      const front=slot(grid,i);
      const back=compensate(slot(grid,i,flip),d.press);
      const x=flip==="long"?210-grid.w-back.x:back.x;
      const y=flip==="short"?297-grid.h-back.y:back.y;
      assert.equal(x+1.5,front.x);
      assert.equal(y-2,front.y);
    }
    assert.deepEqual(imported(JSON.stringify(d)).press,d.press);
    const point={x:23,y:42};
    assert.deepEqual(compensate(point,{...d.press,flip:"single"}),point);
    d.press.offset.x=3.1;
    assert.throws(()=>imported(JSON.stringify(d)));
  }
});
test("map page ranges preserve page order and reject invalid selections",()=>{
  const sheets=pages(580,480);
  assert.deepEqual(selectPages(" 5， 2-4,2,1 ",sheets.length),[0,1,2,3,4]);
  for(const value of ["","0","1,","-1","2-1","1-99999999","1.5"])
    assert.throws(()=>selectPages(value,sheets.length));
  for(const s of sheets){
    const i=s.row*s.nx+s.col;
    if(s.col)assert.ok(Math.abs(sheets[i-1].x+s.w-s.x-6)<1e-7);
    if(s.row)assert.ok(Math.abs(sheets[i-s.nx].y+s.h-s.y-6)<1e-7);
  }
});
test("offline worksheets keep source IDs and use complete steps",()=>{
  const all=catalog(empty());
  const cards=find(all,"纸样","制作","core");
  assert.equal(cards.length,6);
  const text=checklist(cards);
  assert.equal(text.match(/- \[ \]/g).length,18);
  assert.ok(text.includes("core/duplex"));
  assert.ok(text.includes("core/seams"));
  assert.equal(new Set(all.map(x=>x.key)).size,50);
});