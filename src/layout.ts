import { render } from "./variables.ts";
import type { Draft, Piece } from "./model.ts";
import type { Tile } from "./atlas.ts";
export type Target = Tile | Piece;
export const kinds = {
  text: "文字",
  box: "矩形",
  disc: "椭圆",
  poly: "多边形",
  image: "图片",
};
export type Layer = {
  points?: [number, number][];
  kind: keyof typeof kinds;
  x: number;
  y: number;
  w: number;
  h: number;
  text: string;
  color: string;
  size: number;
  hidden?: boolean;
};
export type Layout = { width: number; height: number; layers: Layer[] };
export type Template = { id?: string; name: string; layout: Layout };
export function layer(kind: Layer["kind"], text = ""): Layer {
  return {
    kind,
    ...(kind === "poly"
      ? {
          points: [
            [50, 0],
            [100, 40],
            [80, 100],
            [20, 100],
            [0, 40],
          ] as [number, number][],
        }
      : {}),
    x: 20,
    y: 35,
    w: 60,
    h: 30,
    text,
    color: kind === "text" ? "#193f37" : "#91cbb1",
    size: 6,
  };
}
export function initialLayout(): Layout {
  return {
    width: 63,
    height: 88,
    layers: [
      { ...layer("box"), x: 37, y: 13, w: 26, h: 2, color: "#31806a" },
      { ...layer("text", "{名称}"), x: 16, y: 19, w: 68, h: 19, size: 8 },
      { ...layer("text", "{内容}"), x: 10, y: 40, w: 80, h: 43, size: 5 },
    ],
  };
}
export function layoutValid(v: Layout | undefined, d: Draft) {
  const range = (v: number, min: number, max: number) =>
    Number.isFinite(v) && v >= min && v <= max + 1e-9;
  const int = (n: number, min: number, max: number) =>
    Number.isInteger(n) && n >= min && n <= max;
  return (
    v === undefined ||
    (!!v &&
      range(v.width, 25, 190) &&
      range(v.height, 25, 277) &&
      Array.isArray(v.layers) &&
      v.layers.length <= 64 &&
      v.layers.every(
        (l) =>
          l &&
          typeof l.kind === "string" &&
          Object.hasOwn(kinds, l.kind) &&
          (l.kind !== "poly" ||
            (Array.isArray(l.points) &&
              l.points.length >= 3 &&
              l.points.length <= 32 &&
              l.points.every(
                (q) =>
                  Array.isArray(q) &&
                  q.length === 2 &&
                  q.every((n) => range(n, 0, 100)),
              ))) &&
          typeof l.text === "string" &&
          typeof l.color === "string" &&
          /^#[0-9a-f]{6}$/i.test(l.color) &&
          int(l.size, 1, 30) &&
          range(l.w, 1, 100) &&
          range(l.h, 1, 100) &&
          range(l.x, 0, 100 - l.w) &&
          range(l.y, 0, 100 - l.h) &&
          (l.hidden === undefined || typeof l.hidden === "boolean") &&
          (l.kind !== "image" || (!!d.media && Object.hasOwn(d.media, l.text))),
      ))
  );
}
export function libraryValid(d: Draft) {
  return (
    (d.media === undefined ||
      (!!d.media &&
        typeof d.media === "object" &&
        !Array.isArray(d.media) &&
        Object.entries(d.media).every(
          ([id, s]) =>
            !!id &&
            !(id in Object.prototype) &&
            typeof s === "string" &&
            s.length <= 420000 &&
            /^data:image\/(png|webp|jpeg);base64,[a-zA-Z0-9+/]+=*$/.test(s),
        ))) &&
    (d.templates === undefined ||
      (Array.isArray(d.templates) &&
        d.templates.every(
          (t) =>
            t &&
            typeof t.name === "string" &&
            t.layout &&
            layoutValid(t.layout, d),
        ))) &&
    (!d.atlas || d.atlas.tiles.every((t) => layoutValid(t.layout, d)))
  );
}
export function expand(d: Draft, t: Target, layout = t.layout) {
  if (!layout) return;

  return {
    ...layout,
    layers: layout.layers
      .filter((l) => !l.hidden)
      .map((l) =>
        l.kind !== "text"
          ? l
          : {
              ...l,
              text: render(d, l.text, t.price).replace(
                /\{(名称|内容)\}/g,
                (_, key) =>
                  key === "名称" ? t.title : render(d, t.text, t.price),
              ),
            },
      ),
  };
}
export function align(value: number, size: number, snap: boolean) {
  const v = Math.round(value * 10000) / 10000;
  const points = [0, (100 - size) / 2, 100 - size];
  return Math.max(
    0,
    Math.min(
      100 - size,
      (snap ? points.find((p) => Math.abs(v - p) <= 2) : undefined) ?? v,
    ),
  );
}
export function grid(w: number, h: number) {
  const cols = Math.floor(190 / w),
    rows = Math.floor(277 / h);
  return {
    cols,
    rows,
    per: cols * rows,
    x: (210 - cols * w) / 2,
    y: (297 - rows * h) / 2,
  };
}
