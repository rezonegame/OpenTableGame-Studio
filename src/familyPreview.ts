import { mergeDesign } from "./familyMerge.ts";
import { checkFamily } from "./familyCheck.ts";
import { dependencyIssues, design, layer, locked, restoreGame, type Game } from "./family.ts";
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
export function inputs(base:Game,all:Game[],selection:Selection){
  const root=locked(base), entries=all.filter(layer);
  const issues=dependencyIssues(base,entries,selection.selected);
  const enabled=new Set(selection.selected);
  const layers=entries.filter(d=>enabled.has(d.family.key)).map(d=>({
    id:d.family.key,name:d.title,draft:design(d),
    kind:d.family.kind,requires:d.family.requires,excludes:d.family.excludes,
  }));
  if(selection.current)layers.push({id:"current",name:"基础版新改动",draft:design(base),
    kind:"base",requires:[],excludes:[]});
  layers.sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0);
  return {root,layers,issues};
}
export function preview(base:Game,all:Game[],selection:Selection){
  const {root,layers,issues}=inputs(base,all,selection);
  const merge=mergeDesign(root,layers,selection.choices);
  const check=checkFamily(root,merge.draft);
  const pending=merge.conflicts.filter(x=>!x.chosen).length;
  const count=pending+check.errors.length+issues.length;
  return {...merge,check,issues,pending,count};
}
// A decision belongs to these exact input designs. Reloading a named recipe
// cannot silently select an old winner after a rule or even a quantity changed.
export async function signature(base:Game,all:Game[],selection:Selection){
  const {root,layers}=inputs(base,all,selection);
  const value=JSON.stringify([base.family.edition,business(root),selection.current,[...selection.selected].sort(),
    layers.map(({draft,...meta})=>[meta,business(draft)])]);
  const digest=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,"0")).join("");
}
export async function reopen(base:Game,all:Game[],mix:Game){
  const r=mix.family.recipe;
  if(!r||mix.family.group!==base.family.group)throw Error("这份组合不属于当前家族。");
  const s={selected:[...r.selected],current:r.current,choices:{} as Selection["choices"]};
  const live=await signature(base,all,s)===r.stamp;
  if(live)s.choices=Object.fromEntries(r.choices);
  const missing=s.selected.some(id=>!all.some(d=>d.family.key===id&&layer(d)));
  return {selection:s,live,missing};
}
export async function materialize(base:Game,all:Game[],selection:Selection,title:string):Promise<Game>{
  const before=JSON.stringify(selection);
  const stamp=await signature(base,all,selection);
  const result=preview(base,all,selection);
  if(result.count)throw Error("请先处理依赖、冲突和兼容性问题。");
  const applied=new Map(result.changes.map(v=>[v.key,v]));
  const choices=Object.entries(selection.choices);
  for(const [k,id] of choices){
    const item=applied.get(k);
    if(!item||id!=="base"&&!item.options.some(o=>o.id===id))
      throw Error("来源已变化，请重新核对这套组合。");
  }
  const output=restoreGame(result.draft,{
    kind:"mix",name:base.family.name,key:crypto.randomUUID(),edition:base.family.edition,
    group:base.family.group,origin:base.title.slice(0,180),requires:[],excludes:[],
    recipe:{selected:[...selection.selected].sort(),current:selection.current,stamp,choices},
  },title);
  if(await signature(base,all,selection)!==stamp||JSON.stringify(selection)!==before)
    throw Error("预演内容已变化，请核对后再保存。");
  return output;
}
export function notes(base:Game,all:Game[],selection:Selection){
  const p=preview(base,all,selection);
  const line=(v:string)=>literal(v.replace(/[\r\n]+/g," "));
  const lines=["# "+line(base.family.name)+" · 组合预演","基础版 "+line(base.family.edition)+
    (selection.current?" · 含当前改动":" · 锁定快照"),"启用 · "+(all.filter(d=>selection.selected.includes(d.family.key)).map(d=>line(d.title)).join("、")||"仅基础版"),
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
