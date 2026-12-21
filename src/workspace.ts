import type { Draft } from "./model.ts";
import { catalog, validTools } from "./catalog.ts";
export type Snapshot = {
  at: number;
  label: string;
  locked: boolean;
  data: string;
};
export function retain(list: Snapshot[], entry: Snapshot) {
  let count = 0,
    size = 0;
  return [entry, ...list].filter((s) => {
    if (s.locked) return true;
    count++;
    size += s.data.length;
    return count === 1 || (count <= 16 && size <= 12000000);
  });
}
export type Reference = {
  live?: boolean;
  doc: string;
  item: string;
  title: string;
  text: string;
};
export function reference(d: Draft, item: string): Reference | undefined {
  const p = d.items.find((p) => p.id === item);
  if (item && !p) return;
  return {
    doc: d.id,
    item,
    title: p?.title ?? d.title,
    text: p?.text ?? d.rules,
  };
}
export function validRef(r?: Reference) {
  return (
    r === undefined ||
    (!!r &&
      (r.live === undefined || typeof r.live === "boolean") &&
      typeof r.doc === "string" &&
      typeof r.item === "string" &&
      typeof r.title === "string" &&
      typeof r.text === "string")
  );
}
export function changed(old: Reference, now: Reference) {
  return old.text !== now.text || old.title !== now.title;
}
export const presets = [
  { name: "全部组件", ids: catalog.map<number>(t => t.id).sort((a,b)=>a-b) },
  { name: "创意构思", ids: [0, 2, 9] },
  { name: "卡牌制作", ids: [1, 4, 8] },
  { name: "机制测试", ids: [0, 3, 5, 6, 11] },
  { name: "仅画板", ids: [0] },
  { name: "版图制作", ids: [7, 4] },
  { name: "快速原型", ids: [0, 1, 7, 4] },
  { name: "记录试玩", ids: [5, 10] },
];
export type Prefs = {
  active: number[];
  saved: typeof presets;
  compact: boolean;
};
export function preferences(raw: string | null): Prefs {
  return readPreferences(raw) ?? {
    active: presets[0].ids.slice(),
    saved: [],
    compact: false,
  };
}
export function readPreferences(raw: string | null): Prefs | undefined {
  if (!raw) return;
  try {
    const p = JSON.parse(raw);
    const ok = validTools;
    if (
      ok(p.active) &&
      Array.isArray(p.saved) &&
      p.saved.every((s: any) => s && typeof s.name === "string" && ok(s.ids)) &&
      typeof p.compact === "boolean"
    ) {
      if (p.active.join(",") === "0,1,2,3,4,5,6,7,8,9") p.active.push(10);
      if (p.active.join(",") === "0,1,2,3,4,5,6,7,8,9,10") p.active.push(11);
      return p;
    }
  } catch {}
}
