// Family keys live inside a local namespace. Restoring a bundle remaps the
// namespace, never the individual keys used by dependencies and recipes.
export const roles180={
  base:"基础游戏", expansion:"普通扩展", standalone:"独立扩展",
  promo:"特典", series:"系列作品", mix:"组合稿",
};
export type MemberKind=Exclude<keyof typeof roles180,"base"|"mix">;
export type Recipe={selected:string[];current:boolean;stamp:string;choices:[string,string][]};
export interface FamilyTag {
  group:string; key:string; name:string; edition:string; kind:keyof typeof roles180;
  requires:string[]; excludes:string[];
  origin?:string;
  lock?:string;
  recipe?:Recipe;
}

const token=(s:string)=>typeof s==="string"&&/^[a-zA-Z0-9_-]{1,96}$/.test(s)&&!(s in Object.prototype);
const label=(s:string,n:number)=>typeof s==="string"&&!!s.trim()&&s.length<=n;
const ids=(xs:string[])=>Array.isArray(xs)&&xs.length<=64&&xs.every(token)&&xs.length===new Set(xs).size;
export const maxFamilyBytes=64*1024*1024;
export function validTag(t:FamilyTag|undefined,check:(d:unknown)=>unknown):boolean{
  if(t===undefined)return true;
  if(!t||!token(t.group)||!token(t.key)||!label(t.name,96)||!label(t.edition,48)||
    !Object.hasOwn(roles180,t.kind)||typeof t.kind!=="string"||
    (t.origin!==undefined&&!label(t.origin,180))||
    !ids(t.requires)||!ids(t.excludes)||t.requires.includes(t.key)||t.excludes.includes(t.key)||
    t.requires.some(id=>t.excludes.includes(id))||
    (t.kind==="base"||t.kind==="mix")&&(t.requires.length||t.excludes.length))return false;
  if(t.kind==="base"){
    if(t.key!=="base"||typeof t.lock!=="string"||t.lock.length>maxFamilyBytes)return false;
    try{
      const d=JSON.parse(t.lock);
      if(!d||d.family!==undefined||!check(d))return false;
    }catch{return false}
  }else if(t.lock!==undefined||t.key==="base"||t.key==="current")return false;
  const r=t.recipe;
  if(t.kind!=="mix")return r===undefined;
  return !!r && ids(r.selected) && typeof r.current==="boolean" && typeof r.stamp==="string" &&
    /^[0-9a-f]{64}$/.test(r.stamp) && Array.isArray(r.choices) && r.choices.length<=10000 &&
    r.choices.every(pair=>Array.isArray(pair)&&pair.length===2&&label(pair[0],16384)&&token(pair[1])) &&
    new Set(r.choices.map(row=>row[0])).size===r.choices.length;
}
