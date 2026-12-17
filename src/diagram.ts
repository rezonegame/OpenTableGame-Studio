import type { Table } from "./design";
import { resolved, type Draft } from "./model";
import { face, plan } from "./atlas";
import { paint } from "./paint";
import { ready, draw } from "./draw";
import { expand } from "./layout";
export async function artwork(t: Table, d: Draft, limit = 320) {
  const images = new Map<string, HTMLCanvasElement>(),
    tiles = new Map(d.atlas?.tiles.map((v) => [v.id, v])),
    cards = new Map(
      d.items.filter((p) => p.kind === "card").map((p) => [p.id, p]),
    );
  const boards = plan(d).boards;
  const tmp = document.createElement("canvas");
  async function render(c: HTMLCanvasElement, id: string) {
    const v = tiles.get(id);
    if (!v) return false;
    await ready(v.layout, d.media);
    paint(c, face(d, v), d.media, limit);
    return true;
  }
  let pixels = 0;
  for (const id of new Set(t.objects.map((v) => v.source))) {
    if (!id) continue;
    const c = document.createElement("canvas"),
      board = boards.find((b) => b.id === id),
      p = cards.get(id);
    if (board) {
      const k = Math.min(limit * 3, 1800) / Math.max(board.width, board.height);
      c.width = Math.max(1, Math.round(board.width * k));
      c.height = Math.max(1, Math.round(board.height * k));
      const g = c.getContext("2d")!;
      for (const v of board.objects)
        if (await render(tmp, v.id))
          g.drawImage(tmp, v.x * k, v.y * k, v.w * k, v.h * k);
    } else if (p) {
      const l = expand(d, p);
      if (l) {
        await ready(l, d.media);
        draw(c, l, d.media, "white", false, false, limit);
      } else {
        c.width = 252;
        c.height = 352;
        const g = c.getContext("2d")!;
        g.fillStyle = "white";
        g.fillRect(0, 0, 252, 352);
        g.fillStyle = "#154b44";
        g.font = "bold 24px sans-serif";
        g.fillText(p.title, 16, 50, 220);
        g.font = "17px sans-serif";
        const text = resolved(d, p);
        for (let i = 0; i < 10; i++)
          g.fillText(text.slice(i * 12, i * 12 + 12), 16, 94 + i * 24, 220);
      }
    } else if (!(await render(c, id))) continue;
    pixels += c.width * c.height;
    if (pixels > 12000000) break;
    images.set(id, c);
  }
  return images;
}
export async function diagram(t: Table, d: Draft) {
  const art = await artwork(t, d, 480);
  const c = document.createElement("canvas"),
    scale = Math.min(2, 2400 / Math.max(t.w, t.h));
  c.width = t.w * scale;
  c.height = t.h * scale;
  const g = c.getContext("2d")!;
  g.scale(scale, scale);
  g.fillStyle = "#eaf2ed";
  g.fillRect(0, 0, t.w, t.h);
  for (const o of t.objects) {
    g.beginPath();
    if (o.round)
      g.ellipse(
        o.x + o.w / 2,
        o.y + o.h / 2,
        o.w / 2,
        o.h / 2,
        0,
        0,
        Math.PI * 2,
      );
    else g.rect(o.x, o.y, o.w, o.h);
    g.fillStyle =
      o.role === "keep" ? "#ffdec1" : o.role === "slot" ? "#c0ddd5" : "#fff";
    g.fill();
    g.strokeStyle = "#376259";
    g.stroke();
    const img = o.source && art.get(o.source);
    if (img) {
      g.drawImage(img, o.x, o.y, o.w, o.h);
      continue;
    }
    g.fillStyle = "#163e38";
    g.font = "14px sans-serif";
    g.textAlign = "center";
    g.fillText(o.name, o.x + o.w / 2, o.y + o.h / 2 + 4, o.w * 0.96);
  }
  return c;
}
