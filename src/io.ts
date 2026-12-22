import { localStorage } from "./storage.ts";
import { marker, readRevision, storeDraft } from "./overflow.ts";
import { browserRows, checkPendingWrite, desktopRows, pendingData, prefix, quarantineBrowserRecord, storeGroup, type PendingGroup } from "./draftGroup.ts";
import { writeQueue } from "./writeQueue.ts";
import { invoke, isTauri } from "@tauri-apps/api/core";
import { validateDraft, type Draft } from "./model.ts";
export const desktop = isTauri();
export const damaged: string[] = [];
export type { PendingGroup };
export const pendingGroups: PendingGroup[] = [];
const exportedRecords = new Map<string, string>();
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
    ({ rev, data } = await readRevision(prefix + id, raw));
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
async function loadDrafts(retry: boolean) {
  const { rows, issues } = desktop
    ? await desktopRows(replay => invoke("read_drafts", { replay }), decode)
    : await browserRows(decode);
  const unreadable: string[] = [];
  const list: Draft[] = [];
  for (const [id, rev, data] of rows) {
    // A retry must not silently adopt a newer external revision on behalf
    // of an editor still holding the original file in memory.
    if (retry && revisions.has(id)) continue;
    try {
      const row = !desktop && data.startsWith(marker)
        ? await readRevision(prefix + id, rev) : { rev, data };
      if (retry && revisions.has(id)) continue;
      list.push(decode(id, row.data));
      record(id, row.rev, row.data);
    } catch {
      unreadable.push(id);
    }
  }
  damaged.splice(0, damaged.length, ...unreadable);
  pendingGroups.splice(0, pendingGroups.length, ...issues);
  for (const id of exportedRecords.keys())
    if (!issues.some(issue => issue.id === id && issue.canExport)) exportedRecords.delete(id);
  return list.sort((a, b) => b.date - a.date);
}
export const drafts = () => loadDrafts(false);
export async function retryPendingGroups() {
  await flushWrites();
  return loadDrafts(true);
}
export async function exportPendingGroup(id: string) {
  if (!pendingGroups.some(group => group.id === id && group.canExport))
    throw Error("无法导出这份待恢复记录，请重新检查。");
  exportedRecords.delete(id);
  if (desktop) {
    const ok = await invoke<boolean>("export_pending", { id });
    if (ok) exportedRecords.set(id, id);
    return ok;
  }
  const { data, stamp } = await pendingData(id);
  const ok = await output("Studio.pending", "json", data);
  if (ok) exportedRecords.set(id, stamp);
  return ok;
}
export async function quarantinePendingGroup(id: string): Promise<void> {
  const stamp = exportedRecords.get(id);
  if (!stamp || !pendingGroups.some(group => group.id === id && group.canExport))
    throw Error("请先导出并确认保存这份待恢复记录。");
  await flushWrites();
  if (desktop) await invoke("quarantine_pending", { id });
  else await quarantineBrowserRecord(id, stamp);
  exportedRecords.delete(id);
}
// A synchronous pagehide save supersedes older queued writes, including
// when the browser later resumes the same tab from its back-forward cache.
const syncSaves = new Map<string, number>();
export function browserWrite(id: string, data: string) {
  checkPendingWrite(id);
  if (revisions.get(id)?.startsWith(marker)) return;
  if ((localStorage.getItem(prefix + id) ?? undefined) !== revisions.get(id))
    throw Error("草稿已在外部更改，请另存副本并重启");
  localStorage.setItem(prefix + id, data);
  syncSaves.set(id, (syncSaves.get(id) ?? 0) + 1);
  record(id, data, data);
}
const queue = writeQueue();
export function save(d: Draft, data = JSON.stringify(d)) {
  const id = d.id;
  const before = syncSaves.get(id);
  return queue.enqueue([id], async () => {
    if (syncSaves.get(id) !== before) return;
    if (!desktop) checkPendingWrite(id);
    const previous = revisions.get(id);
    const rev = desktop
      ? await invoke<string>("write_draft", { data, expected: previous ?? null })
      : await storeDraft(prefix + id, data, previous);
    if (syncSaves.get(id) === before) record(id, rev, data);
  });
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
export const flushWrites = queue.flush;

export function saveGroup(group: Draft[]) {
  if (!group.length) return Promise.resolve();
  const rows = group.map(d => ({ id: d.id, data: JSON.stringify(d) }));
  return queue.enqueue(rows.map(row => row.id), async () => {
    const refs = desktop
      ? await invoke<string[]>("write_group", { rows: rows.map(row => row.data) })
      : await storeGroup(rows);
    rows.forEach(({ id, data }, i) => record(id, refs[i], data));
  });
}
