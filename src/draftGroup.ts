import { localStorage } from "./storage.ts";
import { marker, blobStore, storeDraft } from "./overflow.ts";

export const prefix = "otgs.v1:";
export type DraftRow = { id: string; data: string };
const pending = "otgs.pending.v1:";
const isolated = "otgs.quarantine.v1:";
const conflict = "中断的项目写入与已有草稿冲突，已保留原稿和待恢复数据。";

// Only batch creation and startup need this lock. Normal editing still uses
// per-document locks. Without Web Locks, serialize within this tab.
let local = Promise.resolve();
async function exclusive<T>(action: () => Promise<T>): Promise<T> {
  if (typeof globalThis.navigator?.locks?.request === "function")
    return await navigator.locks.request(localStorage.name("otgs.batch"), action);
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
    for (const row of rows) checkPendingWrite(row.id);
    if (new Set(rows.map(row => row.id)).size !== rows.length ||
        rows.some(row => localStorage.getItem(prefix + row.id) !== null))
      throw Error("草稿标识重复");
    if (rows.length === 1)
      return [await storeDraft(prefix + rows[0].id, rows[0].data, undefined)];
    if (localStorage.keys().some(key => key.startsWith(pending)))
      throw Error("有待恢复项目，请先处理后再批量写入。");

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

export type PendingGroup = {
  id: string;
  kind: "conflict" | "damaged" | "blocked";
  count: number;
  titles: string[];
  conflicts: string[];
  message: string;
  canExport: boolean;
};
export type DraftEntry = [id: string, rev: string, data: string];
export type Library = { rows: DraftEntry[]; issues: PendingGroup[] };
type Check = (id: string, data: string) => { title: string };
type Journal = { id: string; data: string | null; canExport: boolean };
type Snapshot = { rows: DraftEntry[]; pending: Journal | null };
type Lookup = (id: string) => Promise<DraftEntry | undefined>;

// A journal contains serialized v1 drafts. Windows stages the strings directly,
// HTML pairs each string with an id. Both must pass the full Studio validator
// before any missing file is published, including the final row of the group.
async function inspect(source: Journal, native: boolean, check: Check, lookup: Lookup) {
  const issue: PendingGroup = {
    id: source.id, canExport: source.canExport, count: 0, titles: [], conflicts: [],
    kind: "blocked", message: "写入暂时受阻。请检查存储空间和权限后重试。",
  };
  let invalid = false, blocked = !source.canExport;
  let entries: unknown = [];
  if (source.canExport) {
    try { entries = JSON.parse(source.data ?? "null"); }
    catch { invalid = true; }
    if (!Array.isArray(entries) || entries.length < 2) invalid = true;
  }
  const seen = new Set<string>();
  const matches = new Set<string>();
  const missing: DraftRow[] = [];
  const refs = new Map<string, string>();
  if (Array.isArray(entries)) {
    issue.count = entries.length;
    for (const item of entries) {
      const data = native ? item : item?.data;
      let id: string;
      try {
        if (typeof data !== "string") throw Error();
        id = native ? JSON.parse(data).id : item.id;
        const key = native && typeof id === "string" ? id.toLowerCase() : id;
        if (typeof id !== "string" || !id || seen.has(key) ||
            (native && !/^[\da-f-]{36}$/i.test(id))) throw Error();
        const { title } = check(id, data);
        seen.add(key);
        issue.titles.push(title);
      } catch {
        invalid = true;
        continue;
      }
      try {
        const prior = await lookup(id);
        if (!prior) missing.push({ id, data });
        else if (prior[2] === data) {
          matches.add(prior[0]);
          refs.set(prior[0], prior[1]);
        } else issue.conflicts.push(prior[0]);
      } catch {
        blocked = true;
      }
    }
  }
  if (invalid) {
    issue.kind = "damaged";
    issue.message = "写入记录损坏，项目可能不完整。已保留原始记录，未补写草稿。";
  } else if (issue.conflicts.length) {
    issue.kind = "conflict";
    issue.message = "待恢复内容与已有草稿不同。请先导出原稿和待恢复记录，核对后重试。";
  } else if (!source.canExport) {
    issue.message = "暂时无法读取写入记录，项目可能不完整。请检查本地存储是否可用后重试。";
  }
  return { issue, matches, missing, refs, ready: !invalid && !blocked && !issue.conflicts.length };
}

// Re-check the exact pending bytes under the process lock before replay.
// Reread once after a replay attempt, including a partially failed write.
// Older desktop IPC mocks/hosts return just the list of drafts.
export async function desktopRows(
  read: (replay: string | null) => Promise<Snapshot | DraftEntry[]>,
  check: Check,
): Promise<Library> {
  let replay: string | null = null;
  for (;;) {
    const snapshot = await read(replay);
    if (Array.isArray(snapshot)) return { rows: snapshot, issues: [] };
    const { rows, pending } = snapshot;
    if (!pending) return { rows, issues: [] };
    const index = new Map(rows.map(row => [row[0].toLowerCase(), row]));
    const state = await inspect(pending, true, check, async id => index.get(id.toLowerCase()));
    if (state.ready && replay === null) {
      replay = pending.id;
      continue;
    }
    if (state.ready && replay !== pending.id)
      state.issue.message = "待恢复记录已变化，请重新检查后重试。";
    return { rows: rows.filter(row => !state.matches.has(row[0])), issues: [state.issue] };
  }
}

let retained = new Map<string, string>();
let reserved = new Set<string>();
export function checkPendingWrite(id: string) {
  if (reserved.has(id)) throw Error("此草稿属于待恢复项目，请先检查写入记录。");
}
async function pendingSource(key: string, value: string): Promise<Journal> {
  try {
    const data = value === marker + key ? await blobStore(value) : value;
    return { id: key, data, canExport: true };
  } catch {
    return { id: key, data: null, canExport: false };
  }
}

const changed = "待恢复记录已变化，请重新检查并导出。";
async function pendingCopy(id: string) {
  const value = retained.get(id);
  if (!id.startsWith(pending) || value === undefined || localStorage.getItem(id) !== value)
    throw Error(changed);
  const { data } = await pendingSource(id, value);
  if (data === null) throw Error("无法读取待恢复记录。");
  return { value, data };
}

// Bind confirmation to the actual bytes offered for download, not just an
// immutable-looking IndexedDB key. Fall back to exact content on older hosts.
async function fingerprint(data: string) {
  if (!crypto.subtle) return "raw:" + data;
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(data));
  return Array.from(new Uint8Array(bytes), byte => byte.toString(16).padStart(2, "0")).join("");
}
export function pendingData(id: string) {
  return exclusive(async () => {
    const { data } = await pendingCopy(id);
    return { data, stamp: await fingerprint(data) };
  });
}

// The quarantine namespace is never used by the draft or replay scanners.
// Store large copies directly under an immutable, non-pointer IndexedDB key:
// a full localStorage must not prevent preserving the entire record.
async function preserve(data: string, stamp: string, large: boolean) {
  const key = isolated + (stamp.startsWith("raw:") ? crypto.randomUUID() : stamp);
  const prior = localStorage.getItem(key);
  if (prior !== null) {
    if (prior !== data) throw Error("隔离区已有不同内容，原记录已保留。");
    return;
  }
  if (!large) {
    try {
      localStorage.setItem(key, data);
      if (localStorage.getItem(key) !== data) throw Error("隔离副本未通过复核。");
      return;
    } catch (e) {
      if (!(e instanceof DOMException && e.name === "QuotaExceededError")) throw e;
    }
  }
  try { await blobStore(key, data); }
  catch (e) {
    // An interrupted prior attempt may already have preserved this exact copy.
    if (!(e instanceof DOMException && e.name === "ConstraintError")) throw e;
  }
  if (await blobStore(key) !== data) throw Error("隔离副本未通过复核。");
}

export function quarantineBrowserRecord(id: string, stamp: string) {
  return exclusive(async () => {
    const { value, data } = await pendingCopy(id);
    if (await fingerprint(data) !== stamp) throw Error(changed);
    const large = value === marker + id;
    await preserve(data, stamp, large);
    if (large && await blobStore(value) !== data) throw Error(changed);
    if (localStorage.getItem(id) !== value) throw Error(changed);
    localStorage.removeItem(id);
    if (localStorage.getItem(id) !== null) throw Error("原记录尚未隔离，请重试。");
    retained.delete(id);
    if (large) {
      // Corrupt stores can contain an unexpected second reference. Keep the
      // old blob if we cannot positively establish that it is unreferenced.
      try {
        if (!localStorage.keys().some(key => localStorage.getItem(key) === value))
          await blobStore(value, null);
      } catch { /* The fully verified quarantine copy is already durable. */ }
    }
  });
}

async function lookup(id: string): Promise<DraftEntry | undefined> {
  const rev = localStorage.getItem(prefix + id);
  if (rev === null) return;
  const data = rev.startsWith(marker) ? await blobStore(rev) : rev;
  return [id, rev, data];
}

// If access to a single record is denied, still enumerate the other keys.
// A failure to enumerate storage itself remains a library-wide error.
async function inspectBrowserJournal(key: string, check: Check) {
  let value: string | null | undefined;
  try { value = localStorage.getItem(key); }
  catch { value = undefined; }
  if (value === null) return;
  const source = value === undefined
    ? { id: key, data: null, canExport: false }
    : await pendingSource(key, value);
  return { value, ...await inspect(source, false, check, lookup) };
}

export function browserRows(check: Check): Promise<Library> {
  return exclusive(async () => {
    const hidden = new Set<string>();
    const issues: PendingGroup[] = [];
    const keys = localStorage.keys();
    const journals = keys.filter(key => key.startsWith(pending));
    const keep = new Map<string, string>(), protect = new Set<string>();
    for (const key of journals) {
      // Never silently accept a half-written group. Only exact matches are
      // withheld. Conflicting originals remain accessible for rescue/export.
      let state = await inspectBrowserJournal(key, check);
      if (!state) continue;
      if (state.ready && state.value !== undefined) {
        try {
          for (const row of state.missing) {
            if (localStorage.getItem(key) !== state.value) throw Error(conflict);
            state.refs.set(row.id, await storeDraft(prefix + row.id, row.data, undefined));
          }
          for (const [id, ref] of state.refs)
            if (localStorage.getItem(prefix + id) !== ref) throw Error(conflict);
          finish(key, state.value);
          continue;
        } catch {
          // Storage may have filled halfway through or changed in another tab.
          // Reinspect instead of hiding or deleting any conflicting original.
          state = await inspectBrowserJournal(key, check);
          if (!state) continue;
        }
      }
      if (state.value !== undefined) keep.set(key, state.value);
      for (const id of state.matches) {
        hidden.add(id);
        protect.add(id);
      }
      for (const row of state.missing) protect.add(row.id);
      issues.push(state.issue);
    }
    const rows: DraftEntry[] = [];
    for (const key of journals.length ? localStorage.keys() : keys) {
      if (!key.startsWith(prefix)) continue;
      const id = key.slice(prefix.length);
      if (hidden.has(id)) continue;
      const raw = localStorage.getItem(key);
      if (raw !== null) rows.push([id, raw, raw]);
    }
    retained = keep;
    reserved = protect;
    return { rows, issues };
  });
}
