import { render, validBase, type Baseline } from "./variables.ts";
import { layer, expand, type Layout } from "./layout.ts";
import type { Draft, Piece } from "./model.ts";
import { quantity } from "./setup.ts";
import {combineFaces,faceKey,included,profileView} from "./printVariants.ts";
export const shapes = { square: "方形", hex: "六角" };
export type Shape = keyof typeof shapes;
export const colors = ["#ffffff", "#d9ead7", "#d1e6f4", "#ffe5b6", "#e6ddf7"];
export const parts = {
  terrain: "自由地形",
  token: "异形配件",
  panel: "玩家面板",
  stand: "折叠立绘",
  dial: "转盘",
  stickers: "骰面贴纸",
  screen: "玩家屏风",
  box: "折叠卡盒",
};
export type Part = keyof typeof parts;
export type Grid = { cols: number; rows: number; size: number };
export type Placement = {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
};
export type Free = { width: number; height: number; objects: Placement[] };
// The comparison baseline holds scalar or serialized field values in the local
// namespace. It never needs access to the library or a second copy of an image.
export type PartLink = {
  id: string;
  item: string;
  version: number;
  base: Record<string,string>;
  mapping?: Record<string,string>;
};
function validPartLink(v: PartLink) {
  const id=(x:string)=>typeof x==="string"&&!!x&&!(x in Object.prototype);
  const record=(x:Record<string,string>)=>!!x && typeof x==="object" && !Array.isArray(x)
    && Object.entries(x).every(([k,v])=>id(k)&&typeof v==="string");
  return !!v && id(v.id) && id(v.item) && Number.isSafeInteger(v.version) && v.version>0 &&
    record(v.base) && (v.mapping===undefined || record(v.mapping));
}
export type Tile = {
  partLink?: PartLink;
  part?: Part;
  perPlayer?: boolean;
  cut?: boolean;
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
export type Atlas = {
  free?: Free;
  grids?: Partial<Record<Shape, Grid>>;
  tiles: Tile[];
  square: string[];
  hex: string[];
};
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
export function part(kind: Part): Tile {
  const t = tile("square");
  t.part = kind;
  t.title = parts[kind];
  t.perPlayer = kind === "panel";
  t.cut = kind !== "panel";
  t.n = kind === "terrain" ? 0 : 1;
  const box = (
    x: number,
    y: number,
    w: number,
    h: number,
    color = "#edf4ee",
  ) => ({ ...layer("box"), x, y, w, h, color });
  const text = (
    value: string,
    x: number,
    y: number,
    w: number,
    h: number,
    size = 6,
  ) => ({ ...layer("text", value), x, y, w, h, size });
  const line = (y: number) => box(0, y, 100, 1, "#849e96");
  t.cut = ["token", "terrain", "dial", "box"].includes(kind);
  if (kind === "stand") {
    t.layout = {
      width: 42,
      height: 120,
      layers: [
        box(0, 0, 100, 100),
        line(10),
        line(50),
        line(89),
        text("{名称}", 5, 19, 90, 21, 5),
        text("{内容}", 5, 60, 90, 20, 4),
      ],
    };
    return t;
  }
  if (kind === "screen") {
    t.layout = {
      width: 180,
      height: 90,
      layers: [
        box(0, 0, 100, 100),
        box(24, 0, 1, 100, "#86ad9a"),
        box(75, 0, 1, 100, "#86ad9a"),
        text("{名称}", 27, 7, 46, 18),
        text("{内容}", 27, 27, 46, 68, 4),
      ],
    };
    return t;
  }
  if (kind === "stickers") {
    t.layout = {
      width: 48,
      height: 32,
      layers: Array.from({ length: 6 }, (_, i) => {
        const x = (i % 3) * 33,
          y = Math.floor(i / 3) * 50;
        return [
          box(x, y, 33, 50, "#95aba6"),
          box(x + 1, y + 1, 31, 48, "#ffffff"),
          text(String(i + 1), x + 5, y + 6, 23, 37, 14),
        ];
      }).flat(),
    };
    return t;
  }
  if (kind === "dial") {
    const point = (i: number, n: number, r: number): [number, number] => [
      50 + r * Math.sin((i * 2 * Math.PI) / n),
      50 - r * Math.cos((i * 2 * Math.PI) / n),
    ];
    t.layout = {
      width: 90,
      height: 90,
      layers: [
        {
          ...layer("poly"),
          x: 0,
          y: 0,
          w: 100,
          h: 100,
          color: "#fffbee",
          points: Array.from({ length: 32 }, (_, i) => point(i, 32, 50)),
        },
        ...Array.from({ length: 8 }, (_, i) => {
          const [x, y] = point(i, 8, 36);
          return text(String(i + 1), x - 6, y - 6, 12, 12);
        }),
        { ...layer("disc"), x: 48, y: 48, w: 4, h: 4, color: "#1b564b" },
      ],
    };
    return t;
  }
  if (kind === "box") {
    // 66 × 91 × 18 mm sleeve, glue seam on the right, opposing end flaps.
    const w = 180,
      h = 127,
      pts: [number, number][] = [
        [0, 18],
        [0, 0],
        [66, 0],
        [66, 18],
        [180, 18],
        [180, 109],
        [150, 109],
        [150, 127],
        [84, 127],
        [84, 109],
        [0, 109],
      ];
    t.layout = {
      width: w,
      height: h,
      layers: [
        {
          ...layer("poly"),
          x: 0,
          y: 0,
          w: 100,
          h: 100,
          points: pts.map(
            ([x, y]) => [(x / w) * 100, (y / h) * 100] as [number, number],
          ),
          color: "#f3eee1",
        },
        ...[66, 84, 150, 168].map((x) =>
          box((x / w) * 100 - 0.5, 14, 1, 72, "#b9b5a9"),
        ),
        line(14),
        line(85),
        text("{名称}", 2, 19, 31, 40, 4),
        text("{内容}", 49, 20, 32, 60, 3),
      ],
    };
    return t;
  }
  const poly = layer("poly");
  Object.assign(poly, {
    x: 0,
    y: 0,
    w: 100,
    h: 100,
    color: kind === "token" ? "#ffcf80" : "#a1d6b2",
    points:
      kind === "token"
        ? [
            [50, 0],
            [96, 19],
            [88, 74],
            [50, 100],
            [12, 74],
            [4, 19],
          ]
        : [
            [0, 55],
            [18, 15],
            [45, 0],
            [59, 23],
            [90, 18],
            [100, 60],
            [68, 100],
            [40, 83],
            [14, 96],
          ],
  });
  const panel = kind === "panel";
  t.layout = {
    width: panel ? 150 : kind === "token" ? 35 : 65,
    height: panel ? 95 : kind === "token" ? 40 : 55,
    layers: panel
      ? [
          { ...layer("box"), x: 0, y: 0, w: 100, h: 100, color: "#e4f1e9" },
          { ...layer("text", "{名称}"), x: 5, y: 3, w: 90, h: 15, size: 8 },
          ...["行动", "资源", "得分"].flatMap((v, i) => [
            {
              ...layer("box"),
              x: 5 + i * 31,
              y: 22,
              w: 28,
              h: 50,
              color: "#ffffff",
            },
            {
              ...layer("text", v),
              x: 5 + i * 31,
              y: 24,
              w: 28,
              h: 12,
              size: 5,
            },
          ]),
          { ...layer("text", "{内容}"), x: 5, y: 75, w: 90, h: 22, size: 4 },
        ]
      : [
          poly,
          { ...layer("text", "{名称}"), x: 19, y: 32, w: 62, h: 21, size: 8 },
          { ...layer("text", "{内容}"), x: 20, y: 54, w: 60, h: 19, size: 5 },
        ],
  };
  return t;
}
export function gridFor(a: Atlas | undefined, k: Shape): Grid {
  return a?.grids?.[k] ?? { cols: 4, rows: 6, size: 40 };
}
const integer = (v: number, lo: number, hi: number) =>
  Number.isInteger(v) && v >= lo && v <= hi;
export function validGrid(g: Grid) {
  return (
    !!g &&
    integer(g.cols, 1, 24) &&
    integer(g.rows, 1, 24) &&
    integer(g.size, 15, 80)
  );
}
export function resized(a: Atlas, k: Shape, g: Grid) {
  if (!validGrid(g)) throw Error("网格尺寸无效");
  const old = gridFor(a, k);
  const cells = Array<string>(g.cols * g.rows).fill("");
  let lost = 0;
  a[k].forEach((id, i) => {
    const x = i % old.cols,
      y = Math.floor(i / old.cols);
    if (x < g.cols && y < g.rows) cells[x + y * g.cols] = id;
    else if (id) lost++;
  });
  return { cells, lost };
}
export function pages(width: number, height: number) {
  const nx = width <= 190 ? 1 : Math.ceil((width - 6) / 184),
    ny = height <= 277 ? 1 : Math.ceil((height - 6) / 271);
  const w = (width + 6 * (nx - 1)) / nx,
    h = (height + 6 * (ny - 1)) / ny;
  return Array.from({ length: nx * ny }, (_, i) => ({
    x: (i % nx) * (w - 6),
    y: Math.floor(i / nx) * (h - 6),
    w,
    h,
    col: i % nx,
    row: Math.floor(i / nx),
    nx,
    ny,
  }));
}
export function sizeOf(a: Atlas | undefined, t: Tile) {
  if (t.part && t.layout) return { w: t.layout.width, h: t.layout.height };
  const { w, h } = geometry(t.shape, 0, gridFor(a, t.shape));
  return { w, h };
}
export function validAtlas(a: Atlas | undefined) {
  if (a === undefined) return true;
  if (!a || !Array.isArray(a.tiles)) return false;
  const ids = new Map<string, Shape>();
  for (const t of a.tiles) {
    if (
      !t ||
      !validBase(t.baseline) ||
      (t.partLink !== undefined && !validPartLink(t.partLink)) ||
      (t.part !== undefined &&
        (typeof t.part !== "string" ||
          !Object.hasOwn(parts, t.part) ||
          !t.layout ||
          t.shape !== "square")) ||
      (t.perPlayer !== undefined && typeof t.perPlayer !== "boolean") ||
      (t.cut !== undefined && typeof t.cut !== "boolean") ||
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
  const f = a.free;
  if (
    f !== undefined &&
    (!f ||
      !integer(f.width, 50, 1200) ||
      !integer(f.height, 50, 1200) ||
      !Array.isArray(f.objects) ||
      f.objects.length > 600 ||
      !f.objects.every(
        (o) =>
          o &&
          ids.has(o.id) &&
          [o.x, o.y, o.w, o.h].every(Number.isFinite) &&
          o.w >= 1 &&
          o.h >= 1 &&
          o.x >= 0 &&
          o.y >= 0 &&
          o.x + o.w <= f.width + 1e-6 &&
          o.y + o.h <= f.height + 1e-6,
      ))
  )
    return false;
  if (
    a.grids !== undefined &&
    (!a.grids ||
      typeof a.grids !== "object" ||
      Array.isArray(a.grids) ||
      Object.entries(a.grids).some(
        ([k, g]) => !Object.hasOwn(shapes, k) || !validGrid(g),
      ))
  )
    return false;
  const excluded = new Set(a.tiles.filter((t) => t.part).map((t) => t.id));
  return (["square", "hex"] as const).every(
    (k) =>
      Array.isArray(a[k]) &&
      a[k].length === gridFor(a, k).cols * gridFor(a, k).rows &&
      a[k].every((id) => id === "" || (!excluded.has(id) && ids.get(id) === k)),
  );
}
export function face(d: Draft, t: Tile) {
  return {
    shape: t.shape,
    ...(t.part ? { part: t.part, cut: t.cut } : {}),
    layout: expand(d, t),
    title: t.title,
    text: render(d, t.text, t.price),
    color: t.color,
  };
}
export type Face = ReturnType<typeof face>;
export function geometry(
  shape: Shape,
  i: number,
  g: Grid = gridFor(undefined, shape),
) {
  const hex = shape === "hex",
    col = i % g.cols,
    row = Math.floor(i / g.cols),
    h = hex ? (g.size / 2) * Math.sqrt(3) : g.size;
  return {
    x: col * g.size * (hex ? 0.75 : 1),
    y: (row + (hex && col % 2 ? 0.5 : 0)) * h,
    w: g.size,
    h,
    width: g.size * (1 + (g.cols - 1) * (hex ? 0.75 : 1)),
    height: h * (g.rows + (hex && g.cols > 1 ? 0.5 : 0)),
  };
}
export function looseCount(d:Draft,t:Tile) {
  if(d.setup?.mode==="box")return looseRow(d,t).total;
  return d.setup ? quantity(d.setup,p=>t.n*(t.perPlayer?p.players:1)) : t.n;
}

function looseRow(d:Draft,t:Tile){
  const id="tile/"+t.id;
  const size=gridFor(d.atlas,t.shape).size;
  const data=combineFaces(d,d.tileMade?.[id],included(d).map(profile=>{
    const v=profileView(d,profile);
    const content=t.part||size===40?face(v,t):[size,face(v,t)];
    return {profile,key:faceKey(v,content,[t.layout]),total:looseCount(v,t)};
  }));
  return {t,id,...data};
}

export function placedCounts(ids:readonly string[]) {
  const counts=new Map<string,number>();
  for(const id of ids)if(id)counts.set(id,(counts.get(id)??0)+1);
  return counts;
}

export function plan(d: Draft) {
  const a = d.atlas ?? blank();
  const byId = new Map(a.tiles.map((t) => [t.id, t]));
  const loose=a.tiles.map(t=>looseRow(d,t));
  function board(
    shape: Shape | "free",
    width: number,
    height: number,
    objects: Placement[],
    content: (view:Draft)=>unknown,
  ) {
    const id="map/"+shape;
    const cells=objects.map(o=>byId.get(o.id)!);
    const layouts=cells.map(t=>t.layout);
    return {
      shape,
      width,
      height,
      objects,
      pages: pages(width, height),
      cells,id,
      ...combineFaces(d,d.tileMade?.[id],included(d).map(profile=>{
        const view=profileView(d,profile);
        return {profile,key:faceKey(view,content(view),layouts),total:1};
      })),
    };
  }
  function content(view:Draft,objects: Placement[]) {
    return [
      objects,
      [...new Set(objects.map((o) => o.id))].map((id) =>
        face(view, byId.get(id)!),
      ),
    ];
  }
  const boards = (["square", "hex"] as const)
    .filter((k) => a[k].some(Boolean))
    .map((k) => {
      const g = gridFor(a, k),
        { width, height } = geometry(k, 0, g);
      const objects = a[k].flatMap((id, i) => {
        if (!id) return [];
        const { x, y, w, h } = geometry(k, i, g);
        return [{ id, x, y, w, h }];
      });
      return board(
        k,
        width,
        height,
        objects,
        v=>g.cols === 4 && g.rows === 6 && g.size === 40
          ? a[k].map((id) => (id ? face(v, byId.get(id)!) : undefined))
          : [g, content(v,objects)],
      );
    });
  const f = a.free;
  if (f?.objects.length)
    boards.push(
      board("free", f.width, f.height, f.objects, v=>[
        f.width,
        f.height,
        content(v,f.objects),
      ]),
    );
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
