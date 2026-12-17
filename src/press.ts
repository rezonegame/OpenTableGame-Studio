import type { Draft, Piece } from "./model.ts";
import { expand, layer, type Layout } from "./layout.ts";
export const flips = {
  single: "单面",
  long: "双面 · 长边翻转",
  short: "双面 · 短边翻转",
};
export type Press = { flip: keyof typeof flips; bleed: number; marks: boolean };
export function defaults(): Press {
  return { flip: "single", bleed: 0, marks: false };
}
export function validPress(p?: Press) {
  return (
    p === undefined ||
    (!!p &&
      typeof p.flip === "string" &&
      Object.hasOwn(flips, p.flip) &&
      Number.isInteger(p.bleed) &&
      p.bleed >= 0 &&
      p.bleed <= 5 &&
      typeof p.marks === "boolean")
  );
}
export function baseBack(): Layout {
  return {
    width: 63,
    height: 88,
    layers: [
      { ...layer("box"), x: 0, y: 0, w: 100, h: 100, color: "#143f3b" },
      { ...layer("box"), x: 6, y: 4, w: 88, h: 92, color: "#d9b675" },
      { ...layer("box"), x: 7, y: 5, w: 86, h: 90, color: "#143f3b" },
      {
        ...layer("poly"),
        points: [
          [50, 0],
          [100, 50],
          [50, 100],
          [0, 50],
        ],
        x: 28,
        y: 31,
        w: 44,
        h: 38,
        color: "#d9b675",
      },
      { ...layer("disc"), x: 39, y: 42, w: 22, h: 16, color: "#143f3b" },
    ],
  };
}
export function dimensions(p: Piece) {
  return { width: p.layout?.width ?? 63, height: p.layout?.height ?? 88 };
}
export function backLayout(d: Draft, p: Piece) {
  return { ...(p.back ?? d.back ?? baseBack()), ...dimensions(p) };
}
export function backFace(d: Draft, p: Piece) {
  return expand(d, p, backLayout(d, p))!;
}
export function sheetGrid(w: number, h: number, settings: Press = defaults()) {
  const b = settings.bleed,
    gap = settings.marks ? 5 : 0;
  const dx = w + 2 * b + gap,
    dy = h + 2 * b + gap;
  const cols = Math.floor((190 + gap) / dx),
    rows = Math.floor((277 + gap) / dy);
  if (!cols || !rows)
    throw Error("含出血的尺寸超过 A4 可用区域，请减小出血或成品尺寸");
  return {
    w,
    h,
    cols,
    rows,
    per: cols * rows,
    dx,
    dy,
    x: (210 - cols * dx + gap) / 2 + b,
    y: (297 - rows * dy + gap) / 2 + b,
  };
}
export function slot(
  g: ReturnType<typeof sheetGrid>,
  i: number,
  side: Press["flip"] = "single",
) {
  const x = g.x + (i % g.cols) * g.dx,
    y = g.y + Math.floor((i % g.per) / g.cols) * g.dy;
  return {
    x: side === "long" ? 210 - g.w - x : x,
    y: side === "short" ? 297 - g.h - y : y,
  };
}
export function pageCount(
  rows: { p: Piece; n: number; total: number }[],
  settings = defaults(),
  only = false,
) {
  let sheets = 0,
    last = "",
    index = 0;
  for (const r of rows) {
    const n = only ? r.n : r.total;
    if (!n) continue;
    const { width: w, height: h } = dimensions(r.p);
    const g = sheetGrid(w, h, settings),
      key = w + "x" + h;
    if (last !== key) {
      last = key;
      index = 0;
    }
    sheets += Math.ceil((index + n) / g.per) - Math.ceil(index / g.per);
    index += n;
  }
  return sheets;
}
