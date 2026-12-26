import type { Draft } from "./model.ts";
import { scenario, type Scenario } from "./engine.ts";
import { assignStrategy, lineup } from "./arena.ts";
import { strategyIssues, validStrategy, type Strategy } from "./strategy.ts";

// Each revision is a self-contained snapshot. Importing or removing one never
// modifies earlier revisions or any lineups that have already used them.
export type StrategyAsset = {
  id:string;
  version:number;
  source:{doc:string; title:string; seat:number};
  model:Strategy;
};
export type StrategyEntry = {name:string; media:Record<string,string>; strategy:StrategyAsset};
type Preference = "action" | "resource";
export type StrategyMapping = Partial<Record<Preference,string>>;

const fields=(v:unknown,keys:string[])=>!!v && typeof v==="object" && !Array.isArray(v) &&
  Object.keys(v).every(k=>keys.includes(k));
const id=(v:unknown)=>typeof v==="string" && !!v.trim() && v.length<=256 && !(v in Object.prototype);
export function validStrategyEntry(v:unknown):v is StrategyEntry {
  const e=v as StrategyEntry;
  if(!fields(e,["name","media","strategy"]) || !fields(e.media,[]))return false;
  const s=e.strategy;
  return fields(s,["id","version","source","model"]) && id(s.id) &&
    Number.isSafeInteger(s.version) && s.version>=1 && s.version<=999999 &&
    fields(s.source,["doc","title","seat"]) && id(s.source.doc) &&
    typeof s.source.title==="string" && s.source.title.length<=200 &&
    Number.isInteger(s.source.seat) && s.source.seat>=0 && s.source.seat<99 &&
    validStrategy(s.model) && e.name===s.model.name;
}

export function packStrategy(entry:StrategyEntry){
  if(!validStrategyEntry(entry)) throw Error("策略内容不完整，无法导出。");
  return JSON.stringify({format:"otgs.strategy/1",entry});
}
export function unpackStrategy(raw:string):StrategyEntry {
  if(raw.length>65536)throw Error("策略文件过大，请核对导出的策略 JSON。");
  const data=JSON.parse(raw);
  if(!fields(data,["format","entry"]) || data.format!=="otgs.strategy/1" || !validStrategyEntry(data.entry))
    throw Error("文件格式或参数有误，请选择策略资产 JSON。");
  return data.entry;
}

function current(c:Scenario,d:Draft,seat:number) {
  if(!Number.isInteger(seat) || seat<0 || seat>=c.players)throw Error("请选择当前开局中的玩家。");
  return lineup(d,c.players)[seat];
}
function checked(c:Scenario,s:Strategy){
  if(!validStrategy(s))throw Error("请先检查策略名称和参数。");
  const issues=strategyIssues(c,s);
  if(issues.length)throw Error(issues.join(" "));
}
export function collectStrategy(d:Draft,seat:number,name:string,library:StrategyEntry[]):StrategyEntry {
  if(!d.sequence)throw Error("请先在机制编排中设置行动。");
  const c=scenario(d,d.sequence);
  const model={...current(c,d,seat),name:name.trim()};
  checked(c,model);
  // A different seat or a new name starts its own history.
  let version=1;
  for(const {name,strategy:s} of library)
    if(s.source.doc===d.id && s.source.seat===seat && name===model.name)
      version=Math.max(version,s.version+1);
  const entry={name:model.name,media:{},strategy:{
    id:crypto.randomUUID(),version,source:{doc:d.id,title:d.title.slice(0,200),seat},model,
  }};
  if(!validStrategyEntry(entry))throw Error("请检查作品和策略名称，或另取名称保存。");
  return entry;
}

// Only uniquely addressable names can be selected. Ambiguous matches must be
// resolved by the designer, not by taking the first row or deleting a rule.
function unique(names:string[]) {
  const count=new Map<string,number>();
  for(const name of names){
    const key=name.trim();
    if(key && key.length<=1000)count.set(key,(count.get(key)??0)+1);
  }
  return [...count].filter(([,n])=>n===1).map(([key])=>key);
}
export function strategyOptions(c:Scenario){
  return {
    action:unique(c.phases.flatMap(p=>p.bid?[]:p.moves.map(m=>m.name))),
    resource:unique(c.resources.map(r=>r.name)),
  };
}

function signature(d:Draft,c:Scenario){
  return JSON.stringify([d.id,d.arena,c.players,c.profile,c.resources,c.phases]);
}
export function previewStrategy(d:Draft,entry:StrategyEntry,seat:number,mapping:StrategyMapping={}){
  if(!d.sequence || !validStrategyEntry(entry))throw Error("请打开包含机制的作品再使用策略。");
  const c=scenario(d,d.sequence), before=current(c,d,seat);
  const next={...entry.strategy.model};
  for(const k of ["action","resource"] as const){
    const choice=mapping[k];
    if(!next[k] || choice===undefined)continue;
    if(choice==="") delete next[k]; // only an explicit “remove preference”
    else next[k]=choice;
  }
  checked(c,next);
  const original=signature(d,c);
  return {before,after:{...next},seat,commit(target:Draft) {
    if(!target.sequence || signature(target,scenario(target,target.sequence))!==original)
      throw Error("对局或策略已变化，请返回并重新预览。");
    assignStrategy(target,c.players,seat,{...next});
  }};
}
