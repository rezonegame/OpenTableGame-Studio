import {
  concerns, simulate, validSequence, validTrace, type ActionCheck,
  type Scenario, type Sequence, type Trace,
} from "./engine.ts";

export type Game = ReturnType<typeof simulate>;
export type Step = {round:number; actor:number; phase:number; label:string};
export type Route = {scenario:Scenario; trace:Trace; steps:Step[]};
export type Change = {label:string; before:number; after:number};
const integer = (value:number, max:number)=>Number.isSafeInteger(value) && value>0 && value<=max;
const badTrace = "这条路线与所存的规则或步骤不符，未改动推演。";

// A trace key was originally only compared as a string. Treat imported keys as
// untrusted: validate the complete simulation inputs before running an old game.
function checkedScenario(raw:string):Scenario {
  let c:Scenario;
  try {c=JSON.parse(raw)} catch {throw Error(badTrace)}
  if(!c || !integer(c.players,99) || typeof c.profile!=="string" ||
    !Array.isArray(c.phases) || c.phases.length>32 ||
    !Array.isArray(c.piles) || c.piles.length>1025) throw Error(badTrace);
  const cards=new Set<string>(), piles=new Set<string>();
  for(const p of c.piles){
    if(!p || typeof p.name!=="string" || !p.name || piles.has(p.name) ||
      !Array.isArray(p.cards)) throw Error(badTrace);
    piles.add(p.name);
    let total=0;
    for(const card of p.cards){
      if(!card || typeof card.name!=="string" || typeof card.id!=="string" || !card.id ||
         !integer(card.n,Number.MAX_SAFE_INTEGER) || cards.has(card.id))throw Error(badTrace);
      cards.add(card.id);
      total+=card.n;
    }
    if(!Number.isSafeInteger(total)) throw Error(badTrace);
  }
  // Scenarios expand sealed bids into ordinary payment actions. Recover the
  // editable shape for validation, then verify every one of the expanded bids.
  const phases=c.phases.map(p=>{
    if(!p || !Array.isArray(p.moves))throw Error(badTrace);
    if(!p.bid)return p;
    const b=p.bid;
    if(p.moves.length!==b.max+1 || p.moves.some((m,i)=>!m ||
        m.name!=="出价 "+i || m.play || m.draw!=="" || m.amount!==1 ||
        !Array.isArray(m.effects) || m.effects.length!==1 || m.effects[0]?.id!==b.pay ||
        m.effects[0].min!==0 || m.effects[0].delta!==-i))throw Error(badTrace);
    return {...p,moves:[]};
  });
  if(!validSequence({...c,phases}) || concerns(c).length) throw Error(badTrace);
  return c;
}

// Keep only one small header per accepted choice. Individual frames are
// reconstructed on demand, never an array of game states or of full logs.
export function openRoute(t:Trace):Route {
  if(!validTrace(t))throw Error(badTrace);
  const trace:Trace={key:t.key,seed:t.seed,choices:t.choices.slice(),bonus:t.bonus?.slice()};
  const scenario=checkedScenario(trace.key);
  const steps:Step[]=[{round:1,actor:0,phase:0,label:"开局"}];
  const g=simulate(scenario,trace.seed,trace.choices,undefined,trace.bonus,undefined,{
    lastOnly:true,
    visit(round,phase,actor,choice){
      const p=scenario.phases[phase];
      steps.push({round,actor,phase,label:p.bid?"提交暗标":choice===-1?"跳过":p.moves[choice].name});
    },
  });
  if(g.invalid || steps.length!==trace.choices.length+1) throw Error(badTrace);
  if(trace.bonus)steps.push({round:g.round,actor:-1,phase:g.phaseIndex,label:"人工裁定"});
  return {scenario,trace,steps};
}

export function traceAt(route:Route, n:number):Trace {
  if(!Number.isSafeInteger(n) || n<0 || n>=route.steps.length)throw Error("此步不存在。");
  const {trace}=route;
  const result:Trace={key:trace.key,seed:trace.seed,choices:trace.choices.slice(0,n)};
  if(trace.bonus && n>trace.choices.length)result.bonus=trace.bonus.slice();
  return result;
}

export function frameAt(route:Route,n:number) {
  const t=traceAt(route,n), checks:ActionCheck[][]=[];
  const game=simulate(route.scenario,t.seed,t.choices,undefined,t.bonus,undefined,{lastOnly:true,checks});
  if(game.invalid)throw Error(badTrace);
  return {game,checks};
}

export function delta(c:Scenario, before:Game, after:Game) {
  const rows: Change[]=[];
  function add(label:string,a:number,b:number) {
    if(a!==b)rows.push({label,before:a,after:b});
  }
  const player=(i:number)=>"玩家 "+(i+1)+" · ";
  c.resources.forEach((r,i)=>{
    before.slots[i].forEach((v,j)=>add((r.shared?"全桌 · ":player(j))+r.name,v,after.slots[i][j]));
  });
  if(c.hand)before.hands.forEach((hand,i)=>add(player(i)+"手牌张数",hand.length,after.hands[i].length));
  before.piles.forEach((p,i)=>{
    const next=after.piles[i];
    add(p.name+" · 余牌",p.left,next.left);
    add(p.name+" · 弃牌",p.discarded,next.discarded);
  });
  before.scores.forEach((v,j)=>add(player(j)+"总分",v,after.scores[j]));
  return rows;
}
export function trial(route:Route,n:number,choice:number,frame=frameAt(route,n)){
  const {game,checks}=frame, c=route.scenario;
  const p=c.phases[game.phaseIndex];
  const skipping=choice===-1 && !p.required && !p.bid;
  if(!skipping && (!Number.isSafeInteger(choice) || !p.moves[choice]))throw Error("没有这个行动。");
  const conditions=checks[choice]??[];
  const reason=game.done&&!game.stalled?"本局已结束。":n>=4096?"已达 4096 步。":game.blocked[choice]??"";
  if(reason)return {reason,conditions};
  // A numeric preview of the last bid would disclose previous players' offers.
  if(p.bid)return {reason:"",conditions,concealed:true};
  const t=traceAt(route,n);
  const next=simulate(c,t.seed,[...t.choices,choice],undefined,undefined,undefined,{lastOnly:true});
  if(next.invalid)throw Error(badTrace);
  return {reason:"",conditions,concealed:false,next,changes:delta(c,game,next)};
}

function sameRoute(a:Trace|undefined,b:Trace) {
  return !!a && a.key===b.key && a.seed===b.seed &&
    JSON.stringify(a.choices)===JSON.stringify(b.choices) &&
    JSON.stringify(a.bonus)===JSON.stringify(b.bonus);
}

// Both the full original and the prefix use the existing v1 trace shape. A
// saved route can be inspected, but can never replace the active game here.
export function forkRoute(s:Sequence,current:Scenario,route:Route,n:number) {
  if(!sameRoute(s.run,route.trace) || JSON.stringify(current)!==route.trace.key)
    throw Error("本稿或推演有变化，请关闭后再核对。");
  if(n>=route.steps.length-1)throw Error("请先选中更早的一步。");
  const next=traceAt(route,n);
  const saved=s.branches??[];
  let original=saved.find(t=>sameRoute(t,route.trace));
  if(!original) {
    if(saved.length>=12)throw Error("已保存 12 条路线，请先在推演分支中腾出位置。");
    const names=new Set(saved.map(t=>t.name));
    let i=1;
    while(names.has("原局 "+i))i++;
    original={...traceAt(route,route.steps.length-1),name:"原局 "+i};
    s.branches=[...saved,original];
  }
  s.run=next;
  return original.name;
}
