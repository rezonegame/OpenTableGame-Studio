import { validStrategyEntry, type StrategyAsset } from "./strategyAsset.ts";
import { validPart, type PartAsset, type PartEntry } from "./partAsset.ts";
import { validBehavior, type BehaviorAsset } from "./behaviorAsset.ts";
import { validSet, type CardSet, type SetEntry } from "./cardSet.ts";
import { libraryValid } from "./layout.ts";
import { validCardAsset, type CardAsset, type CardEntry } from "./cardAsset.ts";
import type { Template } from "./layout.ts";
import type { Draft } from "./model.ts";
import { clone } from "./batch.ts";
export type Entry = {
  name: string;
  media: Record<string, string>;
  template?: Template;
  card?: CardAsset;
  set?: CardSet;
  previousSet?: SetEntry;
  part?: PartAsset;
  previousPart?: PartEntry;
  behavior?: BehaviorAsset;
  strategy?: StrategyAsset;
};
export function useAsset(d: Draft, r: Entry) {
  if(r.card || r.set || r.part || r.behavior || r.strategy) throw Error("请在个人资料库中选择对应的资产类型。");
  const ids = new Map<string, string>();
  for (const [k, url] of Object.entries(r.media)) {
    d.media ??= {};
    const id =
      Object.keys(d.media).find((id) => d.media![id] === url) ??
      crypto.randomUUID();
    d.media[id] = url;
    ids.set(k, id);
    if (!r.template) {
      d.assets ??= [];
      if (!d.assets.includes(id)) d.assets.push(id);
    }
  }
  if (r.template) {
    const t = clone(r.template);
    t.id = crypto.randomUUID();
    for (const l of t.layout.layers)
      if (l.kind === "image") l.text = ids.get(l.text)!;
    d.templates ??= [];
    d.templates.push(t);
  }
}

export function validEntries(input:unknown):input is Entry[] {
  const ids=new Set<string>(),sets=new Set<string>(),parts=new Set<string>(),behaviors=new Set<string>(),strategies=new Set<string>();
  return Array.isArray(input) && input.every((r:Entry)=>{
    if(!r || typeof r.name!=="string" || !r.media ||
      !libraryValid({media:r.media,templates:r.template?[r.template]:[]} as Draft)) return false;
    // A single entry has one material type. Reject mixed files before
    // they reach a renderer or a restore that would choose just one key.
    if([r.part,r.behavior,r.strategy,r.card,r.set,r.template].filter(v=>v!==undefined).length>1) return false;
    if((r.previousSet!==undefined && !r.set)||(r.previousPart!==undefined && !r.part))return false;
    if(r.strategy!==undefined){
      if(!validStrategyEntry(r)||strategies.has(r.strategy.id))return false;
      strategies.add(r.strategy.id);
      return true;
    }
    if(r.behavior!==undefined){
      if(!r.name.trim()||!validBehavior(r.behavior,r.media)||behaviors.has(r.behavior.id))return false;
      behaviors.add(r.behavior.id);
      return true;
    }
    if(r.part!==undefined){
      if(!r.name.trim()||!validPart(r.part,r.media)||parts.has(r.part.id))return false;
      if(r.previousPart!==undefined){
        const old=r.previousPart;
        if(!old || typeof old.name!=="string" || !old.name.trim() ||
           Object.keys(old).some(k=>!["name","media","part"].includes(k)) ||
           !validPart(old.part,old.media) || old.part.id!==r.part.id ||
           old.part.source.doc!==r.part.source.doc || old.part.version>=r.part.version)return false;
      }
      parts.add(r.part.id);
      return true;
    }
    if(r.previousSet!==undefined) {
      const old=r.previousSet;
      if(!r.set || !old || typeof old.name!=="string" || !old.name.trim() ||
        Object.keys(old).some(k=>!["name","media","set"].includes(k)) ||
        !validSet(old.set,old.media) || old.set.id!==r.set.id ||
        old.set.source.doc!==r.set.source?.doc || old.set.version>=r.set.version) return false;
    }
    if(r.set!==undefined){
      if(r.card!==undefined || r.template!==undefined || !r.name.trim() ||
         !validSet(r.set,r.media) || sets.has(r.set.id)) return false;
      sets.add(r.set.id);
      return true;
    }
    if(r.card===undefined) return true;
    if(r.template!==undefined || !validCardAsset(r.card,r.media) || ids.has(r.card.id)) return false;
    ids.add(r.card.id);
    return true;
  });
}

export function packCard(entry:CardEntry) {
  if(!validEntries([entry])) throw Error("请先检查卡牌数据。");
  return JSON.stringify({format:"otgs.card/1",entry});
}

export function unpackCard(raw:string): CardEntry {
  const pack=JSON.parse(raw);
  if(pack?.format!=="otgs.card/1" || !pack.entry?.card || !validEntries([pack.entry]))
    throw Error("请选择从卡牌资产库导出的资产文件。");
  return pack.entry;
}
