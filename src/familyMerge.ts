import type { Draft } from "./model.ts";
import { blank } from "./atlas.ts";
import { refreshCounts } from "./variables.ts";

export type FamilyLayer = { id: string; name: string; draft: Draft };
export type FamilyChange = {
  key: string;
  label: string;
  group: string;
  before: string;
  options: { id: string; name: string; value: string }[];
  chosen?: string;
};
type Source = { id: string; name: string; value: unknown };
type Row = Record<string, unknown>;
type Index = (row: unknown) => string | undefined;
type Spec =
  | { kind: "list"; index: Index; entry?: Spec; named?: boolean }
  | { kind: "map"; fields: Record<string, Spec> }
  | { kind: "cells" };
const map = (fields: Record<string, Spec> = {}): Spec => ({ kind: "map", fields });
const isRow = (v: unknown): v is Row => !!v && typeof v==="object" && !Array.isArray(v);
const read = (v: unknown, k: string) => isRow(v) && Object.hasOwn(v,k) ? v[k] : undefined;
const string = (v: unknown) => typeof v==="string" ? v : undefined;
const id:Index = v => string(read(v,"id"));
const name:Index = v => string(read(v,"name"));
const list = (index: Index, entry?: Spec): Spec => ({kind:"list", index, entry, named:index===name});
const edge: Index = v => Array.isArray(v) ? JSON.stringify([...v].sort()) : undefined;
const route: Index = v => edge([read(v,"from"),read(v,"to")]);
const cells:Spec = {kind:"cells"};
const setup = map({profiles:list(name,map({cards:map()})), supplies:list(id,map())});
const atlas = map({tiles:list(id,map()),square:cells,hex:cells,grids:map()});
const moves = list(name,map({effects:list(id)}));
const sequence = map({
  resources:list(id,map()), phases:list(name,map({moves})),
  triggers:list(v=>JSON.stringify([read(v,"card"),read(v,"id")])),
  recycle:list(string), floors:list(id),
});

// Only these top-level fields participate. A play log, document identifier or
// print history never wins over the base by virtue of being in a newer file.
const domains: [string, string, string, Spec?][] = [
  ["price","经济与变量","共享价格"], ["coins","经济与变量","起始金币"],
  ["variables","经济与变量","变量",list(name,map())],
  ["items","卡牌与画板","对象",list(id,map())], ["links","卡牌与画板","连线",list(edge)],
  ["routes","卡牌与画板","资源转移",list(route,map())], ["ink","卡牌与画板","笔迹"],
  ["stage","卡牌与画板","图层与区域",map({hidden:list(string),muted:list(string),skip:list(string)})],
  ["atlas","版图与配件","版图",atlas],
  ["rules","规则","规则正文"], ["chapters","规则","规则章节",list(name,map())],
  ["terms","规则","术语",list(name,map())],
  ["sequence","机制","回合流程",sequence],
  ["setup","开局","开局配置",setup],
  ["back","制作","通用牌背"], ["press","制作","打印规格"],
  ["assets","素材","素材引用",list(string)], ["media","素材","图片",map()],
  ["templates","素材","版式模板",list(v=>id(v)?"id:"+id(v):name(v)?"name:"+name(v):undefined,map())],
  ["arena","自动试玩","玩家与策略"], ["methods","设计方法","设计方法",list(name)],
];
const labels:Record<string,string> = {
  title:"名称", name:"名称", text:"正文", price:"单价", category:"分类", pile:"牌堆",
  layout:"排版", back:"牌背", n:"数量", countLink:"数量公式", kind:"类型", flow:"资源属性",
  x:"横坐标",y:"纵坐标",layer:"图层",area:"区域",templateId:"版式引用", sourceId:"原型来源",
  issue:"待验证问题", layers:"图层",size:"字号",width:"宽度",height:"高度",color:"颜色", part:"配件类型", cut:"裁切", perPlayer:"按人数制作",
  shape:"形状", tiles:"配件", free:"自由版图", square:"方格", hex:"六角格", grids:"网格规格",
  hidden:"隐藏图层",muted:"不输出图层",skip:"不输出区域",
  value:"数值",body:"章节内容",meaning:"释义",rounds:"轮数",rotate:"轮换先手",goal:"胜利分数",
  resources:"资源",phases:"阶段",review:"人工裁定",hand:"起始手牌",triggers:"卡牌触发",
  recycle:"弃牌洗回",floors:"共同失败",shared:"全桌共享",start:"起始值",weight:"分数权重",limit:"上限",
  moves:"行动",effects:"资源效果",once:"仅先手",required:"必须执行",bid:"暗标",draw:"抽牌堆",
  play:"出牌",amount:"抽牌数量",profiles:"开局方案",selected:"选中方案",mode:"制作模式",supplies:"供应品",
  players:"人数",coins:"金币",tables:"桌数",bank:"银行金币",fixed:"固定总量",cards:"卡牌张数",
  per:"每人数量",extra:"额外数量",print:"制作",table:"桌面布局",
  cost:"消耗",gain:"获得",threshold:"门槛",chance:"概率",miss:"失败损失",
};
const clip = (s:string,n=180) => s.length<=n ? s : s.slice(0,n-1)+"…";
function describe(v:unknown):string {
  if(v===undefined)return "无";
  if(v===null)return "沿用默认值";
  if(typeof v==="boolean")return v?"是":"否";
  if(typeof v==="string")return v.startsWith("data:image/")?"图片 · "+v.length+" 个字符":clip(v||"空白");
  if(Array.isArray(v))return clip(v.length+" 项 · "+v.slice(0,6).map(x=>read(x,"title")??name(x)??describe(x)).join("、"));
  if(!isRow(v))return String(v);
  if(Array.isArray(v.layers))return clip(v.width+" × "+v.height+" mm · "+v.layers.length+" 个图层 · "+
    v.layers.map(l=>read(l,"text")||read(l,"color")).filter(Boolean).join("、"));
  if(Array.isArray(v.cells)){
    const grid=isRow(v.grid)?v.grid:{cols:4,rows:6,size:40};
    return grid.cols+" × "+grid.rows+" 格 · "+grid.size+" mm · 已放置 "+v.cells.filter(Boolean).length+" 格";
  }
  if(typeof v.n==="number" && Object.hasOwn(v,"countLink")) {
    const formula=read(v.countLink,"formula");
    return v.n+" 张"+(formula?" · "+(read(v.countLink,"override")?"覆盖":"公式")+" "+formula:"");
  }
  if(typeof v.delta==="number")return "至少 "+v.min+" · 变化 "+(v.price?"扣除共享价格":v.delta);
  if(v.title!==undefined)return clip([v.title,v.n!==undefined?"数量 "+v.n:"",v.text].filter(Boolean).join(" · "));
  return clip(JSON.stringify(v,(_,x)=>typeof x==="string"&&x.startsWith("data:image/")?"图片":x));
}

// Record key order is insignificant. Array order is significant, including
// ordered moves (the first legal move can be a strategy).
function equal(a:unknown,b:unknown):boolean {
  if(a===b)return true;
  if(Array.isArray(a))return Array.isArray(b)&&a.length===b.length&&a.every((v,i)=>equal(v,b[i]));
  if(!isRow(a)||!isRow(b))return false;
  const keys=Object.keys(a);
  return keys.length===Object.keys(b).length && keys.every(k=>Object.hasOwn(b,k)&&equal(a[k],b[k]));
}

// A long rules paragraph or deep layout can share the same opening lines in
// both previews. Show the first differing field and a window around the edit.
function preview(values:unknown[]) {
  const parts:string[]=[];
  let rows=values;
  for(let level=0;level<7;level++){
    if(rows.every(Array.isArray)){
      const i=rows[0].findIndex((v:unknown,i:number)=>rows.some(row=>!equal(v,(row as unknown[])[i])));
      if(i<0)break;
      parts.push("第 "+(i+1)+" 项");
      rows=rows.map(row=>row[i]);
    }else if(rows.every(isRow)){
      const keys=new Set(rows.flatMap(row=>Object.keys(row)));
      const fields=[...keys].filter(k=>rows.some(r=>!equal(read(rows[0],k),read(r,k))));
      if(fields.length!==1)break;
      const k=fields[0];
      parts.push(clip(Object.hasOwn(labels,k)?labels[k]:k,32));
      rows=rows.map(row=>read(row,k));
    }else break;
  }
  let start=0;
  if(rows.every((v):v is string=>typeof v==="string"&&!v.startsWith("data:image/"))){
    for(let i=0;i<rows[0].length;i++){
      if(rows.some(s=>s[i]!==rows[0][i]))break;
      start=Math.max(0,i-36);
    }
  }
  return rows.map(row=>clip((parts.length?parts.join(" · ")+" · ":"")+
    (start && typeof row==="string"?"…"+row.slice(start):describe(row))));
}

function indexRows(rows:unknown[],index:Index){
  const out=new Map<string,unknown>();
  for(const row of rows){
    const k=index(row);
    if(!k || out.has(k))return;
    out.set(k,row);
  }
  return out;
}

// Anchor insertions before the next surviving original row. Consecutive new
// ranges from different layers are ordered by source ID, never by load order.
// If positional constraints disagree, take the whole list to review.
function arrange(lists:unknown[][],spec:Extract<Spec,{kind:"list"}>) {
  const maps:Map<string,unknown>[]=[];
  for(const rows of lists){
    const entries=indexRows(rows,spec.index);
    if(!entries)return;
    maps.push(entries);
  }
  const base=maps[0], added=new Set<string>(), slots=new Map<string,string[]>();
  for(const m of maps.slice(1)){
    const pending:string[]=[];
    let inserts=false,existing=0;
    function flush(key:string){
      if(!pending.length)return;
      const rows=slots.get(key)??[];
      for(const k of pending)rows.push(k);
      slots.set(key,rows);
      pending.length=0;
    }
    for(const key of m.keys()){
      if(base.has(key)){existing++;flush(key)}
      else if(!added.has(key)){pending.push(key);added.add(key);inserts=true}
    }
    // A name is only a proxy for identity. A rename looks like delete + add.
    if(spec.named && inserts && existing<base.size)return;
    flush("");
  }
  const keys:string[]=[];
  for(const k of [...base.keys(),""]){
    for(const child of slots.get(k)??[])keys.push(child);
    if(k)keys.push(k);
  }
  const order=new Map(keys.map((k,i)=>[k,i]));
  for(const m of maps){
    let last=-1;
    for(const k of m.keys()){
      const i=order.get(k)!;
      if(i<=last)return;
      last=i;
    }
  }
  return {maps,keys};
}

type Field={path:string[];label:string;group:string};
function sub(field:Field,key:string,label:string):Field {
  return {...field,path:[...field.path,key],label:field.label+" · "+clip(label,50)};
}
function project(d:Draft,k:string){
  // In the v1 format the active profile's layout lives at the top level.
  if(k==="setup")return d.setup||d.table?{...d.setup,...(d.table?{table:d.table}:{})}:undefined;
  if(k==="sequence" && d.sequence) {
    const {run,branches,...sequence}=d.sequence;
    return sequence;
  }
  return read(d,k);
}

export function mergeDesign(
  base:Draft, layers:FamilyLayer[], resolutions:Record<string,string>={},
):{draft:Draft;changes:FamilyChange[];conflicts:FamilyChange[]}{
  const sorted=layers.slice().sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0);
  if(sorted.some((l,i)=>!l.id || l.id==="base" || l.id===sorted[i-1]?.id))
    throw Error("请核对扩展标识，不能留空、重复或使用 base。");
  const changes:FamilyChange[]=[], conflicts:FamilyChange[]=[];
  const names=new Map<string,string>();
  for(const d of [base,...sorted.map(l=>l.draft)]){
    for(const p of [...d.items,...d.atlas?.tiles??[]])if(!names.has(p.id))names.set(p.id,p.title);
    for(const r of d.sequence?.resources??[])if(!names.has(r.id))names.set(r.id,r.name);
  }
  function atom(at:Field,old:unknown,edits:Source[]){
    const key=JSON.stringify(at.path);
    const conflict=edits.some(e=>!equal(e.value,edits[0].value));
    const requested=Object.hasOwn(resolutions,key)?resolutions[key]:undefined;
    const match=edits.find(e=>e.id===requested);
    const chosen=requested==="base"?"base":match?.id??(conflict?undefined:edits[0].id);
    const values=[old,...edits.map(e=>e.value)];
    let descriptions=values.map(describe);
    if(at.path[0]==="atlas" && at.path.length===3 && ["square","hex"].includes(at.path[1])){
      descriptions=values.map(v=>typeof v==="string"?clip(names.get(v)??(v||"空格")):describe(v));
    } else if(values.some((v,i)=>descriptions[i].endsWith("…") ||
        (descriptions.indexOf(descriptions[i])!==i && !equal(values[descriptions.indexOf(descriptions[i])],v)))){
      descriptions=preview(values);
    }
    const row:FamilyChange={
      key,group:at.group,label:clip(at.label,160),before:descriptions[0],
      options:edits.map(({id,name,value},i)=>({id,name,value:value===undefined?"移除":descriptions[i+1]})),
      chosen,
    };
    changes.push(row);
    if(conflict)conflicts.push(row);
    // Unresolved rows leave the original value visible in the inspection copy.
    return chosen&&chosen!=="base"?(match??edits[0]).value:old;
  }

  function walk(at:Field,old:unknown,inputs:Source[],spec?:Spec):unknown {
    const edits=inputs.filter(e=>!equal(e.value,old));
    if(!edits.length)return old;
    const decide=()=>atom(at,old,edits);
    if(!spec||edits.some(e=>e.value===undefined))return decide();
    if(spec.kind==="list"||spec.kind==="cells"){
      if((old!==undefined&&!Array.isArray(old))||edits.some(e=>!Array.isArray(e.value)))return decide();
      const lists=[old??[],...edits.map(e=>e.value)] as unknown[][];
      if(spec.kind==="cells"){
        if(!lists.every(a=>a.length===lists[0].length))return decide();
        return lists[0].map((cell,i)=>walk(sub(at,String(i),"第 "+(i+1)+" 格"),cell,
          edits.map((e,j)=>({...e,value:lists[j+1][i]}))));
      }
      const plan=arrange(lists,spec);
      if(!plan)return decide();
      const {maps,keys}=plan;
      const result:unknown[]=[];
      for(const key of keys){
        const prior=maps[0].get(key);
        const values=edits.map((e,j)=>({...e,value:maps[j+1].get(key)}));
        const row=prior??values.find(s=>s.value!==undefined)?.value;
        const label=string(read(row,"title"))||name(row)||names.get(key)||key;
        const value=walk(sub(at,key,label),prior,values,prior===undefined?undefined:spec.entry);
        if(value!==undefined)result.push(value);
      }
      return !result.length && old===undefined ? undefined : result;
    }
    // New composite values are atomic. Maps of independent entries and
    // a new board with its standard blank grid are the two exceptions.
    if(old===undefined && at.path.length===1 && spec===atlas){
      const empty=blank(), result=walk(at,empty,edits,spec);
      return equal(result,empty)?undefined:result;
    }
    if(old===undefined && at.path[0]!=="media")return decide();
    if((old!==undefined&&!isRow(old)) || edits.some(e=>!isRow(e.value)))return decide();
    if(spec===setup) {
      const selected=read(old,"selected");
      const profiles=read(old,"profiles");
      // selected is a positional index. Never silently retarget a table
      // layout to a different profile when a layer changes that selection.
      if(!Array.isArray(profiles)||typeof selected!=="number"||edits.some(e=>{
        const rows=read(e.value,"profiles");
        return !Array.isArray(rows)||read(e.value,"selected")!==selected||
          name(rows[selected])!==name(profiles[selected]);
      }))return decide();
    }
    const out:Row={...old};
    const keys=new Set(Object.keys(out));
    for(const e of edits)for(const k of Object.keys(e.value as Row))keys.add(k);
    const formula=at.path.length===2&&at.path[0]==="items"&&keys.has("countLink");
    // If row/column counts change, a cell index may refer to a new position.
    // Resolve the grid together with its cells, leaving other boards separate.
    if(spec===atlas){
      keys.delete("grids");
      const grids={...(isRow(out.grids)?out.grids:{})};
      for(const shape of ["square","hex"]){
        const board=(v:unknown)=>({grid:read(read(v,"grids"),shape),cells:read(v,shape)});
        const before=board(old);
        if(edits.every(e=>equal(board(e.value).grid,before.grid)))continue;
        keys.delete(shape);
        const choice=walk(sub(at,shape,labels[shape]+"与网格规格"),before,
          edits.map(e=>({...e,value:board(e.value)})));
        out[shape]=read(choice,"cells");
        const grid=read(choice,"grid");
        if(grid===undefined)delete grids[shape];
        else grids[shape]=grid;
      }
      if(Object.keys(grids).length)out.grids=grids;
      else if(isRow(out.grids)&&Object.keys(out.grids).length)delete out.grids;
    }
    for(const k of [...keys].sort()){
      if(formula&&k==="countLink")continue;
      const valueOf=(row:unknown)=>{
        if(formula&&k==="n"){
          // The cached printable number changes with the profile. A live,
          // unchanged formula is one value; its cache is refreshed after merge.
          const countLink=read(row,"countLink");
          const derived=isRow(countLink)&&!countLink.override&&equal(countLink,read(old,"countLink"));
          return {n:read(derived?old:row,"n"),countLink};
        }
        return read(row,k);
      };
      const field=Object.hasOwn(spec.fields,k)?spec.fields[k]:undefined;
      const label=at.path.at(-1)==="cards"?names.get(k)??k:
        Object.hasOwn(labels,k)?labels[k]:k;
      const value=walk(sub(at,k,label),valueOf(old),edits.map(e=>({...e,value:valueOf(e.value)})),
        field);
      if(formula&&k==="n"){
        out.n=read(value,"n");
        if(read(value,"countLink")===undefined)delete out.countLink;
        else out.countLink=read(value,"countLink");
      }else if(value===undefined)delete out[k];
      else Object.defineProperty(out,k,{value,writable:true,configurable:true,enumerable:true});
    }
    return old===undefined&&!Object.keys(out).length ? undefined : out;
  }

  const out:Row={...base};
  for(const [k,group,label,spec] of domains){
    const value=walk({path:[k],group,label},project(base,k),
      sorted.map(l=>({id:l.id,name:l.name,value:project(l.draft,k)})),spec);
    if(k==="setup"){
      const {table,...config}=(value??{}) as Row;
      out.table=table;
      out.setup=config.profiles?config:undefined;
    }else if(k==="sequence"&&value&&base.sequence){
      out.sequence={...value,run:base.sequence.run,branches:base.sequence.branches};
    }else out[k]=value;
  }
  // Snapshots may be reactive proxies. JSON is also their on-disk format.
  const draft:Draft=JSON.parse(JSON.stringify(out));
  refreshCounts(draft);
  return {draft,changes,conflicts};
}
