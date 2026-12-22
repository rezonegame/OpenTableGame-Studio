import { localStorage } from "./storage.ts";
import { invoke } from "@tauri-apps/api/core";
import { personal, parseArchive, type Archive, restorePlan } from "./archive";
import { desktop, flushWrites, saveGroup } from "./io";
import { versions, restoreHistory } from "./versions";
import type { Draft } from "./model";
import { inventory, inventoryError } from "./stock";

const keys = {
  stock: "studio.stock",
  library: "otgs.personal.v1",
  resources: "otgs.resources",
  calculators: "otgs.calc.v1",
  space: "otgs.space",
};
type Key = keyof typeof keys;
const native = (k: Key) =>
  desktop && ["stock", "library", "resources"].includes(k);
async function read(k: Key) {
  return native(k)
    ? await invoke<string>("read_" + k)
    : localStorage.getItem(keys[k]);
}
async function write(k: Key, data: string | null) {
  if (native(k))
    await invoke("write_" + k, {
      data: data || (k === "resources" ? "{}" : "[]"),
    });
  else if (data === null) localStorage.removeItem(keys[k]);
  else localStorage.setItem(keys[k], data);
}
async function state() {
  const raw = {
    stock: await read("stock"),
    library: await read("library"),
    resources: await read("resources"),
    calculators: await read("calculators"),
    space: await read("space"),
  };
  const data = personal(
    JSON.parse(raw.stock || "[]"),
    JSON.parse(raw.library || "[]"),
    raw.resources,
    JSON.parse(raw.calculators || "[]"),
    raw.space,
  );
  return { raw, data };
}
export async function backup(docs: Draft[]) {
  await flushWrites().catch(() => {}); // Include the in-memory draft even after a quota error.
  const rows = [];
  for (const doc of docs) rows.push({ doc, history: await versions(doc.id) });
  const raw = JSON.stringify({
    format: "otgs.archive/1",
    created: Date.now(),
    rows,
    personal: (await state()).data,
  });
  parseArchive(raw);
  return raw;
}
export async function prepareRestore(a: Archive, space: boolean) {
  const { raw, data } = await state();
  const { rows, next, conflicts } = restorePlan(a, data, space);
  async function commit() {
    const undo: (() => Promise<unknown>)[] = [];
    try {
      for (const row of rows)
        if (row.history.length) {
          await restoreHistory(row.doc.id, row.history);
          undo.push(() => restoreHistory(row.doc.id, [], row.history));
        }
      for (const k of Object.keys(keys) as Key[]) {
        const value = JSON.stringify(next[k]);
        if (value === JSON.stringify(data[k])) continue;
        if ((await read(k)) !== raw[k])
          throw Error("个人资料已更改，请重新选择备份");
        await write(k, value);
        undo.push(async () => {
          if ((await read(k)) !== value) throw Error("资料有新变更");
          await write(
            k,
            raw[k] || (native(k) ? JSON.stringify(data[k]) : raw[k]),
          );
        });
      }
      const group = rows.map((r) => r.doc);
      if (group.length) await saveGroup(group);
      inventory.value = next.stock;
      inventoryError.value = "";
      return { group, space: next.space };
    } catch (e) {
      let partial = false;
      for (const revert of undo.reverse())
        try {
          await revert();
        } catch {
          partial = true;
        }
      if (partial)
        throw Error(
          "未恢复草稿，部分资料未能回退，请核对个人资料库。" + String(e),
        );
      throw e;
    }
  }
  return { conflicts, commit };
}
