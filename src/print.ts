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
