import { localStorage } from "./storage.ts";
// Keep small drafts synchronous. When localStorage fills, publish a pointer
// only after the new immutable revision has committed to IndexedDB.
export const marker = "otgs.large:";
// An older pointer can disappear between enumerating a library and reading
// IndexedDB when another tab saves. Only retry on an observed revision change.
export async function readRevision(key: string, rev: string) {
  for (let attempt = 0; attempt < 3; attempt++) {
    if (!rev.startsWith(marker)) return { rev, data: rev };
    try {
      const data = await blobStore(rev);
      if (localStorage.getItem(key) === rev) return { rev, data };
    } catch (e) {
      if (localStorage.getItem(key) === rev) throw e;
    }
    const next = localStorage.getItem(key);
    if (!next) throw Error("原稿已移动或删除，请导出救援副本。");
    rev = next;
  }
  throw Error("草稿正在另一窗口中更新，请稍后再试。");
}
export function blobStore(key: string, data?: string | null): Promise<string> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(localStorage.name("otgs.large"), 1);
    request.onupgradeneeded = () => request.result.createObjectStore("drafts");
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      try {
      const tx = db.transaction(
        "drafts",
        data === undefined ? "readonly" : "readwrite",
      );
      const drafts = tx.objectStore("drafts");
      const op =
        data === undefined
          ? drafts.get(key)
          : data === null
            ? drafts.delete(key)
            : drafts.add(data, key);
      tx.oncomplete = () => {
        db.close();
        if (data === undefined && typeof op.result !== "string")
          reject(Error("草稿数据缺失"));
        else resolve(String(op.result ?? ""));
      };
      tx.onabort = () => {
        db.close();
        reject(tx.error??Error("大型草稿写入中断"));
      };
      } catch(e) { db.close(); reject(e); }
    };
  });
}
export function storeDraft(key:string,data:string,previous:string|undefined){
  const write=()=>commitDraft(key,data,previous);
  return typeof globalThis.navigator?.locks?.request === "function"
    ? navigator.locks.request(localStorage.name("otgs.write."+key),write) : write();
}
async function commitDraft(
  key: string,
  data: string,
  previous: string | undefined,
) {
  function check() {
    if ((localStorage.getItem(key) ?? undefined) !== previous)
      throw Error("草稿已在外部更改，请另存副本并重启");
  }
  check();
  if (!previous?.startsWith(marker)) {
    try {
      localStorage.setItem(key, data);
      return data;
    } catch (e) {
      if (!(e instanceof DOMException && e.name === "QuotaExceededError"))
        throw e;
    }
  }
  const next = marker + crypto.randomUUID();
  await blobStore(next, data);
  try {
    check();
    localStorage.setItem(key, next);
  } catch (e) {
    await blobStore(next, null).catch(() => {});
    throw e;
  }
  if (previous?.startsWith(marker))
    void blobStore(previous, null).catch(() => {});
  return next;
}
