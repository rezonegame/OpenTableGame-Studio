import { archiveStamp, previousRestore, restoreSession } from "./restoreSession.ts";
import { prefix } from "./draftGroup.ts";
import { localStorage } from "./storage.ts";
import { invoke } from "@tauri-apps/api/core";
import { personal, parseArchive, type Archive } from "./archive";
import { desktop, flushWrites, saveGroup } from "./io";
import { versions, restoreHistory, flushVersions } from "./versions";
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
export async function restoreStatus(a: Archive) {
  return previousRestore(localStorage, await archiveStamp(a));
}
async function inspect() {
  if (desktop) {
    type Rows = [string, string, string][];
    const result = await invoke<Rows | { rows: Rows; pending: unknown }>(
      "read_drafts", { replay: null },
    );
    const rows = Array.isArray(result) ? result : result.rows;
    return {
      pending: !Array.isArray(result) && !!result.pending,
      ids: new Set(rows.map(([id]) => id.toLowerCase())),
    };
  }
  const names = localStorage.keys();
  return {
    pending: names.some(k => k.startsWith("otgs.pending.v1:")),
    ids: new Set(names.filter(k => k.startsWith(prefix)).map(k => k.slice(prefix.length))),
  };
}

export async function prepareRestore(
  a: Archive, space: boolean, startOver = false,
) {
  await Promise.all([flushWrites(), flushVersions()]);
  const { raw, data } = await state();
  const stamp = await archiveStamp(a);
  const plan = await restoreSession(a, space, data, raw, {
    read, inspect, history: versions, putHistory: restoreHistory,
    storage: localStorage, publish: saveGroup,
    async replace(k, value, expected) {
      if (native(k)) {
        if (await read(k) !== expected) throw Error("个人资料已在其他窗口更改。");
        await invoke("write_" + k, {
          data: value || JSON.stringify(data[k]), expected,
        });
      } else {
        if (localStorage.getItem(keys[k]) !== expected) throw Error("个人资料已在其他窗口更改。");
        if (value === null) localStorage.removeItem(keys[k]);
        else localStorage.setItem(keys[k], value);
      }
    },
  }, stamp, startOver);
  async function commit() {
    const result = typeof globalThis.navigator?.locks?.request === "function"
      ? await navigator.locks.request(localStorage.name("otgs.restore"), plan.commit)
      : await plan.commit();
    inventory.value = result.stock;
    inventoryError.value = "";
    return result;
  }
  return { ...plan, commit };
}
