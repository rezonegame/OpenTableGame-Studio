import { draw } from "./draw";
import { geometry, type Face } from "./atlas.ts";
export function paint(
  canvas: HTMLCanvasElement,
  p: Face,
  media?: Record<string, string>,
  maxSide = Infinity,
) {
  if (p.part && p.layout)
    return draw(
      canvas,
      p.layout,
      media,
      p.color,
      false,
      false,
      maxSide,
      true,
      p.cut,
    );
  if (p.layout)
    return draw(canvas, p.layout, media, p.color, p.shape === "hex", true);
  const hex = p.shape === "hex",
    { h } = geometry(p.shape, 0);

  canvas.width = 480;
  canvas.height = Math.round(h * 12);
  const g = canvas.getContext("2d")!,
    mid = canvas.height / 2;
  g.fillStyle = p.color;
  g.lineWidth = 2;
  g.strokeStyle = "#36554b";
  if (hex) {
    g.beginPath();
    for (let k = 0; k < 6; k++)
      g.lineTo(
        240 + 239 * Math.cos((k * Math.PI) / 3),
        mid + ((mid - 1) * Math.sin((k * Math.PI) / 3)) / Math.sin(Math.PI / 3),
      );
    g.closePath();
    g.fill();
    g.stroke();
  } else {
    g.fillRect(0, 0, 480, 480);
    g.strokeRect(1, 1, 478, 478);
  }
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
  for (const ch of p.text) {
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
}
