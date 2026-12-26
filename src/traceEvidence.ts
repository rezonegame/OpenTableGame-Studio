import type { Draft } from "./model.ts";
import { bidText, effectText, settlement, type Scenario } from "./engine.ts";
import { delta, frameAt, trial, type Change, type Route } from "./replay.ts";

// Public, bounded snapshot of one event. Do not persist the trace, seed, hand,
// choice indexes or arbitrary log text in records shared outside the replay.
export type TraceEvidence = {
  mode:"played"|"preview"|"blocked";
  step:number;
  round:number;
  actor:number;
  players:number;
  rounds:number;
  profile:string;
  phase:string;
  action:string;
  rule:string;
  outcome:string;
  changes:Change[];
};

const fields=["mode","step","round","actor","players","rounds","profile","phase","action","rule","outcome","changes"];
function exact(x:unknown, keys:string[]) {
  return !!x && typeof x==="object" && !Array.isArray(x) &&
    Object.keys(x).length===keys.length && keys.every(k=>Object.hasOwn(x,k));
}
const int=(n:number,lo:number,hi:number)=>Number.isSafeInteger(n)&&n>=lo&&n<=hi;
const title=(s:string,max=240)=>typeof s==="string" && !!s.trim() && s.length<=max;
export function validTraceEvidence(x:unknown):x is TraceEvidence {
  if(!exact(x,fields))return false;
  const t=x as TraceEvidence;
  return (t.mode==="played"||t.mode==="preview"||t.mode==="blocked") &&
    int(t.step,1,t.mode==="played"?4097:4096) && int(t.rounds,1,99) && int(t.round,1,t.rounds) &&
    int(t.players,1,99) && int(t.actor,t.mode==="played"?0:1,t.players) &&
    title(t.profile) && title(t.phase) && title(t.action) && title(t.rule,4000) &&
    title(t.outcome,800) && Array.isArray(t.changes) && t.changes.length<=240 &&
    (t.mode!=="blocked"||!t.changes.length) &&
    t.changes.every(v=>exact(v,["label","before","after"]) && title(v.label,300) &&
      Number.isSafeInteger(v.before) && Number.isSafeInteger(v.after) && v.before!==v.after);
}

export function traceMode(t:TraceEvidence) {
  return t.mode==="played"?"已走步骤":t.mode==="preview"?"试算 · 未执行":"条件不足 · 未执行";
}

// Capture the resolved rules in effect at this step. A future edit to the
// document (or loss of its branch) cannot change the evidence.
export function captureStep(route:Route,position:number,choice?:number):TraceEvidence {
  const c=route.scenario;
  const projected=choice!==undefined;
  if(!projected && position===0)throw Error("请先选择已经走过的一步。");
  const frame=frameAt(route,position);
  const row=route.steps[position];
  const phase=c.phases[projected?frame.game.phaseIndex:row.phase];
  const actor=projected?frame.game.actor:row.actor;
  const index=projected?choice:route.trace.choices[position-1];
  const move=phase.moves[index];
  if(projected && (phase.bid || move?.play))
    throw Error("这次验证涉及暗标或手牌。请在行动公开后从回放记录。");
  if(frame.game.submitted)throw Error("请等待暗标全部揭晓后再记录。");
  const sample=projected?trial(route,position,choice,frame):undefined;
  const after=sample?.next??frame.game;
  const judge=actor<0;
  const action=judge?"人工裁定":phase.bid?"揭晓暗标":index===-1?"跳过":move.name;
  const rule=judge ? c.review || action : phase.bid ? bidText(c,phase.bid) :
    !move ? "这个阶段允许跳过。" : [
      move.play?"需打出指定手牌。":"",
      effectText(c,{...move,play:undefined}),
      ...move.effects.flatMap(e=>{
        const r=c.resources.find(r=>r.id===e.id);
        return r?.limit?[r.name+" 上限 "+r.limit]:[];
      }),
    ].filter(Boolean).join(" · ");
  const snapshot:TraceEvidence={
    mode:projected?(sample?.reason?"blocked":"preview"):"played",
    step:position+Number(projected), round:projected?frame.game.round:row.round,
    actor:actor+1, players:c.players, rounds:c.rounds, profile:c.profile.trim()||"默认",
    phase:phase.name, action,
    rule:rule+"\n"+settlement(c),
    outcome:sample?.reason||after.verdict||
      "接下来 · 第 "+after.round+" 轮 · 玩家 "+(after.actor+1)+" · "+c.phases[after.phaseIndex].name,
    changes:sample?sample.changes??[]:delta(c,frameAt(route,position-1).game,after),
  };
  if(!validTraceEvidence(snapshot))throw Error("这一步的名称、规则或变化过长。请改用简短的试玩笔记。");
  return snapshot;
}

// Resolved effects preserve a linked price even if the live draft has changed.
export function linkedPrice(c:Scenario) {
  for(const p of c.phases)for(const m of p.moves)for(const e of m.effects)
    if(e.price && e.delta<0)return -e.delta;
}

export function traceRecord(d:Draft,t:TraceEvidence,goalId:string,price:number,now=Date.now()):Draft["plays"][number] {
  if(!validTraceEvidence(t))throw Error("无法核对推演步骤。");
  const goal=goalId?d.goals?.find(v=>v.id===goalId):undefined;
  if(goalId && !goal)throw Error("所选目标已移除，请重新选择。");
  return {
    id:crypto.randomUUID(), date:now, source:"simulation", tag:"推演步骤",
    ...(goal?{goalId:goal.id,goalTitle:goal.title}:{}),
    trace:{...t,changes:t.changes.map(v=>({...v}))}, price, round:t.round, configuration:t.profile+" · "+t.players+" 人",
    text:[
      traceMode(t)+" · 第 "+t.step+" 步 · "+t.phase+(t.actor?" · 玩家 "+t.actor:"")+" · "+t.action,
      t.outcome,
      ...t.changes.map(v=>v.label+" "+v.before+" → "+v.after),
    ].join("\n"),
  };
}
