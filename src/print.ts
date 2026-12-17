import { PDFDocument } from "pdf-lib";
import { manifest, resolved, type Draft } from "./model";
const mm = 72 / 25.4;
export async function sheet(d: Draft, only: boolean) {
  const pdf = await PDFDocument.create();
  const rows = manifest(d);
  const total = rows.reduce((s, r) => s + (only ? r.n : r.p.n), 0);
  if (!total) throw Error("没有要打印的卡牌");
  if (total > 900) throw Error("单次最多输出 900 张，请分批制作");
  let page: ReturnType<typeof pdf.addPage>,
    index = 0;
  for (const { p, n } of rows) {
    const copies = only ? n : p.n;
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
