import test from "node:test";
import assert from "node:assert/strict";
import { cardWindow, proofView, searchCards } from "../src/companionCards.ts";

const rows = Array.from({ length: 483 }, (_, i) => ({
  p: { title: "工坊 " + i, pile: i % 3 ? "行动" : "Warehouse" },
}));

test("All matching cards remain accessible across bounded result pages", () => {
  const hits = searchCards(rows," 工坊   wareHOUSE ");
  assert.equal(hits.length,161);
  const first = cardWindow(rows.length,hits,237);
  assert.equal(first.pages,3);
  assert.equal(first.choices.length,80);
  assert.equal(first.next,240);
  const second = cardWindow(rows.length,hits,first.next);
  assert.equal(second.page,2);
  assert.equal(second.prev,237);
  assert.equal(second.choices[79],477);
  const last = cardWindow(rows.length,hits,480);
  assert.deepEqual(last.choices,[480]);
  assert.equal(last.prev,477);
  assert.equal(last.next,undefined);
});

test("Changing pages preserves the proof, even outside a search result", () => {
  const hits = searchCards(rows,"warehouse");
  const browsed = cardWindow(rows.length,hits,3,2);
  assert.equal(browsed.position,1);
  assert.equal(browsed.shown,false);
  assert.equal(browsed.next,240);
  assert.equal(browsed.prev,477);
  const pinned = cardWindow(rows.length,hits,8,3);
  assert.equal(pinned.position,-1);
  assert.equal(pinned.next,480);
  assert.equal(pinned.prev,480);
  const renamed = cardWindow(rows.length,hits.slice(0,160),480,3);
  assert.equal(renamed.page,2);
  assert.equal(renamed.next,240);
});

test("Search accepts print order, mixed-width text, default groups and no hits", () => {
  assert.equal(searchCards(rows,"  "),undefined);
  assert.deepEqual(searchCards(rows,"＃４８３"),[482]);
  assert.deepEqual(searchCards(rows,"#0"),[]);
  assert.deepEqual(searchCards(rows,"#484"),[]);
  assert.deepEqual(searchCards([{p:{title:""}}],"主牌堆 未命名"),[0]);
  const none = cardWindow(rows.length,searchCards(rows,"missing"),1,3);
  assert.equal(none.count,0);
  assert.deepEqual(none.choices,[]);
  assert.equal(none.next,undefined);
  assert.equal(none.prev,undefined);
  const full = cardWindow(rows.length,undefined,481);
  assert.deepEqual(full.choices,[480,481,482]);
  assert.equal(full.page,7);
  assert.equal(full.prev,480);
  assert.equal(full.next,482);
});

test("Proof preferences belong to the open draft without writing into the document", () => {
  const a={id:"one"}, b={id:"two"};
  const view=proofView(a);
  view.query="工坊";
  view.reverse=true;
  assert.deepEqual(proofView(b),{query:"",reverse:false});
  assert.deepEqual(proofView(a),{query:"工坊",reverse:true});
  assert.deepEqual(a,{id:"one"});
});
