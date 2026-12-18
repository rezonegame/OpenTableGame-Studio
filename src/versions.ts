import { invoke } from "@tauri-apps/api/core";
import { desktop } from "./io";
import { retain, type Snapshot } from "./workspace";
let queue: Promise<unknown> = Promise.resolve();
function browser(id: string, data?: Snapshot[]): Promise<Snapshot[]> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open("otgs.history", 1);
    req.onupgradeneeded = () => req.result.createObjectStore("versions");
    req.onerror = () => reject(req.error);
    req.onsuccess = () => {
      const db = req.result,
        tx = db.transaction("versions", data ? "readwrite" : "readonly"),
        s = tx.objectStore("versions");
      const op = data ? s.put(data, id) : s.get(id);
      tx.oncomplete = () => {
        db.close();
        resolve(data ?? op.result ?? []);
      };
      tx.onabort = () => {
        db.close();
        reject(tx.error);
      };
    };
  });
}
async function read(id: string): Promise<Snapshot[]> {
  if (!desktop) return browser(id);
  const rows = JSON.parse(await invoke<string>("read_versions", { id }));
  if (
    !Array.isArray(rows) ||
    rows.some(
      (r) =>
        !r ||
        typeof r.data !== "string" ||
        typeof r.label !== "string" ||
        typeof r.at !== "number" ||
        typeof r.locked !== "boolean",
    )
  )
    throw Error("历史文件异常，已停止写入");
  return rows;
}
function enqueue(id: string, update?: (list: Snapshot[]) => Snapshot[]) {
  const job = queue.then(async () => {
    const list = await read(id);
    if (!update) return list;
    const next = update(list);
    if (desktop)
      await invoke("write_versions", { id, data: JSON.stringify(next) });
    else await browser(id, next);
    return next;
  });
  queue = job.catch(() => {});
  return job;
}
export const versions = (id: string) => enqueue(id);
export function restoreHistory(id: string, rows: Snapshot[]) {
  return enqueue(id, current => {
    if (current.length && rows.length) throw Error("版本标识冲突");
    return rows;
  });
}
export const flushVersions = () => queue;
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
