import { invoke, isTauri } from "@tauri-apps/api/core";
import type { Draft } from "./model";
export const desktop = isTauri();
const prefix = "otgs.v1:";
import { validateDraft } from "./model";
export const damaged: string[] = [];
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
    : Object.keys(localStorage)
        .filter((k) => k.startsWith(prefix))
        .map((k) => {
          const raw = localStorage.getItem(k)!;
          return [k.slice(prefix.length), raw, raw];
        });
  const list: Draft[] = [];
  for (const [id, rev, data] of rows) {
    try {
      list.push(decode(id, data));
      revisions.set(id, rev);
    } catch {
      damaged.push(id);
    }
  }
  return list.sort((a, b) => b.date - a.date);
}
export function browserWrite(id: string, data: string) {
  if ((localStorage.getItem(prefix + id) ?? undefined) !== revisions.get(id))
    throw Error("草稿已在外部更改，请另存副本并重启");
  localStorage.setItem(prefix + id, data);
  revisions.set(id, data);
}
let queue = Promise.resolve();
export function save(d: Draft) {
  const data = JSON.stringify(d),
    id = d.id;
  queue = queue
    .catch(() => {})
    .then(async () => {
      if (desktop)
        revisions.set(
          id,
          await invoke<string>("write_draft", {
            data,
            expected: revisions.get(id) ?? null,
          }),
        );
      else browserWrite(id, data);
    });
  return queue;
}
export async function output(
  name: string,
  extension: string,
  data: string | Uint8Array,
) {
  const bytes =
    typeof data === "string" ? new TextEncoder().encode(data) : data;
  if (desktop)
    return invoke<boolean>("export_file", {
      extension,
      bytes: Array.from(bytes),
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
        group.forEach((d, i) => revisions.set(d.id, hashes[i]));
        return;
      }
      const created: string[] = [];
      try {
        for (const [i, d] of group.entries()) {
          const key = prefix + d.id;
          if (localStorage.getItem(key) !== null) throw Error("草稿标识重复");
          localStorage.setItem(key, rows[i]);
          created.push(key);
        }
        group.forEach((d, i) => revisions.set(d.id, rows[i]));
      } catch (e) {
        for (const key of created) localStorage.removeItem(key);
        throw e;
      }
    });
  return queue;
}
