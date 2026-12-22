import test from "node:test";
import assert from "node:assert/strict";
import { create, imported, piece, resolved } from "../src/model.ts";
import { concerns, dealSummary, scenario, sequence } from "../src/engine.ts";
import { currentSetup, openingHand, selectProfile, validateSetup } from "../src/setup.ts";
import { cardRule, rulePatch } from "../src/handoff.ts";

function game(){
 const d=create(11);
 d.sequence=sequence();
 d.items=[{...piece("雪地工程师","card"),n:12,text:"支付 {价格} 枚齿轮"}];
 d.sequence.hand={pile:"主牌堆",start:2,limit:5};
 return d;
}
test("Legacy defaults, independent hand sizes and explicit opt-out survive JSON",()=>{
 const d=game();
 const profile=currentSetup(d);
 assert.equal(openingHand(d).start,2);
 profile.hand={...openingHand(d),start:3};
 assert.equal(dealSummary(d).remaining,6);
 assert.equal(scenario(d,d.sequence).hand.start,3);
 selectProfile(d,1);
 assert.equal(openingHand(d).start,2);
 currentSetup(d).hand=null;
 const copy=imported(JSON.stringify(d));
 assert.equal(scenario(copy,copy.sequence).hand,undefined);
 selectProfile(copy,0);
 assert.equal(dealSummary(copy).remaining,6);
 assert.equal(copy.sequence.hand.start,2);
});
test("Local quantities and unavailable piles block invalid starting hands",()=>{
 const d=game(),p=currentSetup(d);
 p.cards[d.items[0].id]=3;
 assert.equal(dealSummary(d).remaining,-1);
 assert.ok(concerns(scenario(d,d.sequence)).some(t=>t.includes("开局手牌不足")));
 p.hand={pile:"不存在",start:2,limit:5};
 assert.match(dealSummary(d).issue,/找不到/);
 p.hand={pile:"主牌堆",start:31,limit:4};
 assert.equal(validateSetup(d.setup),false);
 assert.throws(()=>imported(JSON.stringify(d)));
});
test("Live chapter follows hand changes while copied card text stays literal",()=>{
 const d=game();
 d.price=7;
 d.items[0].title="[[流程]]";
 const body=cardRule(d,d.items[0]);
 assert.match(body,/7/);
 assert.ok(!body.includes("[["));
 d.chapters=[{name:"准备",body,players:0}];
 Object.assign(d,rulePatch(d,0,"[[流程]]"));
 const result=resolved(d);
 currentSetup(d).hand={pile:"主牌堆",start:3,limit:5};
 d.price=4;
 assert.notEqual(resolved(d),result);
 assert.ok(resolved(d).includes(body));
});
