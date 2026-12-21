import { localStorage } from "./storage.ts";
// Keep small drafts synchronous. When localStorage fills, publish a pointer
// only after the new immutable revision has committed to IndexedDB.
export const marker = "otgs.large:";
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
  function publish(value: string) {
    if ((localStorage.getItem(key) ?? undefined) !== previous)
      throw Error("草稿已在外部更改，请另存副本并重启");
    localStorage.setItem(key, value);
  }
  if (!previous?.startsWith(marker)) {
    try {
      publish(data);
      return data;
    } catch (e) {
      if (!(e instanceof DOMException && e.name === "QuotaExceededError"))
        throw e;
    }
  }
  const next = marker + crypto.randomUUID();
  await blobStore(next, data);
  try {
    publish(next);
  } catch (e) {
    await blobStore(next, null).catch(() => {});
    throw e;
  }
  if (previous?.startsWith(marker))
    void blobStore(previous, null).catch(() => {});
  return next;
}
