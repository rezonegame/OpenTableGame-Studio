import { validateDraft, type Draft } from "./model.ts";
import { bankLeft, cardCount, openingHand, requirement, runCount, supplies } from "./setup.ts";
import { plan } from "./atlas.ts";
import { countResult, evaluate, amountOf, validFlow, validCount } from "./variables.ts";
import { concerns, pileName, scenario } from "./engine.ts";
import { strategyIssues } from "./strategy.ts";
import { alternate } from "./arena.ts";
import { ruleIssue, tableIssue } from "./design.ts";
import { dimensions, sheetGrid } from "./press.ts";
import type { Layout } from "./layout.ts";

export type FamilyTotals = {
  price:number; cards:number; types:number; piles:number;
  boards:number; parts:number; supplies:number; actions:number; phases:number;
};
type Difference = {name:string; before:number; after:number};
type Findings = {errors:string[]; warnings:string[]};
export type FamilyProfile = Findings & {
  name:string; players:number; cards:number; before:number;
  piles:Difference[]; supplies:Difference[];
};
export type FamilyCheck = Findings & {
  before:FamilyTotals; after:FamilyTotals; profiles:FamilyProfile[];
};

const empty = ():FamilyTotals=>({price:0,cards:0,types:0,piles:0,boards:0,parts:0,supplies:0,actions:0,phases:0});
type Amounts = Map<string,{name:string; n:number}>;
type Opening = Findings & {name:string;players:number;cards:number;piles:Amounts;supplies:Amounts};
type Inspection = Findings & {totals:FamilyTotals;profiles:Opening[]};

function differences(old:Amounts|undefined, now:Amounts):Difference[]{
  return Array.from(new Set([...now.keys(),...old?.keys()??[]]),id=>({
    name:now.get(id)?.name ?? old!.get(id)!.name,
    before:old?.get(id)?.n??0, after:now.get(id)?.n??0,
  }));
}

function boardIds(d:Draft) {
  const a=d.atlas;
  return [
    ...(a?.square.some(Boolean)?["map/square"]:[]),
    ...(a?.hex.some(Boolean)?["map/hex"]:[]),
    ...(a?.free?.objects.length?["map/free"]:[]),
  ];
}

// A broken intermediate merge can be more specific than "无效配件". Never
// mistake superseded library snapshots for images needed by the live design.
function explainInvalid(d:Draft, fallback:string) {
  const missing=new Set<string>();
  try{
    const image=(name:string,l?:Layout)=>{
      for(const x of l?.layers??[])if(x.kind==="image" && !Object.hasOwn(d.media??{},x.text))
        missing.add(name+" · 缺少图片 "+x.text);
    };
    const templates=new Set(d.templates?.map(t=>t.id));
    const pieces=new Set(d.items.map(p=>p.id));
    for(const t of d.templates??[])image(t.name,t.layout);
    for(const id of d.assets??[])if(!Object.hasOwn(d.media??{},id))missing.add("素材库缺少图片 "+id);
    image("共用牌背",d.back);
    for(const t of [...d.items,...d.atlas?.tiles??[]]){
      image(t.title,t.layout);
      if(t.templateId&&!templates.has(t.templateId))missing.add(t.title+" · 缺少版式模板");
    }
    for(const p of d.items){
      image(p.title+"背面",p.back);
      if(!validCount(p,d))missing.add(p.title+" · 张数公式或关联变量无效");
      if(p.flow && !validFlow(p.flow,d))missing.add(p.title+" · 收支公式或关联变量无效");
    }
    for(const link of d.links)if(link.some(id=>!pieces.has(id)))missing.add("画板连线缺少对象");
    const a=d.atlas;
    if(a){
      const tiles=new Set(a.tiles.map(t=>t.id));
      if([...a.square,...a.hex,...a.free?.objects.map(o=>o.id)??[]].some(id=>id&&!tiles.has(id)))
        missing.add("版图上的板块或配件已被移除");
    }
  }catch{ /* Malformed input must still fail the document check. */ }
  return missing.size?[...missing]:[fallback];
}

function checkOpening(d:Draft,index:number,objects:Set<string>,boards:string[],cards:Set<string>):Opening {
  const setup=d.setup, p=setup?.profiles[index];
  // A non-selected layout belongs to that profile, not to the active table.
  const view:Draft={
    ...d, setup:setup&&{...setup,selected:index},
    table:!setup || index===setup.selected?d.table:p?.layout,
  };
  const name=p?.name.trim()||(p?"方案 "+(index+1):"默认开局");
  const players=p?.players??2, errors=new Set<string>(), warnings=new Set<string>();
  const piles:Amounts=new Map(), tokens:Amounts=new Map();
  if(p&&setup) {
    const left=bankLeft(p);
    if(left<0)errors.add("开局固定金币不足，还差 "+(-left)+" 枚");
    for(const id of Object.keys(p.cards))if(!cards.has(id))errors.add("张数覆盖找不到卡牌 "+id);
    for(const s of setup.supplies)tokens.set(s.id,{name:s.name,n:requirement(s,p)});
  }

  function text(name:string,raw:string,layout=false) {
    if(!raw.includes("{"))return;
    for(const match of raw.matchAll(/\{([^{}]{1,64})\}/gu)){
      const key=match[1];
      if(layout && (key==="名称"||key==="内容"))continue;
      if(key==="桌面" && match.index && raw[match.index-1]==="{" && raw[match.index+match[0].length]==="}")continue;
      if(evaluate(view,key)===undefined)errors.add(name+" · 未解析变量 "+match[0]);
    }
  }
  function face(name:string,l?:Layout) {
    for(const x of l?.layers??[])if(!x.hidden && x.kind==="text")text(name,x.text,true);
  }

  let total=0;
  view.items=d.items.map(item=>{
    if(item.flow?.binding && !item.flow.override && amountOf(view,item)===null)
      errors.add(item.title+" · 收支公式超出范围或缺少开局配置");
    if(item.kind!=="card")return item;
    let card=item;
    if(item.countLink && !item.countLink.override){
      const n=countResult(view,item.countLink.formula);
      if(n===undefined)errors.add(item.title+" · 张数公式应为 1 至 99，当前只能沿用上次的张数");
      else if(n!==item.n)card={...item,n};
    }
    const n=p?cardCount(card,p):card.n;
    const pile=pileName(card);
    piles.set(pile,{name:pile,n:(piles.get(pile)?.n??0)+n});
    total+=n;
    if(n){
      text(card.title,card.text);
      face(card.title,card.layout);
      if(d.press && d.press.flip!=="single")face(card.title+"背面",card.back??d.back);
    }
    return card;
  });
  for(const t of d.atlas?.tiles??[]){
    text(t.title,t.text);
    face(t.title,t.layout);
  }

  function rules(label:string,source:string) {
    text(label,source);
    for(const match of source.matchAll(/\[\[([^\]]+)\]\]/gu)){
      const ref=match[1];
      if(ref==="牌库") continue;
      if(ref==="流程"){
        if(!d.sequence)errors.add(label+" · 缺少关联的机制流程");
      }else if(ref.startsWith("牌库:")){
        const pile=piles.get(ref.slice(3));
        if(!pile)errors.add(label+" · 找不到牌堆 "+ref.slice(3));
        else if(!pile.n)warnings.add(label+" · "+pile.name+" 在此方案中为空");
      }else{
        const count=ref.startsWith("数量:");
        const id=count?ref.slice(3):ref;
        if(!objects.has(id)||count&&!cards.has(id)&&!tokens.has(id)&&!d.atlas?.tiles.some(t=>t.id===id))
          errors.add(label+" · 未解析引用 "+match[0]);
      }
    }
  }
  rules("规则书",d.rules);
  for(const c of d.chapters??[])if(!c.players||c.players===p?.players)rules(c.name,c.body);
  for(const t of d.terms??[])rules("术语 "+t.name,t.meaning);
  const issue=ruleIssue(view);
  if(issue)errors.add("规则书 · "+issue);
  else if(view.table?.objects.length && tableIssue(view))warnings.add(tableIssue(view));
  for(const v of view.table?.objects??[])if(v.source&&!objects.has(v.source)&&!boards.includes(v.source))
    errors.add(v.name+" · 桌面摆件来源已移除");
  const hand=openingHand(view);
  if(hand&&!d.sequence){
    const available=piles.get(hand.pile)?.n??0;
    if(!available || available<hand.start*players)errors.add(hand.pile+" · 开局手牌不足，现有 "+available+" 张");
    if(hand.start>hand.limit)errors.add("起始手牌超过手牌上限");
  }
  if(d.sequence){
    const c=scenario(view,d.sequence);
    for(const msg of concerns(c))errors.add(msg);
    for(const [i,s] of (d.arena?.strategies??[]).slice(0,players).entries())
      for(const msg of strategyIssues(c,s))errors.add("玩家 "+(i+1)+" · "+msg);
    if(d.arena?.change)try{alternate(c,d.arena.change)}
    catch(e){warnings.add("自动试玩对照 · "+(e instanceof Error?e.message:"请重新核对参数"))}
  }
  return {name,players,cards:total,piles,supplies:tokens,errors:[...errors],warnings:[...warnings]};
}

function inspect(raw:Draft):Inspection {
  // validateDraft refreshes count bindings. Use private item shells, while
  // sharing read-only layouts, media and tables even for large documents.
  const d=validateDraft({...raw,items:raw.items.map(p=>({...p}))},true);
  const errors=new Set<string>(),warnings=new Set<string>();
  const boards=boardIds(d), tiles=d.atlas?.tiles??[];
  const cardList=d.items.filter(v=>v.kind==="card");
  const cards=new Set(cardList.map(v=>v.id)), ids=new Set(d.items.map(v=>v.id));
  const objects=new Set([...ids,...tiles.map(t=>t.id)]);
  for(const s of d.setup?.supplies??[]){
    if(!s.id||s.id in Object.prototype||objects.has(s.id))errors.add("物资标识冲突 · "+s.name);
    objects.add(s.id);
  }
  for(const id of boards)if(objects.has(id))errors.add("版图标识与其他对象重名 · "+id);
  if(d.setup?.mode==="multi" && !d.setup.profiles.some(p=>p.tables))errors.add("多桌测试至少需要一桌");
  for(const t of [...d.items,...tiles]){
    if(!t.title.trim())warnings.add("存在未命名对象，请核对组件名称");
    if(t.sourceId&&!ids.has(t.sourceId))warnings.add(t.title+" · 原始对象已移除，保留当前副本");
  }
  for(const p of cardList){
    const {width,height}=dimensions(p);
    try{sheetGrid(width,height,d.press)}
    catch{errors.add(p.title+" · 含出血尺寸超出可打印区域")}
  }
  for(const b of d.bindings??[])if(b.name!=="价格"&&!d.variables?.some(v=>v.name===b.name))
    warnings.add("共享变量已移除 · "+b.name);
  if(d.arena&&!d.sequence)warnings.add("玩家策略缺少机制流程，请在运行前核对");
  const decks=new Set(cardList.map(pileName));
  for(const pile of d.sequence?.recycle??[])if(!decks.has(pile))errors.add("洗回设置找不到牌堆 "+pile);
  // Independent edits to a cap and a payment can leave both fields valid,
  // yet make a move impossible at every resource level. Check the smallest
  // permissible balance both before and after applying the action.
  const resources=new Map(d.sequence?.resources.map(v=>[v.id,v]));
  for(const stage of d.sequence?.phases??[])for(const action of stage.moves)for(const effect of action.effects){
    const resource=resources.get(effect.id);
    if(!resource?.limit)continue;
    const delta=effect.price?-d.price:effect.delta;
    const start=Math.max(effect.min,-delta);
    if(Math.max(start,start+delta)>resource.limit)
      errors.add(stage.name+" / "+action.name+" · "+resource.name+" 上限为 "+resource.limit+"，此行动无法满足条件或结算");
  }
  const profiles=Array.from({length:d.setup?.profiles.length??1},(_,i)=>checkOpening(d,i,objects,boards,cards));
  const phases=d.sequence?.phases??[];
  const atlas=plan(d);
  const totals:FamilyTotals={
    price:d.price,types:cardList.length,piles:decks.size,
    cards:cardList.reduce((n,p)=>n+runCount(d,p),0),
    boards:atlas.boards.reduce((n,b)=>n+b.total,0),
    parts:atlas.loose.reduce((n,t)=>n+t.total,0),
    supplies:d.setup?supplies(d.setup).reduce((n,v)=>n+v.need,0):0,
    phases:phases.length, actions:phases.reduce((n,p)=>n+p.moves.length+Number(!!p.bid),0),
  };
  return {totals,profiles,errors:[...errors],warnings:[...warnings]};
}

function changes(old:Findings|undefined, now:Findings):Findings {
  const prior=new Set(old?.errors),priorWarnings=new Set(old?.warnings);
  return {errors:now.errors.filter(s=>!prior.has(s)),warnings:[
    ...now.errors.filter(s=>prior.has(s)).map(s=>"基础稿已有 · "+s),
    ...now.warnings.map(s=>priorWarnings.has(s)?"基础稿已有 · "+s:s),
  ]};
}

// A standalone production handoff has no prior game that can excuse a
// pre-existing deficit. Keep the comparative report for design previews.
export function inspectFamily(d:Draft):FamilyCheck {
  return assess(d,d,false);
}
export function checkFamily(base:Draft,combined:Draft):FamilyCheck {
  return assess(base,combined,true);
}
function assess(base:Draft,combined:Draft,compare:boolean):FamilyCheck {
  const report:FamilyCheck={before:empty(),after:empty(),errors:[],warnings:[],profiles:[]};
  let before:Inspection,after:Inspection;
  try{
    before=inspect(base);
    report.before=before.totals;
  }catch(e){
    report.errors=explainInvalid(base,e instanceof Error && !(e instanceof TypeError)?e.message:"文档结构无效").map(s=>"无法核对基础稿 · "+s);
    return report;
  }
  try{
    after=combined===base?before:inspect(combined);
    report.after=after.totals;
  }catch(e){
    report.errors=explainInvalid(combined,e instanceof Error && !(e instanceof TypeError)?e.message:"文档结构无效").map(s=>"组合稿不可用 · "+s);
    return report;
  }
  Object.assign(report,changes(compare?before:undefined,after));
  // Profiles have no durable ID. Match names first, then unique seat counts.
  // An inserted profile must never consume the baseline of a later exact match.
  const remaining=new Set(before.profiles);
  const key=(p:Opening)=>JSON.stringify([p.name,p.players]);
  const exact=new Map<string,Opening[]>();
  for(const row of before.profiles.slice().reverse()){
    const k=key(row);
    if(!exact.has(k))exact.set(k,[]);
    exact.get(k)!.push(row);
  }
  const matching=after.profiles.map(row=>{
    const prior=exact.get(key(row))?.pop();
    if(prior)remaining.delete(prior);
    return prior;
  });
  const unmatched=new Map<number,Opening|undefined>(),counts=new Map<number,number>();
  for(const row of remaining)unmatched.set(row.players,unmatched.has(row.players)?undefined:row);
  for(const row of after.profiles)counts.set(row.players,(counts.get(row.players)??0)+1);
  for(const [i,row] of after.profiles.entries()){
    let prior=matching[i];
    if(!prior && counts.get(row.players)===1){
      prior=unmatched.get(row.players);
      if(prior)remaining.delete(prior);
    }
    const status=changes(compare?prior:undefined,row);
    const setup=combined.setup;
    // Unused seats remain visible to the designer, but must not prevent
    // printing an unrelated single session or a zero-table multi setup.
    if(!compare&&setup&&(setup.mode==="single"?i!==setup.selected:
      setup.mode==="multi"&&!setup.profiles[i].tables)){
      status.warnings=[...status.errors,...status.warnings].map(s=>"未参与本次制作 · "+s);
      status.errors=[];
    }
    report.profiles.push({...status,name:row.name,players:row.players,cards:row.cards,before:prior?.cards??0,
      piles:differences(prior?.piles,row.piles),supplies:differences(prior?.supplies,row.supplies)});
    const label=row.name+" · ";
    for(const k of ["errors","warnings"] as const)for(const msg of status[k])report[k].push(label+msg);
  }
  for(const row of remaining)report.warnings.push("组合中不再包含开局方案 · "+row.name);
  return report;
}
