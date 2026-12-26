import {
  attachProject, dependencyIssues, design, layer, locked, restoreGame, withDependencies, type Game,
} from "./family.ts";
import { checkFamily, type FamilyCheck } from "./familyCheck.ts";
import { mergeDesign, type FamilyChange } from "./familyMerge.ts";
import { maxEditions, validTag, type EditionEntry } from "./familyTag.ts";
import { validateDraft, type Draft } from "./model.ts";

export type EditionChoices=Record<string,Record<string,string>>;
export type EditionRow={
  game:Game; draft:Draft; changes:FamilyChange[]; conflicts:FamilyChange[];
  check:FamilyCheck; pending:number;
};
export type EditionPlan={
  changes:FamilyChange[]; check:FamilyCheck; rows:EditionRow[]; issues:string[];
  pending:number; count:number;
};

// Unlike a local group, the lineage is carried across family package imports.
// For pre-1.9 families use the original namespace, never a mutable title.
export function lineage(base:Game){
  return base.family.lineage??base.family.group;
}

function resolutions(choices:EditionChoices,key:string){
  return Object.hasOwn(choices,key)?choices[key]:{};
}

export function editionPreview(
  base:Game,all:Game[],selected:string[],choices:EditionChoices={},
):EditionPlan{
  if(base.family.kind!=="base"||!validTag(base.family,d=>validateDraft(d,true)))
    throw Error("请先恢复完整的基础版和版本记录。");
  const previous=locked(base), revised=design(base);
  const incoming={id:"current",name:"修订基础稿",draft:revised};
  const {changes}=mergeDesign(previous,[incoming]);
  const check=checkFamily(previous,revised);
  const entries=all.filter(layer), ids=new Set(selected), issues=new Set<string>();
  const byKey=new Map(entries.map(g=>[g.family.key,g]));
  if(entries.length!==byKey.size||ids.size!==selected.length)
    issues.add("成员标识重复，请重新核对作品。");
  if(ids.size>127)issues.add("新版最多可以带入 127 个成员。");
  for(const key of ids)if(!byKey.has(key))issues.add("所选成员已移除，请重新选择。");

  const rows:EditionRow[]=[];
  for(const game of entries){
    const f=game.family;
    if(!ids.has(f.key))continue;
    if(!validTag(f,d=>validateDraft(d,true))||f.group!==base.family.group||
       f.name!==base.family.name||f.edition!==base.family.edition){
      issues.add(game.title+" 不属于当前基础版，或成员记录已损坏。");
      continue;
    }
    if(!game.title.trim())issues.add("有未命名成员，请先填写作品名称。");
    // Two competing expansions can both move forward. Exclusions matter
    // only inside the prerequisites that a single member needs to function.
    const required=withDependencies(entries,[f.key]);
    for(const id of f.requires)if(!ids.has(id)&&byKey.has(id))
      issues.add(game.title+" 需要同时带入「"+byKey.get(id)!.title+"」。");
    for(const problem of dependencyIssues(base,entries,required))issues.add(problem);

    const old=design(game), picked=resolutions(choices,f.key);
    const merged=mergeDesign(previous,[incoming,{id:f.key,name:game.title,draft:old}],picked);
    merged.draft.title=game.title;
    merged.draft.tool=game.tool;
    const available=new Map(merged.changes.map(c=>[c.key,c.options]));
    for(const [path,id] of Object.entries(picked)){
      const options=available.get(path);
      if(!options||id!=="base"&&!options.some(o=>o.id===id))
        issues.add(game.title+" 的改动已变化，请重新核对选择。");
    }
    const pending=merged.conflicts.filter(c=>!c.chosen).length;
    rows.push({game,...merged,pending,check:checkFamily(old,merged.draft)});
  }
  const pending=rows.reduce((n,r)=>n+r.pending,0);
  const count=pending+issues.size+check.errors.length+rows.reduce((n,r)=>n+r.check.errors.length,0);
  return {changes,check,rows,issues:[...issues],pending,count};
}

// Re-evaluate the inputs after yielding to Web Crypto. A completed asynchronous
// operation must never write a decision over a different source revision.
function snapshot(base:Game,all:Game[],selected:string[],choices:EditionChoices,edition:string){
  const ids=new Set(selected);
  const rows=all.filter(g=>layer(g)&&ids.has(g.family.key))
    .sort((a,b)=>a.family.key<b.family.key?-1:1);
  const parent=base.family;
  return JSON.stringify([
    lineage(base),parent.name,parent.edition,parent.history?.at(-1)?.stamp,edition,
    parent.lock,parent.updates,design(base),[...selected].sort(),
    rows.map(g=>{
      const f=g.family;
      return [f.key,f.kind,f.name,f.edition,f.requires,f.excludes,f.updates,design(g),
        Object.entries(resolutions(choices,f.key)).sort(([a],[b])=>a<b?-1:1)];
    }),
  ]);
}

export async function evolve(
  base:Game,all:Game[],selected:string[],choices:EditionChoices,edition:string,note="",
):Promise<Game[]>{
  const to=edition.trim(), parent=base.family;
  if(!to||to.length>48)throw Error("新版本名称应为 1 至 48 个字符。");
  if(note.trim().length>500)throw Error("版本说明请控制在 500 个字符以内。");
  const plan=editionPreview(base,all,selected,choices);
  const history=parent.history??[];
  if(to===parent.edition||history.some(r=>r.from===to))
    throw Error("这个版本名称已经用过，请填写新的版本名称。");
  if(plan.count)throw Error("请先核对成员依赖、冲突和兼容性问题。");

  const identity=()=>JSON.stringify([base.id,base.project?.id,base.family.group,
    all.filter(g=>selected.includes(g.family.key)).map(g=>[g.id,g.family.group])]);
  const scope=identity();
  const before=snapshot(base,all,selected,choices,to);
  const bytes=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(before));
  if(scope!==identity()||before!==snapshot(base,all,selected,choices,to))
    throw Error("来源或选择已变化，请重新预演。");
  const stamp=Array.from(new Uint8Array(bytes),v=>v.toString(16).padStart(2,"0")).join("");
  const entry:EditionEntry={
    from:parent.edition,to,date:Date.now(),note:note.trim(),changes:plan.changes.length,stamp,
    members:plan.rows.map(r=>({
      key:r.game.family.key,title:r.game.title.trim().slice(0,180),conflicts:r.conflicts.length,
      overrides:Object.values(resolutions(choices,r.game.family.key)).filter(v=>v!=="current").length,
    })),
  };
  const group=crypto.randomUUID(), root=design(base);
  root.title=parent.name+" · 基础版 "+to;
  const next=restoreGame(root,{
    group,key:"base",kind:"base",name:parent.name,edition:to,origin:base.title.trim().slice(0,180)||undefined,
    requires:[],excludes:[],lock:JSON.stringify(root),updates:parent.updates,
    lineage:lineage(base),history:[...history,entry].slice(-maxEditions),
  },root.title);
  // A recipe names decisions against one precise input set. It remains with
  // the old edition. Each migrated member keeps its stable key and relations.
  return [next,...plan.rows.map(({game,draft})=>{
    const f=game.family;
    return restoreGame(draft,{
      group,key:f.key,name:parent.name,edition:to,kind:f.kind,requires:f.requires,excludes:f.excludes,
      origin:f.origin,updates:f.updates,
    },game.title);
  })].map(g=>attachProject(base,g));
}
