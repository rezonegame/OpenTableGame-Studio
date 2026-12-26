import type { Draft } from "./model.ts";
import type { Session } from "./design.ts";
import { currentSetup, openingHand, startCoins } from "./setup.ts";
import { stacks } from "./engine.ts";
import { applyTargetChange, snapshotNow, validTargetChange, type TargetChangeSet } from "./target160.ts";

export type Note = Draft["plays"][number];
export type Goal = {
  id:string; title:string; criterion:string; hypothesis:string;
  metric?:{name:string; direction:"min"|"max"; threshold:number};
  target?:TargetChangeSet;
  issueId?:string;
};
export const strategies=["试改","继续观察","保留原案"] as const;
export const outcomes=["有改善","没有改善","出现新问题","证据不足"] as const;
export type Decision = {
  id:string; goalId:string; at:number; strategy:typeof strategies[number];
  reason:string; plan:string; evidence:string[]; baseline?:string;
  target?:TargetChangeSet;
  reviews?:{sessionId:string;at:number;outcome:typeof outcomes[number];reason:string;evidence:string[]}[];
};
export function activeGoal(d:Draft) {
  return d.goals?.find(g=>g.id===d.goalId);
}
export function activePlay(d:Draft){
  const s=d.sessions?.[0];
  return s&&!s.end?s:undefined;
}
export function linkedGoal(d:Draft) {
  const g=activeGoal(d);
  return g?{goalId:g.id,goalTitle:g.title}:{};
}
export function pending(d:Draft,g=activeGoal(d)){
  const a=g&&d.decisions?.find(v=>v.goalId===g.id);
  return a&&a.strategy!=="保留原案"&&!a.reviews?.length?a:undefined;
}
export function chooseGoal(d:Draft,id:string){
  if(activePlay(d))throw Error("请先结束本局，再切换目标。");
  const g=d.goals?.find(v=>v.id===id);
  if(id&&!g)throw Error("目标已变更。");
  const old=activeGoal(d);
  if(old?.issueId===d.playIssue || g?.issueId || id)delete d.playIssue;
  if(g){
    d.goalId=g.id;
    if(g.issueId && d.items.some(p=>p.id===g.issueId&&p.issue)) d.playIssue=g.issueId;
  } else delete d.goalId;
}
export function createGoal(d:Draft,fields:Omit<Goal,"id">){
  const g:Goal={...fields,id:crypto.randomUUID(),title:fields.title.trim(),
    criterion:fields.criterion.trim(),hypothesis:fields.hypothesis.trim()};
  if(!g.title||!g.criterion)throw Error("请填写目标名称和观察标准。");
  if(g.metric&&!g.metric.name.trim())throw Error("请填写要现场计数的观察行为。");
  if(!validGoal(g))throw Error("请检查次数是否为 0 至 9999 的整数，以及关联内容是否有效。");
  if(activePlay(d))throw Error("请先结束本局。");
  if(d.goals?.some(x=>x.title===g.title))throw Error("同名目标已存在，请换个名称或选择已有目标。");
  (d.goals??=[]).unshift(g);
  chooseGoal(d,g.id);
  return g;
}
// Lightweight change labels for comparison only. No hands, artwork, raw rules,
// player identities, or mutable references are embedded in the session.
type Context={opening:string;rules:string;mechanism:string};
type TrackedSession=Session&{conditions?:Context};
function label(value:unknown){
  const text=JSON.stringify(value);
  let a=2166136261,b=5381;
  for(let i=0;i<text.length;i++){
    const n=text.charCodeAt(i);
    a=Math.imul(a^n,16777619);b=Math.imul(b,33)^n;
  }
  return [text.length,a,b].join(".");
}
function context(d:Draft):Context{
  const p=currentSetup(d),s=d.sequence;
  const piles=Array.from(stacks(d),([name,rows])=>[name,rows.map(({p,total})=>[p.id,total])]);
  return {
    opening:label([p?.players,startCoins(d),p?.bank,p?.fixed,openingHand(d),piles,
      d.setup?.supplies.map(v=>[v.id,v.per,v.extra])]),
    rules:label([d.rules,d.chapters?.filter(c=>!c.players||c.players===p?.players),d.terms,d.variables]),
    mechanism:label(s?[s.rounds,s.rotate,s.goal,s.resources,s.phases,s.triggers,s.recycle,s.floors,s.review]:[]),
  };
}
export function sessionLink(d:Draft,decisionId?:string,edition=""){
  const g=activeGoal(d);
  const id=crypto.randomUUID();
  if(decisionId&&!d.decisions?.some(a=>a.id===decisionId&&a.goalId===g?.id))
    throw Error("请重新选择要复测的决策。");
  const conditions=context(d);
  if(!g)return {id,edition,conditions};
  // Capture only the related object and criteria, never clone an entire game.
  const selected=d.decisions?.find(a=>a.id===decisionId)?.target??g.target;
  const target=selected?snapshotNow(d,selected):undefined;
  return {id,edition,conditions,decisionId,goalId:g.id,goalTitle:g.title,
    test:JSON.parse(JSON.stringify({...g,target})) as Goal};
}
export function human(v:Note){
  if(v.source==="simulation"||v.trace)return false;
  return !!v.response || v.source==="note" && v.kind!=="plan" && !!v.sessionId;
}
export function saveDecision(d:Draft,fields:Omit<Decision,"id"|"at"|"goalId"|"evidence">,notes:Note[],at=Date.now()){
  const g=activeGoal(d);
  if(!g||activePlay(d))throw Error("请结束本局，并选好需要验证的目标。");
  const list=new Set(d.plays);
  if(!notes.length||new Set(notes).size!==notes.length || notes.some(v=>!list.has(v)||v.goalId&&v.goalId!==g.id))
    throw Error("请从本目标或未归类记录中选择依据。");
  const evidence=notes.map(v=>v.id||crypto.randomUUID());
  const a:Decision={...fields,id:crypto.randomUUID(),goalId:g.id,at,evidence,plan:fields.plan.trim(),reason:fields.reason.trim()};
  if(!validDecision(a))throw Error("请核对依据、理由和下一步安排。");
  if(a.baseline&&!d.sessions?.some(s=>s.id===a.baseline&&s.end&&s.goalId===g.id))
    throw Error("请选择同目标下已结束的一局作为对照。");
  if(a.target)applyTargetChange(d,a.target);
  notes.forEach((v,i)=>{v.id=evidence[i]});
  (d.decisions??=[]).unshift(a);
  return a;
}
export function saveReview(d:Draft,a:Decision,s:Session,outcome:typeof outcomes[number],reason:string,at=Date.now()){
  if(!d.decisions?.includes(a)||!s.id||!s.end||!d.sessions?.includes(s)||s.decisionId!==a.id||s.goalId!==a.goalId)
    throw Error("请先完成这项决策的复测。");
  const evidence=d.plays.filter(v=>v.sessionId===s.id&&v.id&&human(v)).map(v=>v.id!);
  if(!outcomes.includes(outcome)||!nonempty(reason,2400))throw Error("请写下判断依据。");
  if(outcome!=="证据不足" && !evidence.length&&s.measure===undefined&&!s.events.some(e=>["规则疑问","等待过久","资源不足","平衡问题"].includes(e.name)))
    throw Error("本局还没有现场观察、计数或问卷。请先补充反馈，或选「证据不足」。");
  (a.reviews??=[]).unshift({sessionId:s.id,at,outcome,reason:reason.trim(),evidence});
}
export function goalTest(g:Goal){
  const m=g.metric;
  return m?m.name+" · 每局"+(m.direction==="min"?"至少 ":"至多 ")+m.threshold+" 次":"";
}
export function measured(s:Session){
  const m=s.test?.metric;
  if(!m||s.measure===undefined)return "未记录";
  return s.measure+" 次 · "+((m.direction==="min"?s.measure>=m.threshold:s.measure<=m.threshold)?"达到标准":"未达标准");
}
export function ratings(d:Draft,s:Session){
  const rows=new Map<string,{sum:number;n:number}>();
  if(!s.id)return rows;
  const questions=new Map(d.forms?.filter(q=>q.sessionId===s.id).map(q=>[q.id,q.scale]));
  for(const v of d.plays){
    if(v.sessionId!==s.id||!v.response?.score)continue;
    const q=questions.get(v.response.formId);
    if(!q)continue;
    const stat=rows.get(q)??{sum:0,n:0};
    stat.n++;
    stat.sum+=v.response.score;
    rows.set(q,stat);
  }
  return rows;
}
export function comparison(d:Draft,l:Session,r:Session){
  const a=ratings(d,l),b=ratings(d,r);
  const format=(x?:{sum:number;n:number})=>x?(x.sum/x.n).toFixed(1)+" / 5 · "+x.n+" 份":"无同题评分";
  return [...new Set([...a.keys(),...b.keys()])].map(q=>({q,left:format(a.get(q)),right:format(b.get(q))}));
}
export function cautions(l:Session,r:Session){
  const rows:string[]=[];
  if(l.config!==r.config||l.price!==r.price||l.scores?.length!==r.scores?.length)rows.push("人数、方案或价格不同");
  if((l.batchIds??l.batches??[l.batch]).join("/")!==(r.batchIds??r.batches??[r.batch]).join("/"))rows.push("制作批次有变");
  if(l.test?.criterion!==r.test?.criterion||JSON.stringify(l.test?.metric)!==JSON.stringify(r.test?.metric))rows.push("观察标准不同");
  if(Boolean(l.test?.target)!==Boolean(r.test?.target))rows.push("一局缺少关联对象");
  const a=(l as TrackedSession).conditions,b=(r as TrackedSession).conditions;
  if(a&&b){
    if(a.opening!==b.opening)rows.push("开局资源、手牌或牌堆不同");
    if(a.rules!==b.rules)rows.push("规则文本或变量不同");
    if(a.mechanism!==b.mechanism)rows.push("机制编排不同");
  }else if(a||b)rows.push("一局缺少开局和规则摘要");
  return rows;
}
const str=(x:unknown,n=2400):x is string=>typeof x==="string"&&x.length<=n;
const nonempty=(x:unknown,n=128):x is string=>str(x,n)&&!!x.trim();
const opt=(x:unknown,n=128)=>x===undefined||nonempty(x,n);
const amount=(x:number)=>Number.isSafeInteger(x)&&x>=0&&x<=9999;
const keys=(xs:string[])=>Array.isArray(xs)&&xs.every(x=>nonempty(x))&&new Set(xs).size===xs.length;
function validGoal(g:Goal){
  return !!g&&nonempty(g.id)&&nonempty(g.title,160)&&nonempty(g.criterion,600)&&str(g.hypothesis,600)&&opt(g.issueId,1024)&&
    (g.target===undefined||validTargetChange(g.target))&&
    (g.metric===undefined||!!g.metric&&nonempty(g.metric.name,64)&&["min","max"].includes(g.metric.direction)&&amount(g.metric.threshold));
}
function validDecision(a:Decision){
  return !!a&&nonempty(a.id)&&nonempty(a.goalId)&&Number.isFinite(a.at)&&strategies.includes(a.strategy)&&
    nonempty(a.reason,2400)&&nonempty(a.plan,1200)&&keys(a.evidence)&&!!a.evidence.length&&opt(a.baseline)&&
    (a.target===undefined||validTargetChange(a.target)&&(!a.target.after||a.strategy==="试改"))&&
    (a.reviews===undefined||Array.isArray(a.reviews)&&a.reviews.every(r=>r&&nonempty(r.sessionId)&&keys(r.evidence)&&
      Number.isFinite(r.at)&&outcomes.includes(r.outcome)&&nonempty(r.reason,2400)));
}
export function validStudy(d:Draft){
  const kinds=["note","quote","plan"];
  const memo=d.tableMemo?.snapshot;
  if(memo && (!opt(memo.goalId)||!opt(memo.goalTitle,160)||memo.goalId&&!d.goals?.some?.(g=>g?.id===memo.goalId)))return false;
  if((d.playKind!==undefined&&!kinds.includes(d.playKind)) || (d.playRole!==undefined&&!str(d.playRole,60)))return false;
  if(d.goals!==undefined&&(!Array.isArray(d.goals)||!d.goals.every(validGoal)))return false;
  if(d.decisions!==undefined&&(!Array.isArray(d.decisions)||!d.decisions.every(validDecision)))return false;
  const goals=new Set(d.goals?.map(g=>g.id));
  const sessions=new Map<string,Session>(),records=new Map<string,Note>();
  const decisions=new Map(d.decisions?.map(a=>[a.id,a]));
  if(goals.size!==(d.goals?.length??0)||decisions.size!==(d.decisions?.length??0)||(d.goalId!==undefined&&!goals.has(d.goalId)))return false;
  for(const s of d.sessions??[]){
    const context=(s as TrackedSession).conditions;
    if(context!==undefined&&(!context||![context.opening,context.rules,context.mechanism].every(v=>nonempty(v,64))))return false;
    if(!opt(s.id)||s.id&&sessions.has(s.id)||!opt(s.goalTitle,160)||!opt(s.goalId)||!opt(s.decisionId)||
      s.goalId&&!goals.has(s.goalId)||s.decisionId&&(!s.goalId||decisions.get(s.decisionId)?.goalId!==s.goalId)||
      s.edition!==undefined&&!str(s.edition,80)||s.measure!==undefined&&!amount(s.measure)||
      s.batchIds!==undefined&&!keys(s.batchIds)||s.test!==undefined&&(!validGoal(s.test)||s.test.id!==s.goalId))return false;
    if(s.id)sessions.set(s.id,s);
  }
  for(const v of d.plays){
    if(!opt(v.id)||v.id&&records.has(v.id)||!opt(v.sessionId)||!opt(v.goalTitle,160)||!opt(v.goalId)||
      v.kind!==undefined&&!kinds.includes(v.kind)||v.role!==undefined&&!str(v.role,60)||v.goalId&&!goals.has(v.goalId)||
      v.sessionId&&(!sessions.has(v.sessionId)||sessions.get(v.sessionId)?.goalId!==v.goalId))return false;
    if(v.id)records.set(v.id,v);
  }
  for(const a of decisions.values()){
    if(!goals.has(a.goalId)||a.evidence.some(id=>!records.has(id)||records.get(id)?.goalId&&records.get(id)?.goalId!==a.goalId))return false;
    const base=a.baseline?sessions.get(a.baseline):undefined;
    if(a.baseline&&(!base?.end||base.goalId!==a.goalId||base.decisionId===a.id))return false;
    for(const r of a.reviews??[]){
      const s=sessions.get(r.sessionId);
      if(!s?.end||s.decisionId!==a.id||r.evidence.some(id=>records.get(id)?.sessionId!==s.id||!human(records.get(id)!)))return false;
    }
  }
  return true;
}
