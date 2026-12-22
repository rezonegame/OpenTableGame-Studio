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
};
export function useAsset(d: Draft, r: Entry) {
  if(r.card || r.set) throw Error("请在卡牌资产库中选择复制或引用。");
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
  const ids=new Set<string>(),sets=new Set<string>();
  return Array.isArray(input) && input.every((r:Entry)=>{
    if(!r || typeof r.name!=="string" || !r.media ||
      !libraryValid({media:r.media,templates:r.template?[r.template]:[]} as Draft)) return false;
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
