import test from "node:test";
import assert from "node:assert/strict";
import {create,piece,manifest,tools,imported} from "../src/model.ts";
import {nextTools,guides} from "../src/guide.ts";
import {cardLots,snapshot,restrictRun,complete} from "../src/production.ts";

test("All editors have introductory steps and a reachable different next tool",()=>{
  assert.equal(nextTools.length,12);
  assert.equal(nextTools.length,tools.length);
  for(const [i,[t,label]] of nextTools.entries()){
    assert.ok(label && tools[t] && i!==t && guides[i].length===4);
  }
});
test("Large card lots cover each variant once, preserve order and confirm independently",()=>{
  const d=create(1);
  d.items=Array.from({length:2005},(_,i)=>({...piece("货物"+i,"card"),n:2}));
  const rows=manifest(d);
  const lots=cardLots(rows,false);
  assert.equal(lots.length,21);
  assert.deepEqual(lots.flatMap(l=>[...l.counts.keys()]),d.items.map(p=>p.id));
  assert.ok(lots.every(l=>l.counts.size<=96 && l.total<=1200));
  const run=snapshot(d,"made",false);
  restrictRun(run,lots.at(-1));
  assert.equal(run.rows.length,85);
  d.runs=[run];
  complete(d,run);
  assert.equal(manifest(d).reduce((sum,r)=>sum+r.n,0),3840);
  assert.equal(cardLots(manifest(d),true).length,20);
  assert.equal(imported(JSON.stringify(d)).runs[0].lot,"全部第 21 批");
});
test("Limit by printed quantity and reject stale lot previews",()=>{
  const d=create(1);
  d.items=Array.from({length:26},(_,i)=>({...piece("卡"+i,"card"),n:99}));
  const lots=cardLots(manifest(d),false);
  assert.deepEqual(lots.map(l=>l.total),[1188,1188,198]);
  d.items[0].n=7;
  assert.throws(()=>restrictRun(snapshot(d,"made",false),lots[0]));
  const huge={...manifest(d)[0],n:1400,total:1400};
  const [lot]=cardLots([huge],true);
  assert.equal(lot.total,1200);
  assert.ok(lot.partial);
  const run=snapshot(d,"made",true);
  Object.assign(run.rows[0],{n:1500,printed:1400});
  restrictRun(run,lot);
  assert.equal(run.rows[0].n,1300);
  assert.equal(run.rows[0].printed,1200);
});