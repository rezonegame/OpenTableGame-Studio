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
    index = 0;
  for (const { p, n, total: count } of rows) {
    const copies = only ? n : count;
    if (!copies) continue;
    const c = document.createElement("canvas");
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
    const image = await pdf.embedPng(c.toDataURL());
    for (let i = 0; i < copies; i++) {
      if (index % 9 === 0) page = pdf.addPage([210 * mm, 297 * mm]);
      page!.drawImage(image, {
        x: (10.5 + (index % 3) * 63) * mm,
        y: (192.5 - Math.floor((index % 9) / 3) * 88) * mm,
        width: 63 * mm,
        height: 88 * mm,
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

export async function tiles(d: Draft, shape: string) {
  if (!d.items.length || d.items.length > 900)
    throw Error("每批可输出 1 至 900 个板块");
  const pdf = await PDFDocument.create(),
    hex = shape === "hex",
    h = hex ? 20 * Math.sqrt(3) : 40;
  const rows = Math.floor(277 / (h + 2)),
    per = rows * 4;
  let page: ReturnType<typeof pdf.addPage>;
  for (const [i, p] of d.items.entries()) {
    if (i % per === 0) page = pdf.addPage([210 * mm, 297 * mm]);
    const canvas = document.createElement("canvas");
    canvas.width = 480;
    canvas.height = Math.round(h * 12);
    const g = canvas.getContext("2d")!,
      mid = canvas.height / 2;
    g.fillStyle = "white";
    g.fillRect(0, 0, 480, canvas.height);
    g.lineWidth = 2;
    g.strokeStyle = "#36554b";
    if (hex) {
      g.beginPath();
      for (let k = 0; k < 6; k++)
        g.lineTo(
          240 + 239 * Math.cos((k * Math.PI) / 3),
          mid +
            ((mid - 1) * Math.sin((k * Math.PI) / 3)) / Math.sin(Math.PI / 3),
        );
      g.closePath();
      g.stroke();
    } else g.strokeRect(1, 1, 478, 478);
    g.fillStyle = "#193f37";
    g.textAlign = "center";
    g.textBaseline = "middle";
    const max = hex ? 264 : 416;
    g.font = "bold 39px sans-serif";
    if (g.measureText(p.title).width > max || p.title.includes("\n"))
      throw Error("请缩短板块名称「" + p.title + "」");
    g.fillText(p.title, 240, mid - 94);
    g.fillRect(212, mid - 54, 56, 4);
    g.font = "28px sans-serif";
    const lines: string[] = [];
    let line = "";
    for (const ch of resolved(d, p)) {
      if (ch === "\n" || g.measureText(line + ch).width > max) {
        lines.push(line);
        line = "";
      }
      if (ch !== "\n") line += ch;
    }
    lines.push(line);
    if (lines.length > 5)
      throw Error("「" + p.title + "」板块文字溢出，请缩短至五行内");
    lines.forEach((l, j) => g.fillText(l, 240, mid - 18 + j * 36));
    const img = await pdf.embedPng(canvas.toDataURL());
    page!.drawImage(img, {
      x: (22 + (i % 4) * 42) * mm,
      y: (285 - h - Math.floor((i % per) / 4) * (h + 2)) * mm,
      width: 40 * mm,
      height: h * mm,
    });
  }
  return pdf.save();
}
