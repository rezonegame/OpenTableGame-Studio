import type { Draft } from "./model.ts";
import type { Scenario } from "./engine.ts";
import { strategies, validStrategy, type Strategy } from "./strategy.ts";

// Keep inactive seats when switching to a smaller opening profile.
export interface Arena {
  strategies: Strategy[];
  seed: number;
  count: number;
  rotate: boolean;
  change?: {resource:string;value:number};
}

const integer=(x:number,lo:number,hi:number)=>Number.isSafeInteger(x)&&x>=lo&&x<=hi;
export function validArena(a?:Arena) {
  return a===undefined || !!a && integer(a.seed,1,999999) && integer(a.count,1,1000) &&
    typeof a.rotate==="boolean" && Array.isArray(a.strategies) &&
    integer(a.strategies.length,1,99) && a.strategies.every(validStrategy) &&
    (a.change===undefined || !!a.change && typeof a.change.resource==="string" &&
     a.change.resource.length<=1024 && integer(a.change.value,0,9999));
}
export function lineup(d:Draft,players:number):Strategy[]{
  const presets=strategies();
  return Array.from({length:players},(_,i)=>({...(d.arena?.strategies[i]??presets[i%presets.length])}));
}
export function setupArena(d:Draft,players:number):Arena{
  return {seed:42,count:Math.max(1,Math.min(50,Math.floor(1000/players))),rotate:true,
    ...d.arena,...(d.arena?.change?{change:{...d.arena.change}}:{}),strategies:lineup(d,Math.max(players,d.arena?.strategies.length??0))};
}
export function assignStrategy(d:Draft,players:number,index:number,s:Strategy){
  if(!validStrategy(s)||!integer(players,1,99)||!integer(index,0,players-1))throw Error("请重新选择玩家与策略。");
  const a=setupArena(d,players);
  a.strategies[index]={...s};
  d.arena=a;
}
export function variables(c:Scenario) {
  const price=c.phases.flatMap(p=>p.moves).flatMap(m=>m.effects).find(e=>e.price);
  return [
    ...(price?[{key:"",label:"共享价格",value:-price.delta,max:9999}]:[]),
    ...c.resources.filter(r=>r.id && r.id.length<=1024).map(r=>({
      key:r.id,label:r.name+" · 起始量",value:r.start,max:r.limit||9999,
    })),
  ];
}
// B receives identical setup and random numbers; no writes to the draft or to A.
export function alternate(c:Scenario,change: Arena["change"]) {
  if(!change)return;
  const field=variables(c).find(r=>r.key===change.resource);
  if(!field)throw Error("对照项已经移除，请另选一项或取消对照。");
  if(!integer(change.value,0,field.max))throw Error("对照值应在 0 至 "+field.max+" 之间。");
  if(change.value===field.value)throw Error("两组数值相同，请调整 B 组或取消对照。");
  const copy:Scenario=JSON.parse(JSON.stringify(c));
  if(change.resource)copy.resources.find(r=>r.id===change.resource)!.start=change.value;
  else for(const p of copy.phases)for(const m of p.moves)for(const e of m.effects)if(e.price)e.delta=-change.value;
  return {scenario:copy,label:field.label+" "+field.value+" → "+change.value};
}
