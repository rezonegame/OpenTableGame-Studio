import { invoke, isTauri } from "@tauri-apps/api/core";
import type { Draft } from "./model";
export const desktop = isTauri();
const prefix = "otgs.v1:";
export async function drafts() {
  const rows: string[] = desktop
    ? await invoke("read_drafts")
    : Object.keys(localStorage)
        .filter((k) => k.startsWith(prefix))
        .map((k) => localStorage.getItem(k)!);
  return rows
    .map((s) => JSON.parse(s) as Draft)
    .filter((d) => d.version === 1)
    .sort((a, b) => b.date - a.date);
}
let queue = Promise.resolve();
export function save(d: Draft) {
  const data = JSON.stringify(d),
    id = d.id;
  queue = queue
    .catch(() => {})
    .then(async () => {
      if (desktop) await invoke("write_draft", { data });
      else localStorage.setItem(prefix + id, data);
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
      if (desktop) return invoke<void>("write_group", { rows });
      const created: string[] = [];
      try {
        for (const [i, d] of group.entries()) {
          const key = prefix + d.id;
          if (localStorage.getItem(key) !== null) throw Error("草稿标识重复");
          localStorage.setItem(key, rows[i]);
          created.push(key);
        }
      } catch (e) {
        for (const key of created) localStorage.removeItem(key);
        throw e;
      }
    });
  return queue;
}
