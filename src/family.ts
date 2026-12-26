import { create, piece, validateDraft, type Draft } from "./model.ts";
import { sequence } from "./engine.ts";
import { initial } from "./setup.ts";
import { maxFamilyBytes, type FamilyTag, type MemberKind } from "./familyTag.ts";

export type Game = Draft & {family:FamilyTag};
export const copy=<T>(data:T):T=>JSON.parse(JSON.stringify(data));
const uid=()=>crypto.randomUUID();
const text=(s:string,n:number)=>s.trim().slice(0,n);
export const member=(d:Draft):d is Game=>!!d.family;
export const layer=(g:Game)=>!["base","mix"].includes(g.family.kind);

// A game asset is a detached design, never a copy of its user's play records,
// print confirmations or live personal library. Keep internal stable object IDs.
export function design(d:Draft):Draft{
  const data=copy({
    version:1,id:"frozen",title:d.title,tool:d.tool,date:0,price:d.price,coins:d.coins,
    items:d.items,links:d.links,rules:d.rules,made:{},plays:[],
    setup:d.setup,sequence:d.sequence,arena:d.arena,table:d.table,
    chapters:d.chapters,terms:d.terms,atlas:d.atlas,ink:d.ink,routes:d.routes,
    back:d.back,press:d.press,variables:d.variables,methods:d.methods,stage:d.stage,
    media:d.media,assets:d.assets,templates:d.templates,
  } satisfies Draft);
  if(data.sequence){delete data.sequence.run;delete data.sequence.branches}
  for(const p of data.items){delete p.reference;delete p.assetLink;delete p.setLink}
  for(const t of data.atlas?.tiles??[])delete t.partLink;
  for(const s of data.setup?.supplies??[]){
    delete s.stockId;s.own=0;s.borrow=0;s.other=0;
  }
  return validateDraft(data,true);
}
export function restoreGame(raw:Draft,tag:FamilyTag,title:string):Game{
  const d=design(raw);
  d.title=text(title,180);
  if(!d.title)throw Error("请填写作品名称。");
  d.id=uid();d.date=Date.now();
  d.family=copy(tag);
  return validateDraft(d,true) as Game;
}
export function newFamily(source:Draft,name:string,edition="1.0"):Game{
  const root=design(source);
  const label=text(name,96);
  if(!label||!edition.trim())throw Error("请填写家族名称和基础版本。");
  root.title=label+" · 基础版";
  return restoreGame(root,{group:uid(),key:"base",kind:"base",name:label,edition:text(edition,48),
    origin:text(source.title,180)||undefined,lock:JSON.stringify(root),requires:[],excludes:[]},root.title);
}
export function locked(base:Game){
  if(base.family.kind!=="base"||!base.family.lock)throw Error("没有找到锁定的基础版，请导入完整家族包。");
  const d=JSON.parse(base.family.lock);
  if(!d||d.family!==undefined)throw Error("基础版快照异常。");
  return design(d);
}
// Membership belongs to the project. Copy provenance belongs to exactly one
// imported document, so an original child must never claim its parent's source.
export function attachProject(base:Game, child:Game):Game{
  if(base.project)child.project={id:base.project.id,name:base.project.name};
  return child;
}
export function branch(base:Game,title:string,kind:MemberKind,requires:string[]=[],excludes:string[]=[],source?:Game):Game{
  if(source && source.family.group!==base.family.group)throw Error("请使用同一家族的作品。");
  return attachProject(base,restoreGame(source??locked(base),{group:base.family.group,name:base.family.name,
    edition:base.family.edition,key:uid(),kind,requires,excludes,
    origin:text(source?.title??base.title,180)||undefined},title));
}
export function members(all:Draft[],group:string){
  return all.filter(member).filter(d=>d.family.group===group);
}
export function dependencyIssues(base:Game,entries:Game[],selected:string[]){
  const names=new Map(entries.map(d=>[d.family.key,d]));
  const active=new Set(selected), issues=new Set<string>();
  if(selected.length>64)issues.add("单次组合最多选择 64 个成员。");
  if(names.size!==entries.length)issues.add("存在重复成员标识。请从完整家族包重新导入。");
  const done=new Set<string>(),path=new Set<string>();
  function visit(key:string){
    if(done.has(key))return;
    const d=names.get(key);
    if(!d){issues.add("有成员已移除，请核对组合或重新导入家族。");return}
    if(path.has(key)){issues.add("检测到循环依赖 · "+d.title);return}
    path.add(key);
    const f=d.family;
    if(!layer(d)||f.group!==base.family.group||f.edition!==base.family.edition)
      issues.add(d.title+" 的基础版与当前版本不匹配。");
    for(const id of f.requires){
      const required=names.get(id);
      if(!required)issues.add(d.title+" 缺少依赖，需找回原成员。");
      else if(!active.has(id))issues.add(d.title+" 需要同时启用「"+required.title+"」。");
      else visit(id);
    }
    for(const id of f.excludes)if(active.has(id))
      issues.add([d.title,names.get(id)?.title||"已移除成员"].sort().join(" 与 ")+" 不能同时启用。");
    path.delete(key);done.add(key);
  }
  for(const id of [...active].sort())visit(id);
  return [...issues];
}
export function withDependencies(entries:Game[],ids:string[]){
  const selected=new Set(ids),lookup=new Map(entries.map(d=>[d.family.key,d.family]));
  for(const id of selected)for(const k of lookup.get(id)?.requires??[])if(lookup.has(k))selected.add(k);
  return [...selected];
}

export function familyBundle(base:Game,rows:Game[]){
  if(base.family.kind!=="base"||rows.some(d=>d.family.group!==base.family.group))throw Error("请核对基础游戏与成员归属。");
  const ordered=[base,...rows.filter(d=>d.id!==base.id)];
  if(ordered.length>128 || new Set(ordered.map(d=>d.family.key)).size!==ordered.length)
    throw Error("家族包最多 128 份作品，成员标识不可重复。");
  const payload=ordered.map(d=>{
    const f=copy(d.family);
    if(f.kind==="base"){f.lineage??=f.group;f.lock=JSON.stringify(locked(d))}
    return {...design(d),family:f};
  });
  const data=JSON.stringify({format:"otgs.family/1",games:payload});
  if(new TextEncoder().encode(data).length>maxFamilyBytes)throw Error("家族包超过 64 MB，请改用整库备份。");
  return data;
}
export function readBundle(raw:string):Game[]{
  if(raw.length>maxFamilyBytes||new TextEncoder().encode(raw).length>maxFamilyBytes)throw Error("家族包超过 64 MB。");
  const input=JSON.parse(raw), games:Game[]=input?.games;
  if(input?.format!=="otgs.family/1"||!Array.isArray(games)||games.length<1||games.length>128||
      games[0]?.family?.kind!=="base")throw Error("请选择包含基础版的游戏家族包。");
  const ids=new Set<string>(), group=uid(),base=games[0].family;
  return games.map(d=>{
    validateDraft(d,true);
    const f=d.family;
    if(!f||f.group!==base.group||f.edition!==base.edition||f.name!==base.name||ids.has(f.key))
      throw Error("家族成员重复或不属于同一基础版。");
    ids.add(f.key);
    const tag:FamilyTag={...f,group};
    if(tag.kind==="base"){tag.lineage??=f.group;tag.lock=JSON.stringify(locked(d))}
    return restoreGame(d,tag,d.title);
  });
}

// Original, offline learning fixture. The two market rules intentionally disagree.
export function harborFamily(){
  const game=create(1,true);
  game.setup=initial(6);game.sequence=sequence();
  game.rules="# 雾港集市\n\n进货时支付 {价格} 枚金币。交货后获得声望。";
  const root=newFamily(game,"雾港集市"), flood=branch(root,"风暴季","expansion"),
    ferry=branch(root,"自由港","standalone"),bonus=branch(root,"灯塔特典","promo",[flood.family.key]),
    next=branch(root,"远洋商会","series",[],[flood.family.key]);
  flood.price=3;ferry.price=1;
  flood.items.push({...piece("防波堤","card",0,0,"风暴时保护一份货物。"),n:4});
  ferry.items.push({...piece("摆渡人","card",0,0,"运送一份货物到对岸。"),n:2});
  bonus.items.push(piece("守灯人","card",0,0,"风暴时可以多运一份货物。"));
  next.items[1].text="支付 {价格} 枚金币，获得一份远洋货物。";
  next.rules="# 远洋商会\n\n每人从另一座港口出发，按货物类别结算声望。";
  return [root,flood,ferry,bonus,next];
}
