import { instructions, scenario, stacks } from "./engine.ts";
import { resolved, type Draft } from "./model.ts";
import { cardCount, requirement, currentSetup } from "./setup.ts";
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
export type Table = { players?: number; w: number; h: number; objects: Zone[] };
export type Chapter = { name: string; body: string; players: number };
export type Term = { name: string; meaning: string };
export type Session = {
  id?: string;
  goalId?: string;
  goalTitle?: string;
  test?: import("./study.ts").Goal;
  decisionId?: string;
  edition?: string;
  measure?: number;
  batchIds?: string[];
  issueId?: string;
  issueTitle?: string;
  title: string;
  start: number;
  end?: number;
  events: { at: number; name: string }[];
  batch: string;
  batches?: string[];
  scores?: number[];
  config: string;
  price: number;
};
export type Trial = {
  pile?: string;
  active: number;
  sides: number;
  count: number;
  threshold: number;
  n: number;
  hits: number;
  cost: number;
  gain: number;
  chosen: string[];
  src: string;
  dst: string;
};
function validTrial(v?: Trial) {
  if (v === undefined) return true;
  const range = (n: number, min: number, max: number) =>
    Number.isInteger(n) && n >= min && n <= max;
  return (
    !!v &&
    range(v.active, 0, 3) &&
    range(v.sides, 2, 100) &&
    range(v.count, 1, 20) &&
    range(v.threshold, 1, 2000) &&
    range(v.n, 0, 200) &&
    range(v.hits, 0, 200) &&
    range(v.cost, 1, 9999) &&
    range(v.gain, 0, 9999) &&
    Array.isArray(v.chosen) &&
    v.chosen.every(str) &&
    (v.pile === undefined || str(v.pile)) &&
    str(v.src) &&
    str(v.dst)
  );
}
export type Study = {
  stages?: { name: string; visits: number; forced: number }[];
  trial?: Trial;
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
  analysisState?: Trial;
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
    validTrial(d.analysisState) &&
    list(d.terms, (c) => str(c.name) && str(c.meaning)) &&
    list(
      d.studies,
      (v) =>
        validTrial(v.trial) &&
        (v.stages === undefined ||
          (Array.isArray(v.stages) &&
            v.stages.length <= 32 &&
            v.stages.every(
              (p: any) =>
                p &&
                str(p.name) &&
                Number.isSafeInteger(p.visits) &&
                Number.isSafeInteger(p.forced) &&
                p.forced >= 0 &&
                p.visits >= p.forced,
            ))) &&
        str(v.name) &&
        str(v.inputs) &&
        str(v.result) &&
        num(v.at),
    ) &&
    list(
      d.sessions,
      (v) =>
        str(v.title) &&
        num(v.start) &&
        (v.end === undefined || num(v.end)) &&
        (v.issueId === undefined || str(v.issueId)) &&
        (v.issueTitle === undefined || str(v.issueTitle)) &&
        str(v.batch) &&
        list(v.batches, str) &&
        (v.scores === undefined ||
          (Array.isArray(v.scores) && v.scores.every(Number.isFinite))) &&
        str(v.config) &&
        num(v.price) &&
        Array.isArray(v.events) &&
        list(v.events, (e) => num(e.at) && str(e.name)),
    ) &&
    (t === undefined ||
      (!!t &&
        (t.players === undefined ||
          (Number.isInteger(t.players) && t.players > 0 && t.players <= 99)) &&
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
            (o.source === undefined || str(o.source)) &&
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
export function tableIssue(d: Draft) {
  const t = d.table,
    n = currentSetup(d)?.players;
  if (!t?.objects.length) return "缺少当前方案的桌面布局";
  const seats = t.objects.filter((o) => /^玩家 [0-9]+$/.test(o.name)).length;
  if (
    n &&
    ((t.players && t.players !== n) || (!t.players && seats && seats !== n))
  )
    return "桌面人数与当前方案不符，请重新铺设";
  return "";
}
export function ruleIssue(d: Draft) {
  const count = currentSetup(d)?.players;
  return [
    d.rules,
    ...(d.chapters ?? [])
      .filter((c) => !c.players || c.players === count)
      .map((c) => c.body),
  ].some((s) => s.includes("{{桌面}}"))
    ? tableIssue(d)
    : "";
}
export function objects(d: Draft) {
  const c = currentSetup(d);
  return [
    ...d.items.map((p) => ({
      id: p.id,
      title: p.title,
      type: p.kind === "card" ? "卡牌" : p.category || "想法",
      n: p.kind === "card" ? (c ? cardCount(p, c) : p.n) : undefined,
    })),
    ...(d.atlas?.tiles ?? []).map((p) => ({
      id: p.id,
      title: p.title,
      type: p.part ? "配件" : "板块",
      n: p.n * (p.perPlayer ? (c?.players ?? 1) : 1),
    })),
    ...(d.setup?.supplies ?? []).map((p) => ({
      id: p.id,
      title: p.name,
      type: "物资",
      n: c ? requirement(p, c) : undefined,
    })),
  ];
}
export function deck(d: Draft) {
  const c = currentSetup(d);
  return d.items
    .filter((p) => p.kind === "card")
    .map((p) => ({ p, total: c ? cardCount(p, c) : p.n }))
    .filter((r) => r.total > 0);
}
// "3 张木材商人" is ambiguous if the active deck also has "木材" or
// multiple cards named "木材商人". Index titles once per deck revision.
export function indexCardTitles(d: Draft) {
  type Row = ReturnType<typeof deck>[number];
  const lengths = new Set<number>();
  const titles = new Map<string, Row | null>();
  for (const row of deck(d)) {
    const title = row.p.title;
    if (!title) continue;
    lengths.add(title.length);
    titles.set(title, titles.has(title) ? null : row);
  }
  return (text: string) => {
    let found: Row | undefined;
    for (const length of lengths) {
      if (length > text.length) continue;
      const match = titles.get(text.slice(0, length));
      if (match === undefined) continue;
      if (!match || found) return;
      found = match;
    }
    return found;
  };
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
  if (!text.includes("[[") && !text.includes("{{桌面}}")) return text;
  let lookup: Map<string, ReturnType<typeof objects>[number]> | undefined;
  let deckText: string | undefined;
  const groups = text.includes("[[牌库:") ? stacks(d) : undefined;
  return text
    .replaceAll("[[流程]]", () =>
      d.sequence ? instructions(scenario(d, d.sequence)) : "[[流程]]",
    )
    .replace(/\[\[牌库:([^\]]+)\]\]/g, (m, name: string) => {
      const group = groups?.get(name);
      return group
        ? group
            .filter((v) => v.total)
            .map((v) => v.total + " 张" + v.p.title)
            .join("、") || "（空牌堆）"
        : m;
    })
    .replaceAll(
      "[[牌库]]",
      () => deckText ??= (
        deck(d)
          .map((v) => v.total + " 张" + v.p.title)
          .join("、") || "（空牌库）"
      ),
    )
    .replaceAll("{{桌面}}", () =>
      d.table && !tableIssue(d)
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
        : "[" + tableIssue(d) + "]",
    )
    .replace(/\[\[([^\]]+)\]\]/g, (m, id: string) => {
      lookup ??= new Map(objects(d).map((v) => [v.id, v]));
      return id.startsWith("数量:")
        ? (lookup.get(id.slice(3))?.n?.toString() ?? m)
        : (lookup.get(id)?.title ?? m);
    });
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
      if (
        q.role === "piece" &&
        !q.source?.startsWith("map/") &&
        !p.source?.startsWith("map/") &&
        p.id < q.id &&
        messages.size < 12
      )
        messages.add(p.name + " 与 " + q.name + " 重叠");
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
