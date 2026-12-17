import { expand, grid } from "./layout";
import { draw, ready } from "./draw";
import { tokenPlan, problem } from "./setup";
import { PDFDocument } from "pdf-lib";
import { manifest, resolved, type Draft } from "./model";
const mm = 72 / 25.4;
export async function sheet(d: Draft, only: boolean) {
  if (d.setup && problem(d.setup)) throw Error(problem(d.setup));
  const pdf = await PDFDocument.create();
  const rows = manifest(d);
  const total = rows.reduce((s, r) => s + (only ? r.n : r.total), 0);
  if (!total) throw Error("没有要打印的卡牌");
  if (total > 900) throw Error("单次最多输出 900 张，请分批制作");
  let page: ReturnType<typeof pdf.addPage>,
    index = 0,
    last = "";
  for (const { p, n, total: count } of rows) {
    const copies = only ? n : count;
    if (!copies) continue;
    const c = document.createElement("canvas");
    const layout = expand(d, p);
    const { width: w, height: h } = layout ?? { width: 63, height: 88 };
    if (layout) {
      await ready(layout, d.media);
      draw(c, layout, d.media);
    } else {
      c.width = 756;
      c.height = 1056;
      const g = c.getContext("2d")!;
      g.fillStyle = "white";
      g.fillRect(0, 0, 756, 1056);
      g.strokeStyle = "#87948a";
      g.lineWidth = 2;
      g.strokeRect(1, 1, 754, 1054);
      g.fillStyle = "#183e36";
      g.fillRect(48, 70, 64, 9);
      function wrap(s: string, y: number, size: number, limit: number) {
        g.font = (size > 40 ? "bold " : "") + size + "px sans-serif";
        let line = "";
        const flush = () => {
          if (y > limit)
            throw Error("「" + p.title + "」文字溢出，请缩短内容后重试");
          g.fillText(line, 48, y);
          line = "";
          y += size * 1.5;
        };
        for (const char of s) {
          if (char === "\n") {
            flush();
            continue;
          }
          if (g.measureText(line + char).width > 660) flush();
          line += char;
        }
        flush();
      }
      wrap(p.title, 172, 52, 260);
      wrap(resolved(d, p), 355, 36, 985);
    }
    const spec = w + "x" + h;
    if (last !== spec) {
      index = 0;
      last = spec;
    }
    const box = grid(w, h);
    const image = await pdf.embedPng(c.toDataURL());
    for (let i = 0; i < copies; i++) {
      if (index % box.per === 0) page = pdf.addPage([210 * mm, 297 * mm]);
      page!.drawImage(image, {
        x: (box.x + (index % box.cols) * w) * mm,
        y:
          (297 - box.y - (1 + Math.floor((index % box.per) / box.cols)) * h) *
          mm,
        width: w * mm,
        height: h * mm,
      });
      index++;
    }
  }
  return pdf.save();
}

export async function tokens(d: Draft, only: boolean) {
  if (!d.setup || problem(d.setup))
    throw Error(d.setup ? problem(d.setup) : "请先设置开局方案");
  const rows = tokenPlan(d);
  const count = rows.reduce((s, r) => s + (only ? r.pending : r.print), 0);
  if (!count || count > 10800) throw Error("单次可输出 1 至 10800 枚标记");
  const pdf = await PDFDocument.create();
  let page: ReturnType<typeof pdf.addPage>,
    index = 0;
  for (const { s, pending, print } of rows) {
    const n = only ? pending : print;
    if (!n) continue;
    const c = document.createElement("canvas");
    c.width = c.height = 216;
    const g = c.getContext("2d")!;
    g.fillStyle = "#fff";
    g.fillRect(0, 0, 216, 216);
    g.strokeStyle = "#183e36";
    g.lineWidth = 2;
    g.beginPath();
    g.arc(108, 108, 107, 0, 2 * Math.PI);
    g.stroke();
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillStyle = "#183e36";
    for (let size = 52; size >= 29; size--) {
      g.font = "bold " + size + "px sans-serif";
      if (g.measureText(s.name).width <= 174) break;
    }
    if (!s.name.trim() || g.measureText(s.name).width > 174)
      throw Error("标记名称为空或过长，请缩短后重试。");
    g.fillText(s.name, 108, 108);
    const image = await pdf.embedPng(c.toDataURL());
    for (let i = 0; i < n; i++) {
      if (index % 108 === 0) page = pdf.addPage([210 * mm, 297 * mm]);
      page!.drawImage(image, {
        x: (16 + (index % 9) * 20) * mm,
        y: (249.5 - Math.floor((index % 108) / 9) * 20) * mm,
        width: 18 * mm,
        height: 18 * mm,
      });
      index++;
    }
  }
  return pdf.save();
}

import { geometry, face, plan, tile, type Tile } from "./atlas";
import { paint } from "./paint";
export async function tiles(d: Draft, shape: string) {
  const list = d.items.map((p) => tile(shape === "hex" ? "hex" : "square", p));
  return compose(d, list, []);
}
export async function atlasPdf(d: Draft, only: boolean) {
  if (d.setup && problem(d.setup)) throw Error(problem(d.setup));
  const { loose, boards, rows } = plan(d);
  const count = (r: { pending: number; total: number }) =>
    only ? r.pending : r.total;
  if (rows.reduce((s, r) => s + count(r), 0) > 900)
    throw Error("每批最多输出 900 件");
  return compose(
    d,
    loose.flatMap((r) => Array<Tile>(count(r)).fill(r.t)),
    boards.flatMap((r) => Array<typeof r>(count(r)).fill(r)),
  );
}
async function compose(
  d: Draft,
  list: Tile[],
  boards: ReturnType<typeof plan>["boards"],
) {
  if ((!list.length && !boards.length) || list.length > 900)
    throw Error("每批可输出 1 至 900 件");
  const pdf = await PDFDocument.create();
  const cache = new Map<string, Awaited<ReturnType<typeof pdf.embedPng>>>();
  async function image(t: Tile) {
    let img = cache.get(t.id);
    if (!img) {
      const canvas = document.createElement("canvas");
      await ready(t.layout, d.media);
      paint(canvas, face(d, t), d.media);
      img = await pdf.embedPng(canvas.toDataURL());
      cache.set(t.id, img);
    }
    return img;
  }
  const page = () => pdf.addPage([210 * mm, 297 * mm]);
  for (const shape of ["square", "hex"] as const) {
    const { h, w } = geometry(shape, 0),
      per = Math.floor(277 / (h + 2)) * 4;
    let sheet: ReturnType<typeof page>;
    for (const [i, t] of list.filter((t) => t.shape === shape).entries()) {
      if (i % per === 0) sheet = page();
      sheet!.drawImage(await image(t), {
        x: (22 + (i % 4) * 42) * mm,
        y: (285 - h - Math.floor((i % per) / 4) * (h + 2)) * mm,
        width: w * mm,
        height: h * mm,
      });
    }
  }
  for (const b of boards) {
    const sheet = page();
    for (const [i, t] of b.cells.entries()) {
      if (!t) continue;
      const { x, y, w, h, width, height } = geometry(b.shape, i);
      sheet.drawImage(await image(t), {
        x: ((210 - width) / 2 + x) * mm,
        y: ((297 + height) / 2 - y - h) * mm,
        width: w * mm,
        height: h * mm,
      });
    }
  }
  return pdf.save();
}
