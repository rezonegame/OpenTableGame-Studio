import { restorePlan, type Archive } from "./archive.ts";
import type { Draft } from "./model.ts";
import type { Snapshot } from "./workspace.ts";

type Personal = Archive["personal"];
type Key = keyof Personal;
type Raw = Record<Key, string | null>;
const keys: Key[] = ["stock", "library", "resources", "calculators", "space"];
export type RestoreIO = {
  read: (key: Key) => Promise<string | null>;
  replace: (key: Key, value: string | null, expected: string | null) => Promise<void>;
  history: (id: string) => Promise<Snapshot[]>;
  putHistory: (id: string, value: Snapshot[], expected: Snapshot[]) => Promise<unknown>;
  inspect: () => Promise<{ pending: boolean; ids: Set<string> }>;
  publish: (docs: Draft[]) => Promise<void>;
  storage: Pick<Storage, "getItem" | "setItem" | "removeItem">;
};

// No draft bodies or personal data are duplicated in the receipt. The original
// archive is needed to replay an interrupted restore. Replaying the same UUID
// allocation sequence also preserves references inside historical snapshots.
type Receipt = {
  ids: string[];
  docs: string[];
  stock: number;
  library: number;
  space: boolean;
  before: string[];
  after: string[];
  rows: string;
};
const keyPrefix = "otgs.restore.v1:";
const recent = keyPrefix + "latest";
const changed = "恢复期间资料已更改。请重新选择备份，核对已写入的内容。";
const blocked = "请重新打开工作台，先在启动台检查待恢复项目。";
const stale = "上次恢复后资料发生变化，无法安全续写。请核对已有副本。";
const fingerprint = async (value: unknown) => {
  const data = new TextEncoder().encode(JSON.stringify(value));
  const hash = await crypto.subtle.digest("SHA-256", data);
  return [...new Uint8Array(hash)].map(n => n.toString(16).padStart(2, "0")).join("");
};
export const archiveStamp = (a: Archive) => fingerprint(a);
export function previousRestore(storage: RestoreIO["storage"], stamp: string) {
  if (storage.getItem(keyPrefix + stamp) !== null) return "interrupted";
  if (storage.getItem(recent) === stamp) return "done";
}

function receipt(raw: string): Receipt {
  try {
    const r: Receipt = JSON.parse(raw);
    const validIds = (ids: string[]) => Array.isArray(ids) && ids.every(id =>
      typeof id === "string" && /^[0-9a-f-]{36}$/i.test(id)) && new Set(ids).size === ids.length;
    if (validIds(r.ids) && validIds(r.docs) && typeof r.space === "boolean" &&
        [r.stock, r.library].every(n => Number.isSafeInteger(n) && n >= 0) &&
        [r.before,r.after].every(list=>Array.isArray(list) && list.length === keys.length)) return r;
  } catch { /* Keep the damaged receipt intact until an explicit new restore. */ }
  throw Error("无法读取之前的恢复进度。请先核对已有副本。");
}

export async function restoreSession(
  a: Archive, space: boolean, data: Personal, raw: Raw, io: RestoreIO,
  stamp: string, startOver = false,
) {
  const key = keyPrefix + stamp;
  const original = io.storage.getItem(key);
  const last = io.storage.getItem(recent);
  const saved = original !== null && !startOver ? receipt(original) : undefined;
  const before = await Promise.all(keys.map(k => fingerprint(data[k])));
  const base = { ...data };
  if (saved) {
    if (before.some((s,i) => s !== saved.before[i] && s !== saved.after[i])) throw Error(stale);
    // Stock and card conflicts allocate new IDs. Re-plan against the original
    // prefix, then compare the complete resulting values before writing.
    base.stock = data.stock.slice(0, saved.stock);
    base.library = data.library.slice(0, saved.library);
  }
  const ids: string[] = [];
  const { rows, next, conflicts } = restorePlan(a, base, saved?.space ?? space, () => {
    const id = saved ? saved.ids[ids.length] : crypto.randomUUID();
    if (!id) throw Error(stale);
    ids.push(id);
    return id;
  });
  const group = rows.map(r => r.doc);
  const after = await Promise.all(keys.map(k => fingerprint(next[k])));
  const record: Receipt = {
    ids, docs: group.map(d => d.id), space: saved?.space ?? space, before, after,
    stock: data.stock.length, library: data.library.length, rows: await fingerprint(rows),
  };
  if (saved && (saved.rows !== record.rows || saved.ids.length !== ids.length ||
      after.some((s,i) => s !== saved.after[i]) ||
      JSON.stringify(record.docs) !== JSON.stringify(saved.docs))) throw Error(stale);
  const serialized = saved ? original! : JSON.stringify(record);
  const verify = (value: string | null) => {
    if (io.storage.getItem(key) !== value || io.storage.getItem(recent) !== last)
      throw Error("其他窗口已执行恢复。请重新打开工作台。");
  };
  async function checkDrafts() {
    const current = await io.inspect();
    if (current.pending) throw Error(blocked);
    if (record.docs.some(id => current.ids.has(id)))
      throw Error("已找到之前写入的草稿。请重新打开工作台核对副本，避免重复恢复。");
  }
  async function verifyPersonal(expected: Raw) {
    for (const k of keys)
      if ((await io.read(k)) !== expected[k]) throw Error(changed);
  }
  await checkDrafts();
  let used = false;
  async function commit() {
    if (used) throw Error("此恢复计划已执行。请重新选择备份。");
    used = true;
    await checkDrafts();
    await verifyPersonal(raw);
    verify(original);
    io.storage.setItem(key, serialized);
    const undo: (() => Promise<unknown>)[] = [];
    const expected = { ...raw };
    let publishing = false;
    // A rejected IPC call may already have persisted its write. On an
    // ambiguous reply retain the receipt so retries reuse the allocated IDs.
    let uncertain: (() => Promise<boolean>) | undefined;
    try {
      for (const row of rows) {
        if (!row.history.length) continue;
        const id = row.doc.id;
        if (saved && JSON.stringify(await io.history(id)) === JSON.stringify(row.history)) continue;
        uncertain = async () => (await io.history(id)).length > 0;
        await io.putHistory(id, row.history, []);
        uncertain = undefined;
        undo.push(() => io.putHistory(id, [], row.history));
      }
      for (const [i, k] of keys.entries()) {
        if (before[i] === after[i]) continue;
        const value = JSON.stringify(next[k]);
        uncertain = async () => (await io.read(k)) !== raw[k];
        await io.replace(k, value, raw[k]);
        uncertain = undefined;
        expected[k] = value;
        undo.push(() => io.replace(k, raw[k], value));
      }
      await verifyPersonal(expected);
      for (const row of rows)
        if (row.history.length && JSON.stringify(await io.history(row.doc.id)) !== JSON.stringify(row.history))
          throw Error("写入的历史版本未通过复核，已停止恢复。");
      await checkDrafts();
      verify(serialized);
      if (group.length) {
        publishing = true;
        await io.publish(group);
      }
    } catch (e) {
      // IPC may fail after a successful write or while a draft journal remains
      // replayable. Rolling history back in either case would orphan the drafts.
      if (publishing) {
        try { await checkDrafts() }
        catch {
          throw Error("草稿可能已部分写入，保留历史和个人资料，请勿重复导入。" + blocked + String(e));
        }
      }
      let partial = false;
      if (uncertain) {
        try { partial = await uncertain() } catch { partial = true }
      }
      for (const revert of undo.reverse()) {
        try { await revert() } catch { partial = true }
      }
      if (!partial && !saved && io.storage.getItem(key) === serialized) {
        if (original === null) io.storage.removeItem(key);
        else io.storage.setItem(key, original);
      }
      if (partial) throw Error("部分资料无法回退，请先核对个人资料和历史。" + String(e));
      throw e;
    }
    // Once published, a full browser store must never cause a second restore.
    let warning = "";
    try {
      verify(serialized);
      io.storage.setItem(recent, stamp);
      io.storage.removeItem(key);
    } catch {
      warning = "副本已写入，恢复进度未清除，请勿重复导入。";
    }
    return { group, space: next.space, applySpace: record.space, stock: next.stock, warning };
  }
  return { conflicts, commit, resume: !!saved, applySpace: record.space };
}
