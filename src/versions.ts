import { localStorage } from "./storage.ts";
import { invoke } from "@tauri-apps/api/core";
import { desktop } from "./io.ts";
import { retain, type Snapshot } from "./workspace.ts";
import { writeQueue } from "./writeQueue.ts";
const queue = writeQueue();
type Change = (rows: Snapshot[]) => Snapshot[];
// Read, check and update in one transaction so two tabs cannot both replace
// the same history with independent copies of an earlier list.
function browser(id: string, change?:Change): Promise<Snapshot[]> {
  return new Promise((resolve,reject)=>{
    const req=indexedDB.open(localStorage.name("otgs.history"),1);
    req.onupgradeneeded=()=>req.result.createObjectStore("versions");
    req.onerror=()=>reject(req.error);
    req.onsuccess=()=>{
      const db=req.result;
      try{
        const tx=db.transaction("versions",change?"readwrite":"readonly");
        const store=tx.objectStore("versions");
        const op=store.get(id);
        let result:Snapshot[];
        op.onsuccess=()=>{
          try{
            result=op.result??[];
            if(change){
              result=change(checked(result));
              store.put(result,id);
            }
          }catch(e){ reject(e); tx.abort() }
        };
        tx.oncomplete=()=>{db.close();resolve(result)};
        tx.onabort=()=>{db.close();reject(tx.error??Error("版本历史写入中断"))};
      }catch(e){db.close();reject(e)}
    };
  });
}
function isRow(r: any): r is Snapshot {
  return !!r && typeof r.data==="string" && typeof r.label==="string" &&
    Number.isFinite(r.at) && typeof r.locked==="boolean";
}
async function raw(id:string):Promise<unknown[]> {
  const rows=desktop ? JSON.parse(await invoke<string>("read_versions",{ id })) : await browser(id);
  if (!Array.isArray(rows)) throw Error("无法读取版本列表，请使用整库备份恢复。");
  return rows;
}
// Read-only salvage may skip broken entries. Never write a shortened list back.
export async function recoveryList(id:string) {
  const rows=await queue.enqueue([id], () => raw(id));
  const valid=rows.filter(isRow);
  return {valid,skipped:rows.length-valid.length};
}
function checked(rows:unknown):Snapshot[]{
  if (!Array.isArray(rows) || !rows.every(isRow)) throw Error("历史文件异常，已停止写入");
  return rows;
}
function enqueue(id: string, update?: Change) {
  return queue.enqueue([id], async () => {
    if(!desktop)return checked(await browser(id,update));
    const expected=await invoke<string>("read_versions",{id});
    const rows=checked(JSON.parse(expected));
    if(!update)return rows;
    const next=update(rows);
    await invoke("write_versions",{id,data:JSON.stringify(next),expected});
    return next;
  });
}
export const versions = (id: string) => enqueue(id);
export function restoreHistory(id: string, rows: Snapshot[], expected: Snapshot[] = []) {
  return enqueue(id, current => {
    if (JSON.stringify(current) !== JSON.stringify(expected)) throw Error("版本标识冲突");
    return rows;
  });
}
export const flushVersions = queue.flush;
export function checkpoint(
  id: string,
  data: string,
  label = "自动版本",
  locked = false,
) {
  const at = Date.now();
  return enqueue(id, (list) => retain(list, { at, data, label, locked }));
}
export function pin(id: string, index: number, at: number) {
  return enqueue(id, (list) => {
    if (list[index]?.at !== at) throw Error("版本已变化，请重新打开历史");
    list[index].locked = !list[index].locked;
    return list;
  });
}
