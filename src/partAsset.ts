import { blank, gridFor, part, parts, shapes, tile, validAtlas,
  type Atlas, type Free, type Grid, type PartLink, type Shape, type Tile } from "./atlas.ts";
import { libraryValid, type Layout, type Template } from "./layout.ts";
import type { Draft } from "./model.ts";
import { currentSetup, initial, startCoins } from "./setup.ts";
import { render, validName, validVariables, type Variable } from "./variables.ts";

type Dict = Record<string,string>;
export type MapKind = Shape | "free";
export type PartAsset = {
  id:string; version:number; source:{doc:string;title:string};
  tiles:Tile[]; templates:Template[];
  variables:Variable[]; price:number; coins:number; players?:number;
  grids:Partial<Record<Shape,Grid>>;
  boards:Partial<Record<Shape,string[]>> & { free?:Free };
};
export type PartEntry = {name:string;media:Dict;part:PartAsset};
export const mapNames = {...shapes,free:"自由"};
export const mapKinds = ["square","hex","free"] as const;
const grids = ["square","hex"] as const;
const copy=<T>(v:T):T=>v===undefined ? v : JSON.parse(JSON.stringify(v));
const id=(v:unknown):v is string=>typeof v==="string" && !!v && !(v in Object.prototype);
const fields=(v:unknown,keys:string[])=>!!v && typeof v==="object" && !Array.isArray(v)
  && Object.keys(v).every(k=>keys.includes(k));
const integer=(v:number,lo:number,hi:number)=>Number.isSafeInteger(v)&&v>=lo&&v<=hi;
const slots=/\{([^{}]{1,64})\}/gu;
const nameOf=(s:string)=>s.trim().match(/^([\p{L}_][\p{L}\d_]{0,19})(?:\s*[*×]\s*\d{1,4})?(?:\s*[+-]\s*\d{1,4})?$/u)?.[1];
const same=(a:unknown,b:unknown)=>JSON.stringify(a)===JSON.stringify(b);

function dependencies(tiles:Tile[],templates:Template[]){
  const images=new Set<string>(),names=new Set<string>();
  function text(s:string){
    for(const m of s.matchAll(slots)){
      const name=nameOf(m[1]);
      if(name)names.add(name);
    }
  }
  for(const t of tiles)text(t.text);
  for(const t of [...tiles,...templates])for(const l of t.layout?.layers??[]){
    if(l.kind==="image")images.add(l.text);
    if(l.kind==="text")text(l.text);
  }
  return {images,names};
}
export function partAtlas(p:PartAsset):Atlas{
  const a=blank();
  a.tiles=p.tiles; a.grids=p.grids;
  for(const k of grids){
    const g=gridFor(a,k);
    a[k]=p.boards[k]??Array(g.cols*g.rows).fill("");
  }
  if(p.boards.free)a.free=p.boards.free;
  return a;
}
export function partDraft(entry:PartEntry){
  const p=entry.part;
  const setup=p.players===undefined?undefined:initial(p.coins);
  if(setup)setup.profiles[setup.selected].players=p.players!;
  return {atlas:partAtlas(p),media:entry.media,templates:p.templates,price:p.price,coins:p.coins,
    variables:p.variables,setup} as Draft;
}

export function validPart(v:unknown,media:Dict):v is PartAsset{
  const p=v as PartAsset;
  if(!fields(p,["id","source","version","tiles","templates","variables","price","coins","players","grids","boards"]) ||
    !id(p.id)||!integer(p.version,1,Number.MAX_SAFE_INTEGER)||!fields(p.source,["doc","title"])||
    !id(p.source.doc)||typeof p.source.title!=="string"||!Array.isArray(p.tiles)||!p.tiles.length||
    !Array.isArray(p.templates)||!Array.isArray(p.variables)||!validVariables(p.variables)||
    !integer(p.price,1,9999)||!integer(p.coins,0,9999)||
    (p.players!==undefined&&!integer(p.players,1,99))||
    !fields(p.grids,["square","hex"])||!fields(p.boards,["square","hex","free"])||
    !media || typeof media!=="object" || Array.isArray(media))return false;
  if(p.variables.some(v=>!id(v.name)))return false;
  if(Object.hasOwn(p.boards,"free")&&!p.boards.free)return false;
  if(grids.some(k=>Object.hasOwn(p.boards,k)&&(!Array.isArray(p.boards[k])||!p.grids[k])))return false;
  for(const g of Object.values(p.grids))if(!g || !integer(g.cols,1,24) || !integer(g.rows,1,24))return false;
  const atlas=partAtlas(p);
  if(!validAtlas(atlas)||!libraryValid({media,atlas,templates:p.templates} as Draft))return false;
  const templateIds=new Set(p.templates.map(t=>t.id)),used=new Set<string>();
  if(templateIds.size!==p.templates.length||p.templates.some(t=>!id(t.id)))return false;
  for(const t of p.tiles){
    if(!fields(t,["id","part","shape","layout","templateId","color","title","text","price","n","perPlayer","cut"]) ||
      (!t.part&&!p.grids[t.shape]))return false;
    if(t.templateId!==undefined){
      if(!templateIds.has(t.templateId)||!t.layout)return false;
      used.add(t.templateId);
    }
  }
  if(used.size!==templateIds.size)return false;
  const needed=dependencies(p.tiles,p.templates);
  return Object.keys(media).length===needed.images.size && p.variables.every(v=>needed.names.has(v.name));
}

export function boardIds(a:Atlas,k:MapKind){
  return (k==="free"?a.free?.objects.map(o=>o.id)??[]:a[k]).filter(Boolean);
}
export function collectParts(d:Draft,ids:readonly string[],boards:readonly MapKind[],name:string,prior?:PartAsset):PartEntry{
  const a=d.atlas;
  if(!a||!name.trim())throw Error("请填写配件资产名称，并选择要保存的配件。");
  if(prior&&prior.source.doc!==d.id)throw Error("需从原作品发布新版。");
  const selected=new Set(ids);
  const maps:PartAsset["boards"]={};
  for(const k of boards){
    if(!mapKinds.includes(k))throw Error("版图类型无效。");
    const required=boardIds(a,k);
    if(!required.length)throw Error("请先在版图上放置配件。");
    for(const item of required)selected.add(item);
    if(k==="free")maps.free=copy(a.free);
    else maps[k]=[...a[k]];
  }
  const tiles=a.tiles.filter(t=>selected.has(t.id)).map(t=>{
    const {sourceId,baseline,partLink,...data}=t;
    return copy(data);
  });
  if(!tiles.length||tiles.length!==selected.size)throw Error("请选择至少一款仍在本稿中的配件。");
  const used=new Set(tiles.map(t=>t.templateId).filter(Boolean));
  const templates=copy(d.templates?.filter(t=>t.id && used.has(t.id))??[]);
  const {images,names}=dependencies(tiles,templates);
  const media:Dict={};
  for(const key of images){
    if(!id(key)||!d.media||!Object.hasOwn(d.media,key))throw Error("缺少排版图片，请先修复原稿。");
    media[key]=d.media[key];
  }
  const sizes:PartAsset["grids"]={};
  for(const t of tiles)if(!t.part)sizes[t.shape]=copy(gridFor(a,t.shape));
  const p:PartAsset={
    id:prior?.id??crypto.randomUUID(),version:(prior?.version??0)+1,
    source:{doc:d.id,title:d.title},tiles,templates,grids:sizes,boards:maps,
    variables:copy(d.variables?.filter(v=>names.has(v.name))??[]),
    price:d.price,coins:startCoins(d),players:currentSetup(d)?.players,
  };
  if(!validPart(p,media))throw Error("配件、网格或图片依赖不完整，请先核对原稿。");
  return {name:name.trim(),media,part:p};
}
export function partSnapshot(e:PartEntry):PartEntry {
  return {name:e.name,media:e.media,part:e.part};
}
export function packPart(e:PartEntry){
  if(!validPart(e.part,e.media)||!e.name.trim())throw Error("无法导出，请检查配件数据。");
  return JSON.stringify({format:"otgs.part/1",entry:partSnapshot(e)});
}
export function unpackPart(raw:string):PartEntry{
  const json=JSON.parse(raw),e=json?.entry;
  if(json?.format!=="otgs.part/1"||!fields(e,["name","media","part"])||
    typeof e.name!=="string"||!e.name.trim()||!validPart(e.part,e.media))
    throw Error("文件不是有效的配件资产。请使用导出的 .part.json 文件。");
  return e;
}

export const partLayers = ["content","visual","formula","production"] as const;
export type PartLayer=typeof partLayers[number];
export type PartMode="copy"|"link"|"apply"|"update";
export type PartOptions = {
  mode:PartMode; layers:readonly PartLayer[]; maps?:readonly MapKind[];
  targets?:readonly string[]; mapping?:Dict; override?:readonly string[];
};
export type PartChange = {label:string;local:string;incoming:string;protect:boolean};
export type PartRow = {key:string;title:string;source:string;kind:"add"|"edit"|"missing";changes:PartChange[]};
export function compatible(a:Tile,b:Tile){
  return a.shape===b.shape && a.part===b.part;
}
function stamp(d:Draft){
  return JSON.stringify([d.id,d.atlas,d.media,d.templates,d.variables,d.price,d.setup,d.coins]);
}
export type PartPlan = {
  rows:PartRow[]; warnings:string[]; variables:Variable[];
  boards:string[]; replaces:boolean;
  commit:(d:Draft,acceptReplace?:boolean)=>string;
};

// The entire transaction is prepared against a detached atlas. Apply performs
// no lookup in a mutable library and adds only dependencies actually accepted.
export function previewParts(d:Draft,e:PartEntry,opts:PartOptions):PartPlan{
  if(!validPart(e.part,e.media))throw Error("资产格式不完整。");
  const p=e.part,mode=opts.mode;
  const layers=new Set(opts.layers),maps=new Set(opts.maps??[]);
  const formula=layers.has("formula"),visual=layers.has("visual"),production=layers.has("production");
  if(!layers.size||[...layers].some(k=>!partLayers.includes(k))||!["copy","link","update","apply"].includes(mode))
    throw Error("请至少选择一个复用层次。");
  if([...maps].some(k=>!mapKinds.includes(k)||!p.boards[k])||(mode==="apply"&&maps.size))
    throw Error("套到已有件时仅套用所选字段。");
  const a=copy(d.atlas??blank());
  const linked=a.tiles.filter(t=>t.partLink?.id===p.id);
  const members=new Map(linked.map(t=>[t.partLink!.item,t]));
  if(mode==="link"&&linked.length)throw Error("已引用该组配件。请选择核对更新或独立复制。");
  if(mode==="update"&&(!linked.length||members.size!==linked.length||linked.some(t=>t.partLink!.version>p.version)))
    throw Error("请检查本稿引用是否重复或比来源更新。");
  const targets=opts.targets??[];
  const byId=new Map(a.tiles.map(t=>[t.id,t]));
  if(mode==="apply"&&(!targets.length || new Set(targets).size!==targets.length ||
    p.tiles.length!==1&&p.tiles.length!==targets.length ||
    targets.some((key,i)=>!byId.get(key)||!compatible(p.tiles[p.tiles.length===1?0:i],byId.get(key)!))))
    throw Error("请按来源顺序选择相同款数和类型的配件。单款可套多件。");
  const warnings=new Set<string>();
  const source=partDraft(e);
  const vars=new Map<string,Variable>();
  const available=new Map(d.variables?.map(v=>[v.name,v]));
  const mapping:Dict={};
  const builtin=["价格","人数","起始金币"];
  if(formula){
    for(const v of p.variables){
      const name=opts.mapping?.[v.name]?.trim() || v.name;
      if((!validName(name)&&!builtin.includes(name))||!id(name))throw Error("请检查变量名称「"+name+"」。");
      mapping[v.name]=name;
      const local=available.get(name)??vars.get(name);
      if(local){
        if(local.value!==v.value)warnings.add("「"+v.name+"」使用本稿「"+name+"」的值 "+local.value+"，来源值为 "+v.value+"。");
      }else if(!builtin.includes(name)){
        vars.set(name,{name,value:v.value});
      }
    }
  }
  function text(raw:string,price?:number|null){
    if(!formula)return render(source,raw,price);
    return raw.replace(slots,(original,expr:string)=>{
      const name=nameOf(expr);
      const out=name&&Object.hasOwn(mapping,name)?mapping[name]:name;
      if(out==="人数"&&!currentSetup(d))warnings.add("本稿尚未设置玩家人数，请在开局配置中补充。");
      if(!out||!name||name===out)return original;
      const rewritten=expr.trim().replace(name,out);
      if(rewritten.length>64)throw Error("变量名过长，请缩短映射名称。");
      return "{"+rewritten+"}";
    });
  }
  const stagedImages=new Map<string,string>();
  const urls=new Map(Object.entries(d.media??{}).map(([k,v])=>[v,k]));
  function face(layout:Layout,price?:number|null){
    const face=copy(layout);
    for(const l of face.layers){
      if(l.kind==="text")l.text=text(l.text,price);
      if(l.kind!=="image")continue;
      const url=e.media[l.text];
      let key=urls.get(url);
      if(!key){key=crypto.randomUUID();urls.set(url,key);stagedImages.set(key,url)}
      l.text=key;
    }
    return face;
  }
  const templates=new Map(p.templates.map(t=>[t.id,t]));
  const addedTemplates:Template[]=[];
  const tplKey=(t:Template)=>JSON.stringify([t.name,t.layout]);
  const existing=new Map(d.templates?.filter(t=>t.id).map(t=>[tplKey(t),t.id!]));
  function template(t:Tile){
    if(!t.templateId)return;
    const src=templates.get(t.templateId)!;
    const next={name:src.name,layout:face(src.layout,t.price)};
    const key=tplKey(next);
    let target=existing.get(key);
    if(!target){
      target=crypto.randomUUID();
      existing.set(key,target);
      addedTemplates.push({...next,id:target});
    }
    return target;
  }
  const rows:PartRow[]=[];
  const remap=new Map<string,string>(),accepted=new Set(opts.override);
  const touched:Tile[]=[];
  function prepare(from:Tile, target?:Tile){
    if(target&&!compatible(from,target))throw Error("来源类型已改变，请另存独立副本。");
    const dest=target??(from.part?part(from.part):tile(from.shape));
    if(!target){
      dest.title=from.title;
      a.tiles.push(dest);
    }
    touched.push(dest);
    remap.set(from.id,dest.id);
    const prior=mode==="update"?dest.partLink:undefined;
    const link:PartLink={id:p.id,item:from.id,version:p.version,
      base:{...prior?.base},mapping:formula?mapping:prior?.mapping};
    const row:PartRow={title:dest.title,source:from.title,
      key:mode==="apply"?dest.id:from.id,kind:target?"edit":"add",changes:[]};
    function field<T>(key:string,label:string,old:T,desired:T,apply:()=>void,describe=(v:T)=>String(v??"默认")){
      const before=JSON.stringify(old)??"";
      const base=link.base[key];
      link.base[key]=JSON.stringify(desired)??"";
      if(same(old,desired))return;
      // A previously omitted layer is treated as a local choice on first update.
      const protect=!!prior && before!==base && !accepted.has(row.key);
      if(target)row.changes.push({label,local:describe(old),incoming:describe(desired),protect});
      if(!protect)apply();
    }
    if(layers.has("content")){
      field("title","名称",dest.title,from.title,()=>dest.title=from.title);
      const value=text(from.text,from.price);
      field("text","说明",dest.text,value,()=>dest.text=value);
    }else if(formula&&target){
      const incoming=[...from.text.matchAll(slots)].filter(m=>!!nameOf(m[1])&&!["名称","内容"].includes(nameOf(m[1])!));
      const current=[...dest.text.matchAll(slots)].filter(m=>!!nameOf(m[1])&&!["名称","内容"].includes(nameOf(m[1])!));
      if(incoming.length&&incoming.length===current.length){
        let index=0;
        const value=dest.text.replace(slots,(s,expr:string)=>{
          const name=nameOf(expr);
          return name&&!["名称","内容"].includes(name)?text(incoming[index++][0],from.price):s;
        });
        field("text","说明公式",dest.text,value,()=>dest.text=value);
      }else if(incoming.length)warnings.add("说明中的公式数量不同，已保留本稿文字。如需整段替换，请同时选择内容。");
    }
    if(formula)field("price","价格",dest.price,from.price,()=>dest.price=from.price,n=>n==null?"跟随本稿":String(n));
    if(visual){
      field("color","底色",dest.color,from.color,()=>dest.color=from.color);
      const layout=from.layout&&face(from.layout,from.price);
      const tpl=template(from);
      const old={layers:dest.layout?.layers,templateId:dest.templateId};
      const next={layers:layout?.layers,templateId:tpl};
      const changed=next.layers?.flatMap((l,i)=>same(l,old.layers?.[i])?[]:[i+1])??[];
      const hint=changed.length&&next.layers?.length===old.layers?.length?
        "版式 · 第 "+changed.join("、")+" 层变化":"版式";
      field("layers",hint,old,next,()=>{
        if(layout){
          const size=dest.layout??layout;
          dest.layout={...layout,width:size.width,height:size.height};
        }else delete dest.layout;
        if(tpl)dest.templateId=tpl;
        else delete dest.templateId;
      },v=>v.layers?v.layers.length+" 层"+(v.templateId?" · 模板":""):"默认版式");
    }
    if(production){
      field("n","散件",dest.n,from.n,()=>dest.n=from.n,n=>n+" 件");
      field("perPlayer","配发",!!dest.perPlayer,!!from.perPlayer,()=>dest.perPlayer=from.perPlayer,b=>b?"每人":"每套");
      field("cut","异形裁切",!!dest.cut,!!from.cut,()=>dest.cut=from.cut,b=>b?"开启":"关闭");
      if(from.part&&dest.layout&&from.layout){
        const dims=[from.layout.width,from.layout.height];
        field("size","尺寸",[dest.layout.width,dest.layout.height],dims,()=>{
          dest.layout!.width=dims[0];dest.layout!.height=dims[1];
        },v=>v.join(" × ")+" mm");
      }
    }
    if(mode==="link"||mode==="update")dest.partLink=link;
    rows.push(row);
  }
  if(mode==="apply"){
    targets.forEach((key,i)=>prepare(p.tiles[p.tiles.length===1?0:i],byId.get(key)));
  }else{
    for(const from of p.tiles){
      prepare(from,mode==="update"?members.get(from.id):undefined);
      members.delete(from.id);
    }
    if(mode==="update")for(const [key,t] of members)rows.push({
      key,title:t.title,source:"",kind:"missing",changes:[],
    });
  }
  const boards:string[]=[];
  let replaces=false;
  for(const k of grids){
    const g=p.grids[k];
    if(!g)continue;
    const before=gridFor(a,k);
    const used=!!d.atlas?.tiles.some(t=>!t.part&&t.shape===k);
    if(maps.has(k)){
      const placed=boardIds(a,k).length;
      if(placed||(used&&before.size!==g.size))replaces=true;
      if(used&&before.size!==g.size)warnings.add(shapes[k]+"格宽变为 "+g.size+" mm，会改变本稿同形散件尺寸。");
      (a.grids??={})[k]=copy(g);
      a[k]=p.boards[k]!.map(key=>key?remap.get(key)!:"");
      boards.push(shapes[k]+"版图　"+placed+" → "+boardIds(a,k).length+" 格 · "+g.cols+" × "+g.rows+" · "+g.size+" mm");
    }else if(production && before.size!==g.size){
      if(!used&&!a.grids?.[k])(a.grids??={})[k]={...before,size:g.size};
      else warnings.add(shapes[k]+"格宽沿用本稿 "+before.size+" mm。来源为 "+g.size+" mm。");
    }
  }
  if(maps.has("free")){
    const placed=boardIds(a,"free").length;
    if(placed)replaces=true;
    const free=copy(p.boards.free!);
    free.objects.forEach(o=>o.id=remap.get(o.id)!);
    a.free=free;
    boards.push("自由版图　"+placed+" → "+free.objects.length+" 处 · "+free.width+" × "+free.height+" mm");
  }
  // Opening a physical part focuses FreeBoard. Include its empty default in
  // the transaction so lazy initialization will not consume the first undo.
  if(touched[0].part&&!a.free)a.free={width:320,height:240,objects:[]};
  const templateIds=new Set(touched.map(t=>t.templateId));
  const added=addedTemplates.filter(t=>templateIds.has(t.id));
  const needed=dependencies(touched,added);
  const variables=[...vars.values()].filter(v=>needed.names.has(v.name));
  const images=Object.fromEntries([...stagedImages].filter(([key])=>needed.images.has(key)));
  if(!validVariables([...(d.variables??[]),...variables]))throw Error("变量超过 100 个，请改用本稿已有变量。");
  const check={atlas:a,media:{...d.media,...images},templates:[...(d.templates??[]),...added]} as Draft;
  if(!validAtlas(a)||!libraryValid(check))throw Error("尺寸、版图位置或图片不完整，未写入。");
  const before=stamp(d),original=JSON.stringify(e);
  let used=false;
  return {rows,boards,replaces,warnings:[...warnings],variables:copy(variables),commit(doc,acceptReplace=false){
    if(replaces&&!acceptReplace)throw Error("请确认替换已有版图或返回调整。");
    if(used||stamp(doc)!==before||JSON.stringify(e)!==original)throw Error("本稿或资产有变，请重新预览。");
    used=true;
    if(variables.length)(doc.variables??=[]).push(...variables);
    if(added.length)(doc.templates??=[]).push(...added);
    if(Object.keys(images).length)Object.assign(doc.media??={},images);
    doc.atlas=a;
    return touched[0].id;
  }};
}
