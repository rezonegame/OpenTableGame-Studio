import { localStorage } from "./storage.ts";
import { marker, blobStore, storeDraft } from "./overflow";
import { invoke, isTauri } from "@tauri-apps/api/core";
import type { Draft } from "./model";
export const desktop = isTauri();
const prefix = "otgs.v1:";
import { validateDraft } from "./model";
export const damaged: string[] = [];
// Reuse serialized data already supplied by the journal. Limit additional
// retained history for large native and IndexedDB documents.
const bases = new Map<string,string>();
function record(id:string,rev:string,data:string){
  revisions.set(id,rev);
  bases.delete(id);
  if (rev===data)return;
  bases.set(id,data);
  let budget=12000000;
  for(const [key,value] of [...bases].reverse()){
    budget-=value.length;
    if(budget<0)bases.delete(key);
  }
}
export function mergeBase(id:string){
  const rev=revisions.get(id);
  const data=desktop || rev?.startsWith(marker) ? bases.get(id) : rev;
  return data ? JSON.parse(data) as Draft : undefined;
}
export async function readLatest(id:string){
  let data:string,rev:string;
  if(desktop){
    const row=await invoke<[string,string]>("read_current",{id});
    [rev,data]=row;
  }else{
    const raw=localStorage.getItem(prefix+id);
    if(!raw)throw Error("原稿已移动或删除，请导出救援副本。");
    rev=raw;
    data=rev.startsWith(marker)?await blobStore(rev):rev;
  }
  return {draft:decode(id,data),rev,accept:()=>record(id,rev,data)};
}
const revisions = new Map<string, string>();
function decode(id: string, data: string) {
  const d = JSON.parse(data) as Draft;
  if (
    d.id !== id ||
    d.version !== 1 ||
    !d.made ||
    !Array.isArray(d.items) ||
    !Array.isArray(d.plays) ||
    !Array.isArray(d.links) ||
    typeof d.title !== "string"
  )
    throw Error("草稿异常");
  if (
    d.project &&
    (typeof d.project.id !== "string" || typeof d.project.name !== "string")
  )
    throw Error("项目异常");
  validateDraft(d, true);
  return d;
}
export async function drafts() {
  const rows: [string, string, string][] = desktop
    ? await invoke("read_drafts")
    : localStorage.keys()
        .filter((k) => k.startsWith(prefix))
        .map((k) => {
          const raw = localStorage.getItem(k)!;
          return [k.slice(prefix.length), raw, raw];
        });
  const list: Draft[] = [];
  for (const [id, rev, data] of rows) {
    try {
      const raw=!desktop && data.startsWith(marker) ? await blobStore(data) : data;
      list.push(decode(id,raw));
      record(id,rev,raw);
    } catch {
      damaged.push(id);
    }
  }
  return list.sort((a, b) => b.date - a.date);
}
export function browserWrite(id: string, data: string) {
  if (revisions.get(id)?.startsWith(marker)) return;
  if ((localStorage.getItem(prefix + id) ?? undefined) !== revisions.get(id))
    throw Error("草稿已在外部更改，请另存副本并重启");
  localStorage.setItem(prefix + id, data);
  revisions.set(id, data);
}
let queue = Promise.resolve();
export function save(d: Draft, data = JSON.stringify(d)) {
  const id = d.id;
  queue = queue
    .catch(() => {})
    .then(async () => {
      if (desktop)
        record(
          id,
          await invoke<string>("write_draft", {
            data,
            expected: revisions.get(id) ?? null,
          }),data,
        );
      else
        record(
          id,
          await storeDraft(prefix + id, data, revisions.get(id)),data,
        );
    });
  return queue;
}
export async function output(
  name: string,
  extension: string,
  data: string | Uint8Array,
) {
  // Avoid expanding a full library into a JSON array of individual bytes.
  if (
    desktop &&
    extension === "json" &&
    name.endsWith(".archive") &&
    typeof data === "string"
  )
    return invoke<boolean>("export_file", {
      extension,
      bytes: [],
      archive: data,
    });
  const bytes =
    typeof data === "string" ? new TextEncoder().encode(data) : data;
  if (desktop)
    return invoke<boolean>("export_file", {
      extension,
      bytes: Array.from(bytes),
      archive: null,
    });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([new Uint8Array(bytes)]));
  a.download = name + "." + extension;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
  return true;
}
export function flushWrites() {
  return queue;
}

export function saveGroup(group: Draft[]) {
  const rows = group.map((d) => JSON.stringify(d));
  queue = queue
    .catch(() => {})
    .then(async () => {
      if (desktop) {
        const hashes = await invoke<string[]>("write_group", { rows });
        group.forEach((d, i) => record(d.id, hashes[i],rows[i]));
        return;
      }
      const created = new Map<string, string>();
      try {
        for (const [i, d] of group.entries()) {
          const key = prefix + d.id;
          if (localStorage.getItem(key) !== null) throw Error("草稿标识重复");
          created.set(d.id, await storeDraft(key, rows[i], undefined));
        }
        group.forEach((d,i)=>record(d.id,created.get(d.id)!,rows[i]));
      } catch (e) {
        for (const [id, value] of created) {
          if (localStorage.getItem(prefix + id) !== value) continue;
          localStorage.removeItem(prefix + id);
          if (value.startsWith(marker))
            await blobStore(value, null).catch(() => {});
        }
        throw e;
      }
    });
  return queue;
}
