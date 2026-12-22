import type { Draft, Piece } from "./model.ts";
import { currentSetup, openingHand, startCoins, type OpeningHand } from "./setup.ts";
import {
  bidText, concerns, effectText, floorText, scenario, simulate, stacks, validSequence,
  type Phase, type Sequence,
} from "./engine.ts";

// A behavior is a portable, declarative slice of the existing rules language.
// Never serialize the source game, its play history, private hand or card art.
type Card = { id: string; name: string; n: number };
type Deck = { name: string; cards: Card[] };
export type BehaviorAsset = {
  id: string;
  source: { doc: string; title: string; price: number; coins: number; players: number };
  script: Omit<Sequence,"review"|"run"|"branches">;
  decks: Deck[];
};
export type BehaviorEntry = { name: string; media: Record<string,string>; behavior: BehaviorAsset };
export type PhasePick = { stage: number; actions?: number[] };
export type BehaviorMapping = {
  // Empty resource or deck targets mean "create locally".
  resources: string[];
  decks: string[];
  cards: string[];
  extras: boolean;
  stage: number;
};

const copy = <T>(value:T):T => JSON.parse(JSON.stringify(value));
const text = (v:unknown) => typeof v==="string" && !!v.trim();
const id = (v:unknown) => text(v) && !(String(v) in Object.prototype);
const int = (v:number,max=9999) => Number.isSafeInteger(v) && v>=1 && v<=max;
const fields = (v:unknown,keys:string[]) => !!v && typeof v==="object" && !Array.isArray(v) &&
  Object.keys(v).every(k=>keys.includes(k));

function dependencies(s:BehaviorAsset["script"]) {
  const resources = new Set<string>(), cards = new Set<string>(), decks = new Set<string>();
  for (const stage of s.phases) {
    if (stage.bid) {
      resources.add(stage.bid.pay);
      resources.add(stage.bid.reward);
    }
    for (const m of stage.moves) {
      if (m.play) cards.add(m.play);
      if (m.draw) decks.add(m.draw);
      for (const e of m.effects) resources.add(e.id);
    }
  }
  if (s.hand && cards.size) decks.add(s.hand.pile);
  for (const t of s.triggers ?? []) resources.add(t.id);
  return {resources,cards,decks};
}

// Validate both field types and graph closure before exposing imported data to the editor.
export function validBehavior(value:unknown,media:Record<string,string>):value is BehaviorAsset {
  const b=value as BehaviorAsset;
  if (!fields(media,[]) || !fields(b,["id","source","script","decks"]) || !id(b.id) ||
      !fields(b.source,["doc","title","price","coins","players"]) ||
      !id(b.source.doc) || typeof b.source.title!=="string" ||
      !int(b.source.price) || !int(b.source.coins) || !int(b.source.players,99)) return false;
  const s=b.script;
  if (!fields(s,["rounds","rotate","goal","phases","resources","hand","triggers","recycle","floors"]) ||
      !validSequence(s) || !s.phases.length || !Array.isArray(b.decks)) return false;
  if ((s.hand && !fields(s.hand,["pile","start","limit"])) ||
      s.triggers?.some(t=>!fields(t,["card","id","delta"])) ||
      s.floors?.some(f=>!fields(f,["id","min","immediate"])) ||
      s.resources.some(r=>!fields(r,["id","name","start","weight","limit","shared","coins"]) || !id(r.id)) ||
      s.phases.some(p=>!fields(p,["name","once","moves","bid","required"]) ||
        (p.bid && !fields(p.bid,["pay","reward","amount","lower","max"])) ||
        (!p.bid && !p.moves.length) ||
        p.moves.some(m=>!fields(m,["name","draw","play","amount","effects"]) ||
          m.effects.some(e=>!fields(e,["id","min","delta","price"]))))) return false;
  const need=dependencies(s);
  const names=new Set<string>(), cards=new Set<string>();
  for (const deck of b.decks) {
    if (!fields(deck,["name","cards"]) || !text(deck.name) || names.has(deck.name) ||
        !need.decks.has(deck.name) || !Array.isArray(deck.cards) || !deck.cards.length) return false;
    names.add(deck.name);
    for (const c of deck.cards) {
      if (!fields(c,["id","name","n"]) || !id(c.id) || cards.has(c.id) ||
          typeof c.name!=="string" || !int(c.n,99)) return false;
      cards.add(c.id);
    }
  }
  if (need.decks.size!==names.size || (s.hand && !names.has(s.hand.pile)) ||
      s.recycle?.some(n=>!names.has(n)) ||
      s.resources.some(r=>!need.resources.has(r.id))) return false;
  // Reuse the live engine's semantics for required moves, caps, bids, triggers and hand size.
  return !concerns(sourceScenario(b)).length;
}

function sourceScenario(b:BehaviorAsset):ReturnType<typeof scenario> {
  const s=b.script;
  return {...s,hand:s.hand,triggers:s.triggers,recycle:s.recycle,floors:s.floors,review:undefined,
    profile:"来源",players:b.source.players,piles:b.decks,
    resources:s.resources.map(r=>({...r,start:r.coins?b.source.coins:r.start}))};
}

function validEntry(r:BehaviorEntry) {
  return fields(r,["name","media","behavior"]) && text(r.name) && validBehavior(r.behavior,r.media);
}
export function packBehavior(entry:BehaviorEntry) {
  if (!validEntry(entry)) throw Error("行为资产不完整，无法导出。");
  return JSON.stringify({format:"otgs.behavior/1",entry});
}
export function unpackBehavior(raw:string):BehaviorEntry {
  const bundle=JSON.parse(raw);
  if (bundle?.format!=="otgs.behavior/1" || !validEntry(bundle.entry))
    throw Error("文件缺少有效的行动或依赖，请选择行为资产 JSON。");
  return bundle.entry;
}

export function collectBehavior(d:Draft, picks:PhasePick[], name:string):BehaviorEntry {
  const src=d.sequence;
  if (!src || !validSequence(src) || !picks.length || !name.trim())
    throw Error("请先填写名称，并选择要复用的阶段或行动。");
  const seen=new Set<number>();
  const phases=[...picks].sort((a,b)=>a.stage-b.stage).map(({stage,actions})=>{
    const p=src.phases[stage];
    if (!p || seen.has(stage) || !Number.isInteger(stage)) throw Error("所选阶段重复或已不存在。");
    seen.add(stage);
    if (actions===undefined) return copy(p);
    const keys=new Set(actions);
    const moves=p.moves.filter((_,i)=>keys.has(i));
    if (p.bid || !moves.length || moves.length!==actions.length)
      throw Error("请选择有效的行动，暗标需要保存完整阶段。");
    return copy({...p,moves});
  });
  const script:BehaviorAsset["script"]={
    rounds:src.rounds, rotate:src.rotate, goal:src.goal, phases, resources:[],
  };
  const need=dependencies(script);
  const hand=openingHand(d);
  if (hand && (need.cards.size || need.decks.has(hand.pile))) {
    script.hand=copy(hand);
    need.decks.add(hand.pile);
  }
  const decks:Deck[]=[];
  const known=new Set<string>();
  for (const [name,rows] of stacks(d)) if (need.decks.has(name)) {
    const cards=rows.filter(r=>r.total>0).map(({p,total})=>({id:p.id,name:p.title,n:total}));
    for (const c of cards) known.add(c.id);
    decks.push({name,cards});
  }
  const triggers=src.triggers?.filter(t=>known.has(t.card));
  if (triggers?.length) {
    script.triggers=copy(triggers);
    for (const t of triggers) need.resources.add(t.id);
  }
  script.resources=copy(src.resources.filter(r=>need.resources.has(r.id)));
  const floors=src.floors?.filter(f=>need.resources.has(f.id));
  if (floors?.length) script.floors=copy(floors);
  const recycle=src.recycle?.filter(n=>need.decks.has(n));
  if (recycle?.length) script.recycle=[...new Set(recycle)];
  const entry:BehaviorEntry={name:name.trim(), media:{}, behavior:{
    id:crypto.randomUUID(), decks, script,
    source:{doc:d.id,title:d.title,price:d.price,coins:startCoins(d),players:currentSetup(d)?.players??2},
  }};
  if (!validEntry(entry)) throw Error("所选机制缺少可用资源、牌或有效规则。请先回到机制编排核对条件。");
  return entry;
}

export function requiredResources(b:BehaviorAsset,extras=true) {
  return dependencies(extras?b.script:{...b.script,triggers:undefined}).resources;
}

export function requiredCards(b:BehaviorAsset,extras=true) {
  const ids=dependencies(b.script).cards;
  if (extras) for (const t of b.script.triggers??[]) ids.add(t.card);
  return b.decks.flatMap((deck,i)=>deck.cards.filter(c=>ids.has(c.id)).map(c=>({...c,deck:i})));
}

export function behaviorDefaults(d:Draft,b:BehaviorAsset):BehaviorMapping {
  const table=stacks(d);
  const hand=openingHand(d);
  const decks=b.decks.map(deck=>{
    if (deck.name===b.script.hand?.pile && hand) return hand.pile;
    return table.has(deck.name) && deck.name!==hand?.pile ? deck.name : "";
  });
  return {
    resources:b.script.resources.map(r=>d.sequence?.resources.find(v=>
      r.shared===v.shared && r.name.trim()===v.name.trim())?.id??""),
    decks,
    cards:requiredCards(b).map(c=>cardDefault(c,table.get(decks[c.deck]))),
    stage:-1, extras:!d.sequence,
  };
}
export function cardDefault(card:Card, rows?:{p:Piece;total:number}[]) {
  const matches=rows?.filter(r=>r.total && r.p.title===card.name)??[];
  return matches.find(r=>r.p.id===card.id)?.p.id ?? (matches.length===1?matches[0].p.id:"");
}

function unique(label:string,names:Set<string>) {
  let candidate=label.trim(),i=1;
  while(names.has(candidate))candidate=label.trim()+" · "+(++i);
  names.add(candidate);
  return candidate;
}
function fingerprint(d:Draft) {
  return JSON.stringify([d.id,d.sequence,d.price,d.coins,currentSetup(d),
    d.items.map(p=>[p.id,p.kind,p.pile,p.title,p.n])]);
}

// Only additions are staged. Existing names, costs, score weights, player count and traces
// belong to the recipient. The returned commit cannot target a different or modified draft.
export function previewBehavior(d:Draft,entry:BehaviorEntry,mapping:BehaviorMapping) {
  if (!validEntry(entry)) throw Error("行为资产无效，请重新选择。");
  const b=entry.behavior, script=b.script;
  const before=fingerprint(d), signature=JSON.stringify(entry);
  const s:Sequence=d.sequence?copy(d.sequence):{
    rounds:script.rounds,goal:script.goal,rotate:script.rotate,resources:[],phases:[],
  };
  if (!validSequence(s)) throw Error("本稿的机制数据不完整，请先核对。");
  const count=s.resources.length;
  const required=requiredCards(b);
  if (mapping.resources.length!==script.resources.length || mapping.decks.length!==b.decks.length ||
      mapping.cards.length!==required.length || !Number.isInteger(mapping.stage) || mapping.stage < -1)
    throw Error("依赖选项已变化，请重新核对。");
  const warnings=new Set<string>(), changes:string[]=[];
  const ids=new Map<string,string>(), names=new Set(s.resources.map(v=>v.name.trim()));
  const needed=requiredResources(b,mapping.extras);
  script.resources.forEach((r,i)=>{
    if (!needed.has(r.id))return;
    const target=mapping.resources[i];
    let local=s.resources.find(v=>v.id===target);
    if (target && (!local || local.shared!==r.shared)) throw Error(r.name+" 需要相同归属的资源。");
    if (!target) {
      local={...r,id:crypto.randomUUID(),name:unique(r.name,names)};
      s.resources.push(local);
    }
    if (!local) throw Error("缺少目标资源。");
    if ([...ids.values()].includes(local.id)) throw Error("不能把两种资源合并到「"+local.name+"」。请分别映射。");
    ids.set(r.id,local.id);
    const start=local.coins?startCoins(d):local.start;
    const targetInfo=(local.shared?"全桌":"每人")+"初始 "+start+"，"+(local.limit?"上限 "+local.limit:"无上限")+"，每单位 "+local.weight+" 分";
    changes.push((target?"沿用 ":"新建 ")+local.name+" · "+targetInfo);
    if (start!==(r.coins?b.source.coins:r.start) || r.limit!==local.limit || r.weight!==local.weight || r.coins!==local.coins)
      warnings.add("「"+r.name+"」改用本稿「"+local.name+"」的初始值、上限和计分设置。");
  });
  if (script.phases.some(p=>p.moves.some(m=>m.effects.some(e=>e.price))))
    changes.push("共享价格采用本稿 "+d.price+"，来源为 "+b.source.price+"。");

  const table=stacks(d), used=new Set(table.keys()), piles=new Map<string,string>();
  const hand=openingHand(d), cardIds=new Map<string,string>();
  const additions:Piece[]=[];
  const necessary=new Set(requiredCards(b,mapping.extras).map(c=>c.id));
  for (const [i,deck] of b.decks.entries()) {
    const target=mapping.decks[i], local=table.get(target);
    const pile=target||unique(deck.name,used);
    if (target && !local) throw Error("找不到目标牌堆「"+target+"」。");
    if ([...piles.values()].includes(pile)) throw Error("请为每个来源牌堆选择不同的目标。");
    if (hand && (deck.name===script.hand?.pile)!==(pile===hand.pile))
      throw Error("本稿起手使用「"+hand.pile+"」。手牌与公开抽牌不能互换。");
    piles.set(deck.name,pile);
    if (!local) {
      let total=0;
      for(const c of deck.cards) {
        const key=crypto.randomUUID(), n=d.items.length+additions.length;
        cardIds.set(c.id,key);
        additions.push({id:key,title:c.name,kind:"card",text:"",pile,n:c.n,price:null,x:60+(n%4)*240,y:80+Math.floor(n/4)*160});
        total+=c.n;
      }
      changes.push("新建「"+pile+"」"+deck.cards.length+" 款占位牌，共 "+total+" 张。");
    } else {
      changes.push("沿用「"+pile+"」"+local.reduce((sum,r)=>sum+r.total,0)+" 张。");
      for (const [j,card] of required.entries()) {
        if (card.deck!==i || !necessary.has(card.id))continue;
        const match=local.find(r=>r.p.id===mapping.cards[j] && r.total>0);
        if (!match) throw Error("请为「"+card.name+"」选择本稿可用的卡牌。");
        if ([...cardIds.values()].includes(match.p.id)) throw Error("多张来源牌不能共用同一张本稿卡牌。");
        cardIds.set(card.id,match.p.id);
        changes.push("「"+card.name+"」对应本稿「"+match.p.title+"」。");
      }
    }
  }
  if (additions.length) warnings.add("占位牌只含牌名与张数，会加入制作清单。可在卡牌设计中补充文案和排版。");
  let installHand:OpeningHand|undefined;
  const profile=currentSetup(d);
  if (script.hand) {
    const destination=hand??{...script.hand,pile:piles.get(script.hand.pile)!};
    if (!hand) {
      if (profile) installHand=destination;
      else s.hand=destination;
    }
    changes.push((hand?"沿用":"启用")+"当前方案手牌「"+destination.pile+"」，每人 "+destination.start+" 张，上限 "+destination.limit+" 张。");
  }
  const origin=mapping.stage<0?s.phases.length:mapping.stage;
  const merge=mapping.stage>=0 ? s.phases[origin] : undefined;
  if (mapping.stage>=0 && (!merge || merge.bid || script.phases.length!==1 || script.phases[0].bid))
    throw Error("只有单个普通阶段的行动可以追加到已有普通阶段。");
  const start=merge?.moves.length??0;
  if (merge) changes.push("沿用「"+merge.name+"」的执行顺序和跳过规则。");
  const stageNames=new Set(s.phases.map(p=>p.name.trim()));
  const stages=script.phases.map((src,i)=>{
    const p=copy(src);
    if (!merge) {
      p.name=unique(p.name,stageNames);
      s.phases.push(p);
    }
    if (p.bid) {
      p.bid.pay=ids.get(p.bid.pay)!;
      p.bid.reward=ids.get(p.bid.reward)!;
    }
    const reserved=new Set(merge?.moves.map(m=>m.name.trim()));
    for (const m of p.moves) {
      m.name=unique(m.name,reserved);
      if (m.play) m.play=cardIds.get(m.play)!;
      if (m.draw) m.draw=piles.get(m.draw)!;
      for (const e of m.effects) e.id=ids.get(e.id)!;
    }
    if (merge) merge.moves.push(...p.moves);
    return {index:origin+i,start:i?0:start};
  });

  const rules:string[]=[];
  if (mapping.extras) {
    for(const f of script.floors??[]) {
      const value={...f,id:ids.get(f.id)!};
      if (s.floors?.some(v=>v.id===value.id && v.min===f.min && v.immediate===f.immediate))continue;
      if (s.floors?.some(v=>v.id===value.id))
        throw Error("本稿已有不同失败底线。取消带入配套规则，或改为新建资源。");
      (s.floors??=[]).push(value);
    }
    const affected=new Set<string>();
    for(const t of script.triggers??[]) {
      const value={...t,id:ids.get(t.id)!,card:cardIds.get(t.card)!};
      if (s.triggers?.some(v=>v.card===value.card && v.id===value.id && v.delta===value.delta))continue;
      if (s.triggers?.some(v=>v.card===value.card && v.id===value.id))
        throw Error("本稿已有不同的触发数值。请取消带入配套规则，或映射到其他资源。");
      (s.triggers??=[]).push(value);
      affected.add(value.card);
    }
    if(affected.size)rules.push("新增 "+affected.size+" 款牌的触发效果。");
    for (const key of script.recycle??[]) {
      const name=piles.get(key)!;
      if (s.recycle?.includes(name))continue;
      (s.recycle??=[]).push(name);
      rules.push("「"+name+"」抽空后洗回弃牌。");
    }
  } else if (script.floors?.length || script.triggers?.length || script.recycle?.length) {
    warnings.add("不带入来源的失败底线、触发与洗回设置。本稿已有规则仍然生效。");
  }

  if (!validSequence(s)) throw Error("超出本稿机制容量，请减少导入范围或另建作品。");
  const target:Draft={...d,sequence:s,items:[...d.items,...additions]};
  if (installHand && d.setup) {
    target.setup=copy(d.setup);
    currentSetup(target)!.hand=installHand;
  }
  const c=scenario(target,s);
  const errors=concerns(c);
  if (errors.length) throw Error(errors.join("。"));
  for(const f of (s.floors??[]).slice(d.sequence?.floors?.length??0)) rules.push(floorText(c,f));
  for(const t of (s.triggers??[]).slice(d.sequence?.triggers?.length??0)) {
    const r=s.resources.find(r=>r.id===t.id)!;
    const deck=c.piles.find(d=>d.cards.some(v=>v.id===t.card))!;
    const name=deck.cards.find(v=>v.id===t.card)!.name;
    rules.push((c.hand?.pile===deck.name?"打出":"抽到")+"「"+name+"」时，"+r.name+(t.delta<0?"":"+")+t.delta+"。");
  }
  if (rules.length) warnings.add("新增配套规则会作用于本稿的所有阶段。");
  if (d.sequence?.run || d.sequence?.branches?.length)
    warnings.add("已有推演和分支保留在原规则下。更新后的机制需重新开局。");
  const first=simulate(c,42,[]);
  if (first.failure||first.stalled) warnings.add("试开局（编号 42）发现风险 · "+(first.failure||first.stalled));
  const summary=stages.map(({index,start})=>describePhase(c,c.phases[index],start));
  let written=false;
  // The staged values are private. Changes to the public summary cannot modify the plan.
  return {summary,changes,rules,warnings:[...warnings],origin:origin+":"+start,
    added:{resources:s.resources.length-count,stages:s.phases.length-(d.sequence?.phases.length??0),cards:additions.length},
    commit(doc:Draft) {
      if (written || before!==fingerprint(doc) || signature!==JSON.stringify(entry))
        throw Error("本稿或来源已变化，请重新预览。");
      written=true;
      if (installHand) currentSetup(doc)!.hand=installHand;
      for(const p of additions)doc.items.push(p);
      doc.sequence=s;
    },
  };
}

function describePhase(c:ReturnType<typeof scenario>,p:Phase,start=0) {
  return {
    name:p.name,
    order:p.bid?"同时暗标":(p.once?"起始玩家":"每位玩家")+(p.required?" · 必选":" · 可跳过"),
    actions:p.bid?[{name:"暗标",detail:bidText(c,p.bid)}]:
      p.moves.slice(start).map(m=>({name:m.name,detail:effectText(c,m)})),
  };
}

export function describeBehavior(b:BehaviorAsset) {
  const s=b.script;
  const c=sourceScenario(b);
  return s.phases.map(p=>describePhase(c,{...p,moves:p.moves.map(m=>({...m,
    effects:m.effects.map(e=>e.price?{...e,delta:-b.source.price}:e),
  }))}));
}
