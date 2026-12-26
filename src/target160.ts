import { manifestRow, type Draft } from "./model.ts";
import { effectText, scenario } from "./engine.ts";
import { plan } from "./atlas.ts";
import { amountOf, countResult, refreshCounts, render } from "./variables.ts";

export const targetKinds={
  card:"卡牌", note:"画板对象", rule:"规则段落", move:"机制行动", tile:"板块与配件", price:"共享价格",
};
type Kind=keyof typeof targetKinds;
type Anchor={kind:Kind; id:string};
type Delta={id:string;name:string;delta:number};
export type TargetSnapshot=Anchor & {
  label:string;
  text:string;
  resolved?:string;
  effects?:Delta[];
};
export type TargetChangeSet={before:TargetSnapshot;after?:TargetSnapshot;impact:string};
export type TargetLocation={tool:number;id?:string;stage?:number;action?:number};
const maxLength=65536;
const str=(s:unknown):s is string=>typeof s==="string" && s.length<=maxLength;
function validSnapshot(s:any):s is TargetSnapshot{
  return !!s && typeof s.kind==="string" && Object.hasOwn(targetKinds,s.kind) &&
    str(s.id) && !!s.id && str(s.label) && str(s.text) &&
    (s.resolved===undefined || str(s.resolved)) &&
    (s.kind==="price" ? s.id==="price" && /^[1-9]\d{0,3}$/.test(s.text) : true) &&
    (s.kind==="rule" ? /^(?:-1|\d+):\d+$/.test(s.id) : true) &&
    (s.kind==="move" ? /^\d+:\d+$/.test(s.id) && Array.isArray(s.effects) &&
      s.effects.length<=32 && s.effects.every((v:Delta)=>!!v&&str(v.id)&&str(v.name)&&
        Number.isSafeInteger(v.delta)&&Math.abs(v.delta)<=9999) : s.effects===undefined);
}
export function validTargetChange(x:unknown):x is TargetChangeSet{
  const t=x as TargetChangeSet;
  return !!t && validSnapshot(t.before) && str(t.impact) && (t.after===undefined ||
    (validSnapshot(t.after) && t.after.id===t.before.id && t.after.kind===t.before.kind &&
     t.after.label===t.before.label));
}

function lineAt(d:Draft,id:string){
  const [chapter,line]=id.split(":").map(Number);
  const c=chapter===-1?undefined:d.chapters?.[chapter];
  const lines=(chapter===-1?d.rules:c?.body)?.split("\n");
  if(!lines?.[line]?.trim())return;
  const label=(c?.name||"主规则")+" · 第 "+(line+1)+" 行";
  return {chapter,line,lines,label,text:lines[line].replace(/\r$/,"")};
}

export function targetOptions(d:Draft,kind:Kind){
  const rows:{id:string;name:string}[]=[];
  if(kind==="rule"){
    [d.rules,...(d.chapters??[]).map(c=>c.body)].forEach((body,i)=>{
      const name=i===0?"主规则":d.chapters![i-1].name;
      body.split("\n").forEach((s,j)=>{
        if(s.trim())rows.push({id:(i-1)+":"+j,name:name+" · "+(j+1)+" · "+s.trim().slice(0,100)});
      });
    });
  }else if(kind==="move"){
    d.sequence?.phases.forEach((p,i)=>p.moves.forEach((m,j)=>
      rows.push({id:i+":"+j,name:(i+1)+" · "+p.name+" / "+m.name})));
  }else if(kind==="price")rows.push({id:"price",name:"共享价格"});
  else for(const t of kind==="tile"?d.atlas?.tiles??[]:d.items.filter(v=>v.kind===kind)){
    rows.push({id:t.id,name:(rows.length+1)+" · "+(t.title||"未命名")});
  }
  return rows;
}

// Keep only the selected source and its evaluated text. Never embed an entire
// draft, material library or simulation trace inside a decision.
export function currentTarget(d:Draft,{kind,id}:Anchor):TargetSnapshot|undefined{
  if(kind==="price")return {kind,id:"price",label:"交易价格 · 金币",text:String(d.price)};
  if(kind==="move"){
    const [stage,action]=id.split(":").map(Number);
    const s=d.sequence, phase=s?.phases[stage], move=phase?.moves[action];
    if(!s || !phase || !move || phase.bid)return;
    const c=scenario(d,s);
    const effects=move.effects.flatMap(e=>{
      const r=s.resources.find(r=>r.id===e.id);
      if(!r||e.price||move.effects.filter(v=>v.id===e.id).length!==1)return [];
      return [{id:e.id,name:r.name,delta:e.delta}];
    });
    return {kind,id,label:phase.name+" / "+move.name,text:effectText(c,c.phases[stage].moves[action]),effects};
  }
  const t=kind==="rule"?lineAt(d,id):kind==="tile"?d.atlas?.tiles.find(v=>v.id===id):
    d.items.find(v=>v.id===id&&v.kind===kind);
  if(!t)return;
  const text=t.text, resolved=render(d,text,"price" in t?t.price:undefined);
  return {kind,id,label:"label" in t?t.label:t.title,text,...(text===resolved?{}:{resolved})};
}
export function targetLocation(d:Draft,s:TargetSnapshot):TargetLocation|undefined{
  const live=currentTarget(d,s);
  if(!live || ((s.kind==="move"||s.kind==="rule") && live.label!==s.label))return;
  if(s.kind==="move"){
    const [stage,action]=s.id.split(":").map(Number);
    return {tool:11,stage,action};
  }
  if(s.kind==="price")return {tool:1};
  if(s.kind==="rule")return {tool:2};
  return {tool:s.kind==="tile"?7:s.kind==="note"?0:1,id:s.id};
}
export function sameTarget(a:TargetSnapshot,b:TargetSnapshot){
  return a.kind===b.kind && a.id===b.id && a.label===b.label && a.text===b.text &&
    a.resolved===b.resolved && a.effects?.length===b.effects?.length &&
    (!a.effects || a.effects.every((e,i)=>{
      const v=b.effects?.[i];
      return !!v && e.id===v.id && e.name===v.name && e.delta===v.delta;
    }));
}
export function snapshotNow(d:Draft,t?:TargetChangeSet):TargetChangeSet|undefined{
  if(!t || !targetLocation(d,t.before))return;
  const before=currentTarget(d,t.before)!;
  return validSnapshot(before)?{before,impact:""}:undefined;
}
function tokens(text:string){
  return JSON.stringify(text.match(/\[\[[^\]\n]+\]\]|\{\{桌面\}\}|\{[^{}\n]*\}/gu)??[]);
}
function impact(d:Draft,next:Draft,b:TargetSnapshot){
  if(b.kind==="note")return "只改画板正文。已生成的原型保留原样。";
  if(b.kind==="rule")return "仅更新这段规则。已印的规则书请核对后补打。";
  const history=d.sequence?.run?"旧推演仍可回放。":"";
  if(b.kind==="move")return "只改这条行动。「流程」引用随之更新，卡面文字需另核对。"+history;
  const parts:string[]=[];
  if(b.kind==="price"||b.kind==="card"){
    let changed=0,pending=0;
    for(const [i,p] of d.items.entries()){
      if(p.kind!=="card"||(b.kind==="card"&&p.id!==b.id))continue;
      const after=manifestRow(next,next.items[i]);
      const old=manifestRow(d,p);
      if(old.key===after.key&&old.total===after.total)continue;
      changed++;
      pending+=after.n;
    }
    if(changed)parts.push("卡牌 "+changed+" 款，待印 "+pending+" 张");
    if(b.kind==="card"&&!changed)parts.push("当前印面未变，请核对版式是否引用了正文");
  }
  if(d.atlas&&(b.kind==="price"||b.kind==="tile")){
    const old=new Map(plan(d).rows.map(row=>[row.id,row]));
    let tiles=0,boards=0;
    for(const row of plan(next).rows){
      const prev=old.get(row.id);
      if(prev?.key===row.key && prev.total===row.total)continue;
      if(row.id.startsWith("tile/"))tiles+=row.pending;
      else boards+=row.pending;
    }
    if(tiles)parts.push("散件待印 "+tiles+" 件");
    if(boards)parts.push("版图待印 "+boards+" 份");
    if(b.kind==="tile"&&next.atlas?.tiles.find(t=>t.id===b.id)?.layout &&
      !next.atlas.tiles.find(t=>t.id===b.id)?.layout?.layers.some(l=>!l.hidden&&l.kind==="text"&&l.text.includes("{内容}")))
      parts.push("版式未引用正文，请另核对印面");
  }
  if(b.kind==="price")parts.push("同步价格引用，保留单卡特价。"+history);
  return parts.join(" · ")||"制作清单没有新增待印件。";
}

// Build a copy of just the edited path and leave the live draft untouched
// until every field and the impact visible in the preview have been rechecked.
function prepare(d:Draft,b:TargetSnapshot,value:string,effect?:string){
  const current=currentTarget(d,b);
  if(!current||!sameTarget(current,b))throw Error("原稿已更改或移除，请重新选择关联对象。");
  const next={...d};
  let commit:()=>void;
  if(b.kind==="move"||b.kind==="price"){
    if(!/^-?\d+$/.test(value) || Math.abs(Number(value))>9999)throw Error("请填写 -9999 到 9999 之间的整数。");
    const n=Number(value);
    if(b.kind==="price"){
      if(n<1)throw Error("共享价格至少为 1。");
      if(d.bindings?.some(t=>t.name==="价格"))throw Error("价格关联了其他文档，请先在共享变量中核对来源。");
      next.price=n;
      next.items=d.items.map(t=>t.countLink&&!t.countLink.override?{...t}:t);
      for(const p of next.items){
        if(p.countLink&&!p.countLink.override&&countResult(next,p.countLink.formula)===undefined)
          throw Error("「"+p.title+"」的张数公式超出范围。");
        if(p.flow?.binding&&!p.flow.override&&amountOf(next,p)===null)
          throw Error("「"+p.title+"」的数量公式超出范围。");
      }
      refreshCounts(next);
      commit=()=>{d.price=n;refreshCounts(d)};
    }else{
      const [i,j]=b.id.split(":").map(Number);
      const s=d.sequence!,phase=s.phases[i],move=phase.moves[j];
      const old=move.effects.find(t=>t.id===effect);
      if(!old||old.price||!b.effects?.some(t=>t.id===effect))
        throw Error("请选择一项可独立修改的资源变化量。");
      const phases=s.phases.slice(),moves=phase.moves.slice();
      moves[j]={...move,effects:move.effects.map(t=>t===old?{...t,delta:n}:t)};
      phases[i]={...phase,moves};
      next.sequence={...s,phases};
      commit=()=>{old.delta=n};
    }
  }else{
    if(!value.trim())throw Error("请保留一段有效文字。");
    if(tokens(value)!==tokens(b.text))throw Error("请保留原有变量、公式和引用标记。需变更绑定时请打开原编辑器。");
    if(b.kind==="rule"){
      if(/[\n\r]/.test(value))throw Error("这里只改一行，增删段落请打开规则书。");
      const {chapter,line,lines}=lineAt(d,b.id)!;
      lines[line]=value+(lines[line].endsWith("\r")?"\r":"");
      const body=lines.join("\n");
      if(chapter===-1){
        next.rules=body;
        commit=()=>{d.rules=body};
      }else{
        const c=d.chapters![chapter];
        next.chapters=d.chapters!.map(t=>t===c?{...t,body}:t);
        commit=()=>{c.body=body};
      }
    }else if(b.kind==="tile"){
      const a=d.atlas!,t=a.tiles.find(t=>t.id===b.id)!;
      next.atlas={...a,tiles:a.tiles.map(v=>v===t?{...t,text:value}:v)};
      commit=()=>{t.text=value};
    }else{
      const p=d.items.find(t=>t.id===b.id)!;
      if(p.reference?.live)throw Error("正文正在跟随其他文档，请先在原编辑器中处理引用。");
      next.items=d.items.map(t=>t===p?{...p,text:value}:t);
      commit=()=>{p.text=value};
    }
  }
  const after=currentTarget(next,b)!;
  if(!validSnapshot(after))throw Error("关联内容过长，请在原编辑器修改。");
  if(sameTarget(b,after))throw Error("请填写与原稿不同的内容，或取消同时修改。");
  return {change:{before:b,after,impact:impact(d,next,b)},commit};
}
export function previewTargetChange(d:Draft,b:TargetSnapshot,value:string,effect?:string):TargetChangeSet{
  return prepare(d,b,value,effect).change;
}
export function applyTargetChange(d:Draft,t?:TargetChangeSet){
  if(t===undefined)return;
  if(!validTargetChange(t))throw Error("关联内容无效，请重新选择。");
  const {before,after}=t;
  if(!after)return; // A note can point at an older, now unavailable source.
  const field=after.effects?.find((v,i)=>v.delta!==before.effects?.[i]?.delta);
  const {change,commit}=prepare(d,before,field?String(field.delta):after.text,field?.id);
  if(!sameTarget(change.after,after)||change.impact!==t.impact)throw Error("修改范围已变化，请重新核对预览。");
  commit();
}
