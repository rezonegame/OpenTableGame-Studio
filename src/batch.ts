import { piece, type Draft } from "./model.ts";
import { blank, tile } from "./atlas.ts";
import type { Target, Template } from "./layout.ts";

export const names = { card: "卡牌", square: "方形板块", hex: "六角板块" };
export type Kind = keyof typeof names;
export const kind = (t: Target): Kind => ("shape" in t ? t.shape : "card");
export function targets(d: Draft): Target[] {
  return [
    ...d.items.filter((p) => p.kind === "card"),
    ...(d.atlas?.tiles ?? []).filter((t) => !t.part),
  ];
}
export function createTarget(d: Draft, k: Kind, index: number) {
  if (k === "card") {
    const p = piece(
      "新卡牌",
      "card",
      40 + 250 * (index % 4),
      80 + 180 * Math.floor(index / 4),
    );
    d.items.push(p);
    return p;
  }
  const t = tile(k);
  d.atlas ??= blank();
  d.atlas.tiles.push(t);
  return t;
}
export function clone<T>(x: T): T {
  return JSON.parse(JSON.stringify(x));
}
export function bind(t: Target, tpl: Template) {
  tpl.id ??= crypto.randomUUID();
  t.templateId = tpl.id;
  const layout = clone(tpl.layout);
  if (t.layout) {
    layout.width = t.layout.width;
    layout.height = t.layout.height;
  }
  t.layout = layout;
}
export function overridden(t: Target, tpl: Template) {
  return JSON.stringify(t.layout?.layers) !== JSON.stringify(tpl.layout.layers);
}
export function followers(d: Draft, tpl: Template) {
  const linked = tpl.id
    ? targets(d).filter((t) => t.templateId === tpl.id)
    : [];
  return {
    auto: linked.filter((t) => !overridden(t, tpl)),
    custom: linked.filter((t) => overridden(t, tpl)),
  };
}
export function publish(d: Draft, tpl: Template, source: Target) {
  if (!source.layout) throw Error("请先编辑排版");
  const { auto } = followers(d, tpl);
  tpl.layout = clone(source.layout);
  for (const t of auto) bind(t, tpl);
  bind(source, tpl);
}
export const columns = ["类型", "名称", "内容", "数量", "价格", "ID", "牌堆"];
const risky = /^\s*[=+@-]/;
function quote(s: string) {
  if (risky.test(s) || s.startsWith("'")) s = "'" + s;
  return '"' + s.replaceAll('"', '""') + '"';
}
export function csv(rows: Target[]) {
  return (
    "\uFEFF" +
    [
      columns,
      ...rows.map((t) => [
        names[kind(t)],
        t.title,
        t.text,
        String(t.n),
        String(t.price ?? ""),
        t.id,
        "shape" in t ? "" : (t.pile ?? ""),
      ]),
    ]
      .map((r) => r.map(quote).join(","))
      .join("\r\n")
  );
}
function parse(src: string) {
  const rows: string[][] = [];
  let row: string[] = [],
    s = "",
    quoted = false,
    end = false;
  function field() {
    row.push(s);
    s = "";
    end = false;
  }
  function finish() {
    field();
    if (row.some((v) => v.trim())) rows.push(row);
    row = [];
  }
  src = src.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (quoted) {
      if (ch !== '"') s += ch;
      else if (src[i + 1] === '"') {
        s += '"';
        i++;
      } else {
        quoted = false;
        end = true;
      }
    } else if (ch === ",") field();
    else if (ch === "\n") finish();
    else if (end || (ch === '"' && s)) throw Error("CSV 引号格式错误");
    else if (ch === '"') quoted = true;
    else s += ch;
  }
  if (quoted) throw Error("CSV 引号未闭合");
  finish();
  return rows;
}
export function preview(d: Draft, src: string) {
  const [header, ...rows] = parse(src);
  const h = header?.map((v) => v.trim());
  if (
    !h?.includes("名称") ||
    new Set(h).size !== h.length ||
    h.some((v) => !columns.includes(v))
  )
    throw Error("表头必须含名称，可用列为 " + columns.join("、"));
  if (!rows.length || rows.length > 1000) throw Error("每次导入 1 至 1000 行");
  const byId = new Map(targets(d).map((t) => [t.id, t]));
  const seen = new Set();
  return rows.map((r, i) => {
    const get = (k: string) => {
      const raw = r[h.indexOf(k)];
      return raw?.startsWith("'") &&
        (raw[1] === "'" || risky.test(raw.slice(1)))
        ? raw.slice(1)
        : raw;
    };
    const id = get("ID")?.trim(),
      old = id ? byId.get(id) : undefined;
    const pile =
      get("牌堆")?.trim() ?? (old && !("shape" in old) ? (old.pile ?? "") : "");
    const title = get("名称")!,
      text = get("内容") ?? old?.text ?? "";
    const k = (Object.keys(names) as Kind[]).find(
      (k) =>
        names[k] === (get("类型")?.trim() ?? names[old ? kind(old) : "card"]),
    );
    const n = get("数量") ?? String(old?.n ?? 1),
      price = get("价格") ?? String(old?.price ?? "");
    const fail = (msg: string) => {
      throw Error("第 " + (i + 2) + " 行 · " + msg);
    };
    if (r.length !== h.length) fail("列数与表头不符");
    if (id && seen.has(id)) fail("ID 重复");
    if (id) seen.add(id);
    if (!k || (old && kind(old) !== k))
      fail("类型须为卡牌、方形板块或六角板块，已有配件不能更换类型");
    if (pile && (k !== "card" || /[\]\n]/.test(pile)))
      fail("牌堆仅适用于卡牌，不能含右方括号或换行");
    if (!title.trim()) fail("名称不能为空");
    if (!/^\d+$/.test(n) || +n > 99 || (k === "card" && +n < 1))
      fail("数量须为 1 至 99，板块可为 0");
    if (price !== "" && (!/^\d+$/.test(price) || +price < 1 || +price > 9999))
      fail("价格留空或填 1 至 9999");
    return {
      old,
      changed:
        !old ||
        (old && !("shape" in old) && (old.pile ?? "") !== pile) ||
        old.title !== title ||
        old.text !== text ||
        old.n !== +n ||
        (old.price ?? null) !== (price === "" ? null : +price),
      k: k!,
      values: {
        ...(k === "card" && (pile || get("牌堆") !== undefined)
          ? { pile }
          : {}),
        title,
        text,
        n: +n,
        price: price === "" ? null : +price,
      },
    };
  });
}
export function commit(d: Draft, rows: ReturnType<typeof preview>) {
  let index =
    4 * Math.ceil(d.items.reduce((m, p) => Math.max(m, p.y + 180), 0) / 180);
  for (const r of rows) {
    if (r.changed && r.old && "countLink" in r.old && r.old.countLink && r.old.n !== r.values.n)
      r.old.countLink.override = true;
  }
  return rows.map((r) =>
    !r.changed && r.old
      ? r.old
      : Object.assign(r.old ?? createTarget(d, r.k, index++), r.values),
  );
}
