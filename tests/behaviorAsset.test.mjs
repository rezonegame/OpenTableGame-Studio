import test from "node:test";
import assert from "node:assert/strict";
import {reactive} from "vue";
import {create, piece, validateDraft} from "../src/model.ts";
import {expedition} from "../src/expedition.ts";
import {buildIdea, ideaPlan} from "../src/ideaLab.ts";
import {sequence, scenario, simulate, concerns, phase} from "../src/engine.ts";
import {
  behaviorDefaults, collectBehavior, previewBehavior, validBehavior, unpackBehavior,
  packBehavior, describeBehavior, requiredCards, cardDefault,
} from "../src/behaviorAsset.ts";

function market(){
  const d=create(11);
  d.title="港口交易";
  d.sequence=sequence();
  return d;
}
function bridge(){
  return buildIdea(ideaPlan()).draft;
}
const clone=v=>JSON.parse(JSON.stringify(v));
const select=(d,picks=[{stage:0}])=>collectBehavior(d,picks,"试用");
const preview=(d,e,opts={})=>previewBehavior(d,e,{...behaviorDefaults(d,e.behavior),...opts});

test("Save just one action with dependency closure, no hidden history, and target pricing",()=>{
  const d=market();
  d.sequence.run={key:"private",choices:[0],seed:13};
  d.sequence.branches=[{...d.sequence.run,name:"source"}];
  d.sequence.review="source notes";
  const entry=select(d,[{stage:0,actions:[0]}]);
  assert.equal(entry.behavior.script.resources.length,2);
  assert.equal(entry.behavior.script.phases[0].moves.length,1);
  assert.equal(packBehavior(entry).includes("private"),false);
  assert.deepEqual(unpackBehavior(packBehavior(entry)),entry);
  assert.ok(!("branches" in entry.behavior.script) && !("review" in entry.behavior.script));
  assert.match(describeBehavior(entry.behavior)[0].actions[0].detail,/金币 -2/);
  const target=reactive(market());
  target.price=5;
  target.sequence.resources[0].name="体力";
  target.sequence.resources[1].name="木材";
  target.sequence.review="保留";
  target.sequence.run={key:JSON.stringify(scenario(target,target.sequence)),choices:[0],seed:71};
  target.sequence.branches=[{...target.sequence.run,name:"before"}];
  const before=clone(target);
  const plan=preview(target,entry,{resources:target.sequence.resources.slice(0,2).map(r=>r.id),stage:0});
  assert.deepEqual(clone(target),before);
  assert.equal(plan.origin,"0:2");
  assert.match(plan.summary[0].actions[0].detail,/体力 -5，木材 \+1/);
  assert.match(plan.summary[0].actions[0].name,/进货 · 2/);
  assert.ok(plan.warnings.some(v=>v.includes("推演")));
  plan.commit(target);
  const saved=validateDraft(clone(target),true);
  assert.deepEqual(saved.sequence.run,before.sequence.run);
  assert.deepEqual(saved.sequence.branches,before.sequence.branches);
  assert.equal(saved.sequence.review,"保留");
  assert.equal(saved.sequence.resources.length,3);
  assert.equal(saved.sequence.phases[0].moves.length,3);
  assert.equal(simulate(scenario(saved,saved.sequence),42,[2]).slots[0][0],1);
  assert.throws(()=>plan.commit(target),/变化/);
});

test("Noncontiguous selections keep phase order and remap bid dependencies without copying unrelated resources",()=>{
  const d=market(), s=d.sequence;
  const bid=phase("暗拍");
  bid.bid={pay:s.resources[0].id,reward:s.resources[2].id,max:4,amount:1,lower:false};
  s.phases.push(bid);
  const e=select(d,[{stage:2},{stage:0,actions:[1]}]);
  assert.deepEqual(e.behavior.script.phases.map(p=>p.name),["行动","暗拍"]);
  assert.deepEqual(e.behavior.script.resources.map(r=>r.name),["金币","声望"]);
  const to=create(11);
  assert.throws(()=>preview(to,e,{stage:0}),/普通阶段/);
  preview(to,e).commit(to);
  assert.notEqual(to.sequence.resources[0].id,s.resources[0].id);
  assert.equal(to.sequence.phases[1].bid.pay,to.sequence.resources[0].id);
  assert.equal(to.sequence.phases[1].bid.reward,to.sequence.resources[1].id);
  assert.deepEqual(concerns(scenario(to,to.sequence)),[]);
});

test("Playable bridge on placeholder deck keeps hand setup, triggers, floors and recycling",()=>{
  const from=bridge(), s=from.sequence;
  s.triggers=[{card:from.items[0].id,id:s.resources[0].id,delta:1}];
  const entry=select(from);
  assert.equal(entry.behavior.decks.length,1);
  assert.equal(entry.behavior.decks[0].cards.length,3);
  const to=create(11);
  const p=preview(to,entry);
  assert.equal(p.added.cards,3);
  assert.equal(to.setup.profiles[0].hand,undefined);
  assert.ok(p.rules.some(r=>r.includes("加固")));
  p.commit(to);
  const valid=validateDraft(clone(to),true), current=scenario(valid,valid.sequence);
  assert.equal(current.hand.pile,"行动牌");
  assert.equal(valid.setup.profiles[1].hand,undefined);
  assert.equal(valid.items.reduce((a,c)=>a+c.n,0),18);
  assert.ok(valid.items.every(c=>!c.layout && c.kind==="card"));
  assert.deepEqual(current.recycle,["行动牌"]);
  assert.equal(current.triggers[0].card,valid.items[0].id);
  assert.notEqual(current.triggers[0].card,from.items[0].id);
  assert.equal(current.floors[0].id,current.resources[0].id);
  const result=simulate(current,95,[2]);
  assert.equal(result.invalid,false);
  assert.equal(result.slots[0][0],3);
  assert.equal(result.scores[0],4);
});

test("Explicit card mapping can change card identity but never discards original cards or their art",()=>{
  const from=bridge(), to=bridge();
  const entry=select(from);
  const cards=to.items.filter(c=>c.kind==="card");
  cards[0].title="新加固";
  for (const c of cards)c.pile="新牌库";
  to.setup.profiles[0].hand.pile="新牌库";
  for (const move of to.sequence.phases[0].moves) if(move.draw)move.draw="新牌库";
  to.sequence.recycle=["新牌库"];
  const map=behaviorDefaults(to,entry.behavior);
  assert.equal(map.extras,false);
  assert.equal(map.decks[0],"新牌库");
  assert.equal(map.cards[0],"");
  assert.throws(()=>preview(to,entry,map),/选择本稿可用/);
  map.cards[0]=cards[1].id;
  assert.throws(()=>preview(to,entry,map),/共用同一张/);
  map.cards[0]=cards[0].id;
  const before=clone(to.items);
  preview(to,entry,map).commit(to);
  assert.deepEqual(clone(to.items),before);
  assert.equal(to.sequence.phases[1].moves[0].play,cards[0].id);
  assert.equal(to.sequence.phases[1].moves[0].draw,"新牌库");
  assert.equal(to.sequence.floors.length,1);
  assert.deepEqual(concerns(scenario(to,to.sequence)),[]);
});

test("Block incomplete decks, wrong resource scope, merged identities, stale previews and invalid source",()=>{
  const to=market(), e=select(bridge());
  const first=to.sequence.resources[0].id;
  assert.throws(()=>preview(to,e,{resources:[first,""]}),/相同归属/);
  const simple=select(market());
  assert.throws(()=>preview(to,simple,{resources:[first,first]}),/合并/);
  const plan=preview(to,e);
  to.price++;
  const before=clone(to);
  assert.throws(()=>plan.commit(to),/变化/);
  assert.deepEqual(clone(to),before);
  const next=preview(to,e);
  e.behavior.script.phases[0].name="changed";
  assert.throws(()=>next.commit(to),/变化/);
  assert.deepEqual(clone(to),before);
  const many=create(11);
  many.setup.profiles[0].players=8;
  assert.throws(()=>preview(many,e),/起手|手牌不足/);
  const bad=market();
  bad.sequence.phases[0].moves[0].effects[0].id="missing";
  assert.throws(()=>select(bad),/依赖|资源/);
});

test("Reject malformed behavior JSON and unrecognized executable or trace fields",()=>{
  const entry=select(bridge());
  for (const corrupt of [
    b=>b.source=null, b=>b.script.run={}, b=>b.script.phases[0].moves[0].code="noop",
    b=>b.decks[0].cards[0].n=100, b=>b.decks[0].cards[0].id=b.decks[0].cards[1].id,
    b=>b.script.phases[0].moves[0].effects[0].id="missing",
    b=>b.script.phases[0].moves[0].play="missing", b=>b.script.hand.limit=-3,
    b=>b.script.phases=[], b=>b.script=null, b=>b.decks.push(null), b=>b.id="__proto__",
  ]){
    const copy=clone(entry);
    corrupt(copy.behavior);
    assert.equal(validBehavior(copy.behavior,{}),false);
    assert.throws(()=>unpackBehavior(JSON.stringify({format:"otgs.behavior/1",entry:copy})));
  }
  assert.throws(()=>packBehavior({...entry,media:{extra:"private"}}));
  assert.equal(cardDefault(requiredCards(entry.behavior)[0],[{p:piece("加固"),total:1},{p:piece("加固"),total:1}]),"");
});

test("Turning off global triggers also omits their private resource dependencies",()=>{
  const game=market(), extra=game.sequence.resources[2];
  const card=piece("晨市","card");
  card.pile="事件";
  game.items.push(card);
  game.sequence.phases[0].moves[0].draw="事件";
  game.sequence.triggers=[{id:extra.id,card:card.id,delta:1}];
  const entry=select(game);
  assert.equal(entry.behavior.script.resources.length,3);
  const to=create(11);
  preview(to,entry,{extras:false}).commit(to);
  assert.equal(to.sequence.resources.length,2);
  assert.equal(to.sequence.triggers,undefined);
});

test("Snowline expedition preserves active-profile deck counts and executable results across a standalone transfer",()=>{
  const from=expedition();
  const asset=collectBehavior(from,[{stage:2},{stage:0},{stage:1}],"雪线三阶段");
  assert.deepEqual(asset.behavior.decks.map(d=>[d.name,d.cards.reduce((n,c)=>n+c.n,0)]),[["天气",5],["路标",10]]);
  const to=create(11);
  preview(to,unpackBehavior(packBehavior(asset))).commit(to);
  assert.equal(to.items.length,5);
  assert.equal(to.sequence.goal,9);
  assert.equal(to.sequence.rounds,5);
  assert.equal(to.sequence.phases[0].once,true);
  assert.deepEqual(to.sequence.phases.map(p=>p.name),["天气","整备","登山"]);
  const sample=d=>simulate(scenario(d,d.sequence),55,[0,0,1,0,1,0]);
  const a=sample(from), b=sample(to);
  assert.equal(b.invalid,false);
  assert.deepEqual(a.slots,b.slots);
  assert.deepEqual(a.scores,b.scores);
  assert.deepEqual(a.log,b.log);
});

test("A partial mandatory stage with no affordable action flags an opening risk",()=>{
  const d=market();
  d.sequence.phases[0].required=true;
  const e=select(d,[{stage:0,actions:[0]}]);
  const to=create(11);
  to.price=9;
  const plan=preview(to,e);
  assert.ok(plan.warnings.some(w=>w.includes("无合法行动")));
  assert.equal(to.sequence,undefined);
});
