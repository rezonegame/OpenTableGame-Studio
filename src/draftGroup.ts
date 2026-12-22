import { localStorage } from "./storage.ts";
import { marker, blobStore, storeDraft } from "./overflow.ts";

export const prefix = "otgs.v1:";
export type DraftRow = { id: string; data: string };
const pending = "otgs.pending.v1:";
const conflict = "中断的项目写入与已有草稿冲突，已保留原稿和待恢复数据。";

// Only batch creation and startup need this lock. Normal editing still uses
// per-document locks. Without Web Locks, serialize within this tab.
let local = Promise.resolve();
function exclusive<T>(action: () => Promise<T>) {
  if (typeof globalThis.navigator?.locks?.request === "function")
    return navigator.locks.request(localStorage.name("otgs.batch"), action);
  const job = local.then(action);
  local = job.then(() => {}, () => {});
  return job;
}

// Stage the complete group before publishing any draft. A journal blob has a
// dedicated name so a corrupt pointer can never cause a draft blob deletion.
async function stage(key: string, rows: DraftRow[]) {
  const data = JSON.stringify(rows);
  try {
    localStorage.setItem(key, data);
    return data;
  } catch (e) {
    if (!(e instanceof DOMException && e.name === "QuotaExceededError")) throw e;
  }
  const ref = marker + key;
  await blobStore(ref, data);
  try {
    localStorage.setItem(key, ref);
    return ref;
  } catch (e) {
    await blobStore(ref, null).catch(() => {});
    throw e;
  }
}

function finish(key: string, value: string) {
  if (localStorage.getItem(key) !== value) throw Error(conflict);
  localStorage.removeItem(key);
  if (value === marker + key) void blobStore(value, null).catch(() => {});
}

export function storeGroup(rows: DraftRow[]) {
  return exclusive(async () => {
    if (new Set(rows.map(row => row.id)).size !== rows.length ||
        rows.some(row => localStorage.getItem(prefix + row.id) !== null))
      throw Error("草稿标识重复");
    if (rows.length === 1)
      return [await storeDraft(prefix + rows[0].id, rows[0].data, undefined)];

    const key = pending + crypto.randomUUID();
    if (localStorage.getItem(key) !== null) throw Error(conflict);
    const value = await stage(key, rows);
    const created: string[] = [];
    try {
      for (const row of rows)
        created.push(await storeDraft(prefix + row.id, row.data, undefined));
      finish(key, value);
      return created;
    } catch (e) {
      // A live failure (e.g. quota) cancels the import, including any newly
      // created overflow records. Never remove a revision changed elsewhere.
      for (const [i, rev] of created.entries()) {
        const id = prefix + rows[i].id;
        if (localStorage.getItem(id) !== rev) continue;
        localStorage.removeItem(id);
        if (rev.startsWith(marker)) await blobStore(rev, null).catch(() => {});
      }
      finish(key, value);
      throw e;
    }
  });
}

async function recover(key: string, check: (id: string, data: string) => void) {
  const value = localStorage.getItem(key);
  if (value === null) return;
  const rows = JSON.parse(value === marker + key ? await blobStore(value) : value);
  if (!Array.isArray(rows) || rows.length < 2) throw Error(conflict);
  const seen = new Set<string>();
  const missing: DraftRow[] = [];
  // Validate every row before replay. No user-supplied storage keys.
  for (const row of rows) {
    if (typeof row?.id !== "string" || !row.id || seen.has(row.id) ||
        typeof row.data !== "string") throw Error(conflict);
    seen.add(row.id);
    check(row.id, row.data);
    const rev = localStorage.getItem(prefix + row.id);
    if (rev === null) missing.push(row);
    else if ((rev.startsWith(marker) ? await blobStore(rev) : rev) !== row.data)
      throw Error(conflict);
  }
  for (const row of missing)
    await storeDraft(prefix + row.id, row.data, undefined);
  finish(key, value);
}

export function browserRows(check: (id: string, data: string) => void) {
  return exclusive(async () => {
    for (const key of localStorage.keys())
      if (key.startsWith(pending)) await recover(key, check);
    const rows: [string, string, string][] = [];
    for (const key of localStorage.keys()) {
      if (!key.startsWith(prefix)) continue;
      const raw = localStorage.getItem(key);
      if (raw !== null) rows.push([key.slice(prefix.length), raw, raw]);
    }
    return rows;
  });
}
