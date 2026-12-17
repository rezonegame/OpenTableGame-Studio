import { resolved, type Draft } from "./model.ts";
import { currentSetup } from "./setup.ts";
import { validName } from "./variables.ts";
export type Binding = { source: string; name: string; last: number };
export type Zone = {
  id: string;
  name: string;
  x: number;
  y: number;
  w: number;
  h: number;
  round: boolean;
  role: "piece" | "slot" | "keep";
  source?: string;
};
export type Table = { w: number; h: number; objects: Zone[] };
export type Chapter = { name: string; body: string; players: number };
export type Term = { name: string; meaning: string };
export type Session = {
  title: string;
  start: number;
  end?: number;
  events: { at: number; name: string }[];
  batch: string;
  config: string;
  price: number;
};
export type Study = {
  name: string;
  inputs: string;
  result: string;
  at: number;
};
export type Design = {
  bindings?: Binding[];
  table?: Table;
  chapters?: Chapter[];
  terms?: Term[];
  studies?: Study[];
  sessions?: Session[];
};
const str = (s: unknown) => typeof s === "string";
const num = (v: unknown) =>
  typeof v === "number" && Number.isFinite(v) && v >= 0;
function list<T>(items: T[] | undefined, check: (v: T) => boolean) {
  return (
    items === undefined ||
    (Array.isArray(items) && items.every((i) => !!i && check(i)))
  );
}
export function validDesign(d: Design) {
  const t = d.table;
  return (
    list(
      d.bindings,
      (b) =>
        str(b.source) &&
        str(b.name) &&
        (b.name === "价格" || validName(b.name)) &&
        num(b.last),
    ) &&
    list(d.chapters, (c) => str(c.name) && str(c.body) && num(c.players)) &&
    list(d.terms, (c) => str(c.name) && str(c.meaning)) &&
    list(
      d.studies,
      (v) => str(v.name) && str(v.inputs) && str(v.result) && num(v.at),
    ) &&
    list(
      d.sessions,
      (v) =>
        str(v.title) &&
        num(v.start) &&
        (v.end === undefined || num(v.end)) &&
        str(v.batch) &&
        str(v.config) &&
        num(v.price) &&
        Array.isArray(v.events) &&
        list(v.events, (e) => num(e.at) && str(e.name)),
    ) &&
    (t === undefined ||
      (!!t &&
        num(t.w) &&
        num(t.h) &&
        t.w >= 100 &&
        t.h >= 100 &&
        t.w <= 5000 &&
        t.h <= 5000 &&
        Array.isArray(t.objects) &&
        t.objects.length <= 500 &&
        list(
          t.objects,
          (o) =>
            str(o.name) &&
            str(o.id) &&
            [o.x, o.y, o.w, o.h].every(num) &&
            o.w > 0 &&
            o.h > 0 &&
            typeof o.round === "boolean" &&
            ["slot", "piece", "keep"].includes(o.role),
        )))
  );
}
export function dependencies(d: Draft) {
  return [
    ...new Set(
      [
        ...d.items.map((p) => p.reference?.doc),
        ...(d.bindings ?? []).map((b) => b.source),
      ].filter((s): s is string => !!s),
    ),
  ];
}
export function synchronize(d: Draft, all: Draft[]) {
  const updates: string[] = [];
  const sources = new Map(all.map((v) => [v.id, v]));
  for (const b of d.bindings ?? []) {
    const src = sources.get(b.source);
    if (!src || !src.project || src.project.id !== d.project?.id) continue;
    if (src.bindings?.some((v) => v.name === b.name)) continue;
    const next =
      b.name === "价格"
        ? src.price
        : src.variables?.find((v) => v.name === b.name)?.value;
    if (next === undefined) continue;
    const local = d.variables?.find((v) => v.name === b.name);
    if (
      (b.name === "价格" ? d.price : local?.value) !== b.last ||
      next === b.last
    )
      continue;
    if (b.name === "价格") d.price = next;
    else if (local) local.value = next;
    b.last = next;
    updates.push(b.name);
  }
  for (const p of d.items) {
    const r = p.reference;
    if (!r?.live || p.text !== r.text || p.title !== r.title) continue;
    const src = sources.get(r.doc);
    if (!src) continue;
    const item = src.items.find((v) => v.id === r.item);
    if (r.item && !item) continue;
    const title = item?.title ?? src.title,
      text = resolved(src, item);
    if (r.title !== title || r.text !== text) {
      p.title = r.title = title;
      p.text = r.text = text;
      updates.push(title);
    }
  }
  return updates;
}
export function rules(d: Draft) {
  const count = currentSetup(d)?.players;
  const text = [
    d.rules,
    ...(d.chapters ?? [])
      .filter((c) => !c.players || c.players === count)
      .map((c) => "## " + c.name + "\n\n" + c.body),
    ...(d.terms?.length
      ? ["## 术语", ...d.terms.map((t) => "- " + t.name + " — " + t.meaning)]
      : []),
  ].join("\n\n");
  return text
    .replaceAll("{{桌面}}", () =>
      d.table
        ? "桌面 " +
          d.table.w +
          " × " +
          d.table.h +
          " mm · 左上角为原点\n\n" +
          d.table.objects
            .map(
              (v) =>
                "- " +
                v.name +
                " (" +
                v.x +
                ", " +
                v.y +
                ") · " +
                v.w +
                " × " +
                v.h +
                " mm",
            )
            .join("\n")
        : "[缺少桌面布局]",
    )
    .replace(
      /\[\[([^\]]+)\]\]/g,
      (m, id) =>
        d.items.find((p) => p.id === id)?.title ??
        d.atlas?.tiles.find((p) => p.id === id)?.title ??
        m,
    );
}
export function tableWarnings(t: Table) {
  const messages = new Set<string>();
  const pieces = t.objects.filter((o) => o.role === "piece");
  for (const p of pieces) {
    if (p.x + p.w > t.w || p.y + p.h > t.h) messages.add(p.name + " 超出桌边");
    for (const q of t.objects) {
      if (
        q === p ||
        p.x >= q.x + q.w ||
        q.x >= p.x + p.w ||
        p.y >= q.y + q.h ||
        q.y >= p.y + p.h
      )
        continue;
      if (q.role === "keep") messages.add(p.name + " 覆盖保留区 " + q.name);
      if (q.role === "slot") {
        const gap = [
          p.x - q.x,
          p.y - q.y,
          q.x + q.w - p.x - p.w,
          q.y + q.h - p.y - p.h,
        ];
        messages.add(
          p.name +
            " → " +
            q.name +
            (Math.min(...gap) < -1e-5
              ? " 溢出槽位"
              : " 最小余量 " + Math.min(...gap).toFixed(1) + " mm"),
        );
      }
    }
  }
  return [...messages];
}
