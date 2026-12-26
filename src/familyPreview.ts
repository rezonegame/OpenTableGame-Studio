import { mergeDesign } from "./familyMerge.ts";
import { checkFamily } from "./familyCheck.ts";
import { attachProject, dependencyIssues, design, layer, locked, restoreGame, type Game } from "./family.ts";
import type { Draft } from "./model.ts";
import { literal } from "./studyReport.ts";

export type Selection={selected:string[];current:boolean;choices:Record<string,string>};
export const emptySelection=():Selection=>({selected:[],current:false,choices:{}});
function business(d:Draft){
  // Switching an editor or opening its tab is not a new base edition.
  const {tool,title,...content}=d;
  return content;
}
export function baseChanged(base:Game){
  return JSON.stringify(business(design(base)))!==JSON.stringify(business(locked(base)));
}
function compatible(base:Game,d:Game){
  const f=d.family,b=base.family;
  return f.group===b.group&&f.name===b.name&&f.edition===b.edition;
}

export function inputs(base:Game,all:Game[],selection:Selection){
  const root=locked(base),entries=all.filter(layer);
  const issues=dependencyIssues(base,entries,selection.selected);
  const enabled=new Set(selection.selected);
  if(enabled.size!==selection.selected.length)issues.push("同一成员不能重复启用，请重新选择。");
  const seen=new Set<string>(),duplicate=new Set<string>();
  for(const g of entries){
    if(seen.has(g.family.key))duplicate.add(g.family.key);
    seen.add(g.family.key);
  }
  // A member key is stable through upgrades. Never substitute a same-key
  // member from a different edition, even temporarily in the preview.
  const layers=entries.filter(d=>{
    if(!enabled.has(d.family.key)||duplicate.has(d.family.key))return false;
    if(d.family.name!==base.family.name)issues.push(d.title+" 不属于当前家族。");
    return compatible(base,d);
  }).map(d=>({
    id:d.family.key,name:d.title,draft:design(d),
    kind:d.family.kind,requires:d.family.requires,excludes:d.family.excludes,
  }));
  if(selection.current)layers.push({id:"current",name:"基础版新改动",draft:design(base),
    kind:"base",requires:[],excludes:[]});
  layers.sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0);
  return {root,layers,issues};
}
type Inputs=ReturnType<typeof inputs>;
function combine({root,layers,issues}:Inputs,choices:Selection["choices"]){
  const merge=mergeDesign(root,layers,choices);
  const applied=new Map(merge.changes.map(v=>[v.key,v]));
  if(Object.entries(choices).some(([k,id])=>{
    const item=applied.get(k);
    return !item||id!=="base"&&!item.options.some(o=>o.id===id);
  }))issues=[...issues,"来源已变化，请重新核对这套组合。"];
  return {...merge,issues,pending:merge.conflicts.filter(x=>!x.chosen).length};
}
function review(data:Inputs,selection:Selection){
  const result=combine(data,selection.choices);
  const check=checkFamily(data.root,result.draft);
  const count=result.pending+check.errors.length+result.issues.length;
  return {...result,check,count};
}
export function preview(base:Game,all:Game[],selection:Selection){
  return review(inputs(base,all,selection),selection);
}

// Preserve the original 1.8/1.9 stamp for old readers. A second, optional
// digest also binds the actual decisions, ignoring cosmetic member renames
// and prerequisite order, while retaining every ordered design field.
function fingerprint(base:Game,s:Selection,{root,layers}:Inputs,decisions:boolean){
  const rows=layers.map(({draft,...meta})=>{
    if(!decisions)return [meta,business(draft)];
    const {id,kind,requires,excludes}=meta;
    return [{id,kind,requires:[...requires].sort(),excludes:[...excludes].sort()},business(draft)];
  });
  const values:unknown[]=[base.family.edition,business(root),s.current,[...s.selected].sort(),rows];
  if(decisions)values.push(Object.entries(s.choices).sort(([a],[b])=>a<b?-1:a>b?1:0));
  return JSON.stringify(values);
}
async function digest(text:string){
  const result=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(text));
  return Array.from(new Uint8Array(result),b=>b.toString(16).padStart(2,"0")).join("");
}
export async function signature(base:Game,all:Game[],selection:Selection){
  return digest(fingerprint(base,selection,inputs(base,all,selection),false));
}
export async function reopen(base:Game,all:Game[],mix:Game){
  const r=mix.family.recipe;
  if(!r||mix.family.kind!=="mix"||!compatible(base,mix))
    throw Error("这份组合不属于当前家族或基础版本。");
  const s:Selection={selected:[...r.selected],current:r.current,choices:Object.fromEntries(r.choices)};
  const recipe=JSON.stringify(r);
  const source=fingerprint(base,s,inputs(base,all,s),!!r.basis);
  const expected=r.basis??r.stamp;
  const hash=await digest(source);
  const data=inputs(base,all,s);
  const missing=s.selected.some(id=>!data.layers.some(d=>d.id===id));
  let live=!missing&&!data.issues.length&&hash===expected&&compatible(base,mix)&&
    recipe===JSON.stringify(mix.family.recipe)&&source===fingerprint(base,s,data,!!r.basis);
  if(live){
    // Old stamps did not cover choices. Missing decisions or retired paths
    // cannot silently become a different, apparently successful recipe.
    const restored=combine(data,s.choices);
    live=!restored.pending&&!restored.issues.length;
  }
  if(!live)s.choices={};
  return {selection:s,live,missing};
}
export async function materialize(base:Game,all:Game[],selection:Selection,title:string):Promise<Game>{
  const scope=()=>JSON.stringify([base.id,base.family.group,base.family.name,base.project?.id]);
  const group=scope();
  const data=inputs(base,all,selection);
  const result=review(data,selection);
  if(result.count)throw Error(result.issues[0]||"请先处理依赖、冲突和兼容性问题。");
  const source=fingerprint(base,selection,data,true);
  const [stamp,basis]=await Promise.all([digest(fingerprint(base,selection,data,false)),digest(source)]);
  const now=inputs(base,all,selection);
  if(group!==scope()||now.issues.length||source!==fingerprint(base,selection,now,true))
    throw Error("预演内容已变化，请核对后再保存。");
  return attachProject(base,restoreGame(result.draft,{
    kind:"mix",name:base.family.name,key:crypto.randomUUID(),edition:base.family.edition,
    group:base.family.group,origin:base.title.trim().slice(0,180)||undefined,requires:[],excludes:[],
    recipe:{selected:[...selection.selected].sort(),current:selection.current,stamp,basis,
      choices:Object.entries(selection.choices)},
  },title));
}
export function notes(base:Game,all:Game[],selection:Selection){
  const data=inputs(base,all,selection),p=review(data,selection);
  const line=(v:string)=>literal(v.replace(/[\r\n]+/g," "));
  const lines=["# "+line(base.family.name)+" · 组合预演","基础版 "+line(base.family.edition)+
    (selection.current?" · 含当前改动":" · 锁定快照"),"启用 · "+(data.layers.filter(g=>g.id!=="current").map(d=>line(d.name)).join("、")||"仅基础版"),
    p.count?"尚需处理 "+p.count+" 项":"可另存组合稿",
    ...[...p.issues,...p.check.errors,...p.check.warnings].map(s=>"- "+line(s)),
    "## 开局与制作",...p.check.profiles.map(v=>"- "+line(v.name)+" · "+v.players+" 人 · "+v.before+" → "+v.cards+" 张牌"),
    "## 变化与裁决"];
  const conflicts=new Set(p.conflicts.map(c=>c.key));
  for(const c of p.changes){
    const source=c.chosen==="base"?"保留基础版":c.options.find(o=>o.id===c.chosen)?.name??
      (conflicts.has(c.key)?"未裁决":c.options[0]?.name??"");
    lines.push("- "+line(c.group+" / "+c.label+" · "+c.before+" → "+c.options.map(o=>o.name+" "+o.value).join(" / ")+" · "+source));
  }
  return lines.join("\n\n")+"\n";
}
