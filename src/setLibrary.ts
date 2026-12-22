import type { Entry } from "./asset.ts";
import type { SetEntry } from "./cardSet.ts";

export type SavedSet = SetEntry & { previousSet?:SetEntry };

// Never export the private revision that preceded a publication.
export function snapshotOf(r: SetEntry): SetEntry {
  const {name, media, set} = r;
  return {name, media, set};
}

export function prepareIncoming(rows:Entry[], next:SetEntry) {
  const old=rows.find(r=>r.set?.id===next.set.id) as SavedSet|undefined;
  if(!old) return {item:next,notice:""};
  if(JSON.stringify(snapshotOf(old))===JSON.stringify(next)) return {item:old,notice:"这份整组资产已在库中。",same:true};
  if(next.set.version>old.set.version && next.set.source.doc===old.set.source.doc)
    return {item:next,notice:"将更新个人库，已有作品会保留当前牌面。"};
  // A competing branch cannot replace the asset that is already referenced.
  return {item:{...next,name:next.name+" · 导入副本",set:{...next.set,id:crypto.randomUUID(),
    source:{...next.set.source,doc:crypto.randomUUID()}}},notice:"存在不同版本，将另存为独立副本。"};
}
export function publishEntry(rows:Entry[], next:SetEntry):Entry[] {
  const old=rows.find(r=>r.set?.id===next.set.id) as SavedSet|undefined;
  if(!old)return [snapshotOf(next),...rows];
  if(next.set.source.doc!==old.set.source.doc || next.set.version<=old.set.version)
    throw Error("个人库已变化，请重新核对版本。");
  return rows.map(r=>r!==old?r:{...snapshotOf(next),previousSet:snapshotOf(old)});
}
export function revertSet(r:SavedSet) {
  if(!r.previousSet) throw Error("没有可用的上一版。");
  const prev=r.previousSet;
  return {...prev,set:{...prev.set,version:r.set.version+1}};
}
export function membership(old:SetEntry|undefined, next:SetEntry) {
  const prev=new Map(old?.set.cards.map(c=>[c.item,c]));
  const added:string[]=[],removed:string[]=[],changed:string[]=[];
  for(const c of next.set.cards){
    const item=prev.get(c.item);
    if(!item)added.push(c.data.title);
    else if(JSON.stringify(c)!==JSON.stringify(item))changed.push(c.data.title);
    prev.delete(c.item);
  }
  for(const c of prev.values())removed.push(c.data.title);
  const other:string[]=[];
  if(old){
    const before=old.set, after=next.set;
    if(old.name!==next.name)other.push("组名");
    if(JSON.stringify(before.variables)!==JSON.stringify(after.variables) ||
       before.coins!==after.coins || before.players!==after.players)other.push("公式与开局值");
    if(JSON.stringify(before.press)!==JSON.stringify(after.press))other.push("打印设置");
    if(Object.keys(old.media).length!==Object.keys(next.media).length ||
       Object.keys(old.media).some(k=>old.media[k]!==next.media[k]))other.push("图片");
    if(!added.length&&!removed.length&&before.cards.some((c,i)=>c.item!==after.cards[i].item))
      other.push("牌序");
  }
  return {added,changed,removed,other};
}
