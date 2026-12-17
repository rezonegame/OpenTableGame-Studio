import { render, validBase, type Baseline } from "./variables.ts";
import { expand, type Layout } from "./layout.ts";
import type { Draft, Piece } from "./model.ts";
import { quantity } from "./setup.ts";
export const shapes = { square: "方形", hex: "六角" };
export type Shape = keyof typeof shapes;
export const colors = ["#ffffff", "#d9ead7", "#d1e6f4", "#ffe5b6", "#e6ddf7"];
export type Tile = {
  baseline?: Baseline;
  templateId?: string;
  layout?: Layout;
  id: string;
  title: string;
  text: string;
  shape: Shape;
  color: string;
  n: number;
  sourceId?: string;
  price?: number | null;
};
export type Atlas = { tiles: Tile[]; square: string[]; hex: string[] };
export function blank(): Atlas {
  return { tiles: [], square: Array(24).fill(""), hex: Array(24).fill("") };
}
export function tile(shape: Shape, p?: Piece): Tile {
  return {
    id: crypto.randomUUID(),
    shape,
    title: p?.title ?? "新地形",
    text: p?.text ?? "",
    color: colors[0],
    n: 1,
    sourceId: p?.sourceId,
    baseline: p?.baseline,
    price: p?.price,
  };
}
export function validAtlas(a: Atlas | undefined) {
  if (a === undefined) return true;
  if (!a || !Array.isArray(a.tiles)) return false;
  const ids = new Map<string, Shape>();
  for (const t of a.tiles) {
    if (
      !t ||
      !validBase(t.baseline) ||
      typeof t.id !== "string" ||
      !t.id ||
      ids.has(t.id) ||
      t.id in Object.prototype ||
      typeof t.shape !== "string" ||
      !Object.hasOwn(shapes, t.shape) ||
      typeof t.title !== "string" ||
      typeof t.text !== "string" ||
      !colors.includes(t.color) ||
      !Number.isInteger(t.n) ||
      t.n < 0 ||
      t.n > 99 ||
      (t.sourceId !== undefined && typeof t.sourceId !== "string") ||
      (t.price != null &&
        (!Number.isInteger(t.price) || t.price < 1 || t.price > 9999))
    )
      return false;
    ids.set(t.id, t.shape);
  }
  return (["square", "hex"] as const).every(
    (k) =>
      Array.isArray(a[k]) &&
      a[k].length === 24 &&
      a[k].every((id) => id === "" || ids.get(id) === k),
  );
}
export function face(d: Draft, t: Tile) {
  return {
    shape: t.shape,
    layout: expand(d, t),
    title: t.title,
    text: render(d, t.text, t.price),
    color: t.color,
  };
}
export type Face = ReturnType<typeof face>;
export function geometry(shape: Shape, i: number) {
  const hex = shape === "hex",
    col = i % 4,
    row = Math.floor(i / 4),
    h = hex ? 20 * Math.sqrt(3) : 40;
  return {
    x: col * (hex ? 30 : 40),
    y: (row + (hex && col % 2 ? 0.5 : 0)) * h,
    w: 40,
    h,
    width: hex ? 130 : 160,
    height: h * (hex ? 6.5 : 6),
  };
}
export function plan(d: Draft) {
  const a = d.atlas ?? blank();
  const byId = new Map(a.tiles.map((t) => [t.id, t]));
  function row(id: string, n: number, content: unknown) {
    const key = JSON.stringify(content),
      old = d.tileMade?.[id],
      total = d.setup ? quantity(d.setup, () => n) : n;
    return {
      id,
      key,
      total,
      pending: old?.key === key ? Math.max(0, total - old.n) : total,
    };
  }
  const loose = a.tiles.map((t) => ({
    t,
    ...row("tile/" + t.id, t.n, face(d, t)),
  }));
  const boards = (["square", "hex"] as const)
    .filter((s) => a[s].some(Boolean))
    .map((shape) => {
      const cells = a[shape].map((id) => byId.get(id));
      return {
        shape,
        cells,
        ...row(
          "map/" + shape,
          1,
          cells.map((t) => t && face(d, t)),
        ),
      };
    });
  return { loose, boards, rows: [...loose, ...boards] };
}
export function confirmPlan(d: Draft) {
  const old = d.tileMade;
  d.tileMade = Object.fromEntries(
    plan(d).rows.map(({ id, key, total }) => [
      id,
      { key, n: old?.[id]?.key === key ? Math.max(total, old[id].n) : total },
    ]),
  );
}
