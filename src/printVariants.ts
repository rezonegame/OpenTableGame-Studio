import type {Draft,Piece} from "./model.ts";
import type {Layout} from "./layout.ts";
import {expand} from "./layout.ts";
import {backFace} from "./press.ts";
import {countResult,render} from "./variables.ts";

type Printed = {key:string;n:number};
type Face = {key:string;profile:number;profiles:number[];total:number;pending:number};
const prefix="otgs.faces/1:";
const cached=new WeakMap<object,Map<string,{data:string;label:string}>>();

// IDs alone don't identify images replaced in place. This is a small change
// detector, not an authentication tag. Never copy a data URL into every run.
function imageLabel(d:Draft,id:string){
  const media=d.media;
  if(!media)return "";
  const data=media[id]??"";
  let items=cached.get(media);
  if(!items)cached.set(media,items=new Map());
  const prior=items.get(id);
  if(prior?.data===data)return prior.label;
  let a=2166136261,b=5381;
  for(let i=0;i<data.length;i++){
    const c=data.charCodeAt(i);
    a=Math.imul(a^c,16777619);b=Math.imul(b,33)^c;
  }
  const label=[data.length,a,b].join(".");
  items.set(id,{data,label});
  return label;
}

export function faceKey(d:Draft,content:unknown,layouts:(Layout|undefined)[]){
  const images=new Set<string>();
  for(const layout of layouts)for(const layer of layout?.layers??[])
    if(layer.kind==="image" && !layer.hidden)images.add(layer.text);
  return JSON.stringify(images.size?[content,[...images].map(id=>imageLabel(d,id))]:content);
}

export function profileView(d:Draft,i:number){
  const s=d.setup;
  return !s || (s.selected===i && s.mode==="single") ? d :
    {...d,setup:{...s,selected:i,mode:"single" as const}};
}

export function included(d:Draft){
  const s=d.setup;
  if(!s)return [0];
  if(s.mode==="single")return [s.selected];
  return s.profiles.map((_,i)=>i).filter(i=>s.mode==="box"||s.profiles[i].tables);
}

function packed(parts:Printed[]){
  return parts.length===1?parts[0].key:prefix+JSON.stringify(parts.map(v=>[v.key,v.n]));
}

function unpacked(state?:Printed){
  const parts=new Map<string,number>();
  if(!state)return parts;
  if(!state.key.startsWith(prefix))parts.set(state.key,state.n);
  else try{
    let left=state.n;
    for(const pair of JSON.parse(state.key.slice(prefix.length))){
      if(!Array.isArray(pair)||pair.length!==2||typeof pair[0]!=="string"||
        !Number.isSafeInteger(pair[1])||pair[1]<0||parts.has(pair[0]))return new Map<string,number>();
      const n=Math.min(pair[1],left);
      parts.set(pair[0],n);
      left-=n;
    }
  }catch{parts.clear()}
  return parts;
}

// A single physical card or board may have multiple printed faces depending
// on the player count. Only identical faces can share copies in a boxed set.
export function combineFaces(d:Draft,old:Printed|undefined,values:{profile:number;key:string;total:number}[]){
  const groups=new Map<string,Face>();
  for(const row of values){
    if(!row.total)continue;
    let face=groups.get(row.key);
    if(!face)groups.set(row.key,face={...row,total:0,pending:0,profiles:[]});
    face.profiles.push(row.profile);
    const set=d.setup;
    face.total=set?.mode==="box"?Math.max(face.total,row.total):
      face.total+row.total*(set?.mode==="multi"?set.profiles[row.profile].tables:1);
  }
  const have=unpacked(old);
  const variants=[...groups.values()];
  let total=0,pending=0;
  for(const row of variants){
    row.pending=Math.max(0,row.total-(have.get(row.key)??0));
    total+=row.total;
    pending+=row.pending;
  }
  const key=variants.length?packed(variants.map(v=>({key:v.key,n:v.total}))):values[0]?.key??"";
  return {key,total,pending,variants};
}

// A capped batch can end halfway through a face. Store the quantities that
// were actually printed, including previously available unchanged faces.
export function confirmedFaceCounts(old:Printed|undefined,row:Printed & {printed:number},received=row.printed):Printed{
  const available=unpacked(old);
  if(!row.key.startsWith(prefix)){
    const n=available.get(row.key)??0;
    return {key:row.key,n:row.n===row.printed?Math.max(n,received):Math.min(Math.max(n,row.n),n+received)};
  }
  const have:Printed[]=[];
  let left=received;
  for(const [key,total] of unpacked({key:row.key,n:Number.MAX_SAFE_INTEGER})){
    const prior=available.get(key)??0;
    const full=row.n===row.printed;
    const made=Math.min(left,full?total:Math.max(0,total-prior));
    if(prior||made)have.push({key,n:full?Math.max(prior,made):prior+made});
    left-=made;
  }
  return {key:packed(have),n:have.reduce((n,r)=>n+r.n,0)};
}

function cardAmount(v:Draft,p:Piece,strict=false){
  const override=v.setup?.profiles[v.setup.selected].cards[p.id];
  if(override!==undefined)return override;
  if(!p.countLink||p.countLink.override)return p.n;
  const n=countResult(v,p.countLink.formula);
  if(strict && n===undefined)throw Error(p.title+" · 张数公式在此开局下无效，请先检查开局配置。");
  return n??p.n;
}

export function cardFaces(d:Draft,p:Piece,strict=false){
  return combineFaces(d,d.made[p.id],included(d).map(profile=>{
    const v=profileView(d,profile);
    const front=expand(v,p)??[p.title,render(v,p.text,p.price)];
    const back=v.press && v.press.flip!=="single"?backFace(v,p):undefined;
    const key=faceKey(v,back?[front,back]:front,[p.layout,back]);
    return {profile,key,total:cardAmount(v,p,strict)};
  }));
}

export function cardTotal(d:Draft,p:Piece){
  const s=d.setup;
  if(!s||s.mode==="single")return cardAmount(d,p);
  if(s.mode==="box")return cardFaces(d,p).total;
  return s.profiles.reduce((n,c,i)=>c.tables?n+c.tables*cardAmount(profileView(d,i),p):n,0);
}

// Each item keeps its original position in the sheet order, with different
// player-count faces adjacent. A limited batch resumes at its next unmade face.
export function cardJobs(d:Draft,only:boolean,proof=false,counts?:ReadonlyMap<string,number>){
  const jobs:{p:Piece;copies:number;profile:number}[]=[];
  for(const p of d.items){
    if(p.kind!=="card")continue;
    const limit=counts?.get(p.id)??0;
    if(counts&&!limit)continue;
    if(counts && (proof||!d.setup||d.setup.mode==="single")){
      if(!proof)cardAmount(d,p,true);
      // A proof or an independent delivery lot uses explicitly requested
      // quantities, possibly for several tables with the same print face.
      jobs.push({p,copies:limit,profile:d.setup?.selected??0});
      continue;
    }
    let left=counts?limit:Infinity;
    for(const face of cardFaces(d,p,true).variants){
      const copies=Math.min(left,only?face.pending:face.total);
      if(copies)jobs.push({p,copies,profile:face.profile});
      left-=copies;
    }
    if(counts&&left)throw Error("批次数量已变化，请重新选择。");
  }
  return jobs;
}
