import type { Table } from "./design";
export function diagram(t: Table) {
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
    g.fillStyle = "#163e38";
    g.font = "14px sans-serif";
    g.textAlign = "center";
    g.fillText(o.name, o.x + o.w / 2, o.y + o.h / 2 + 4, o.w * 0.96);
  }
  return c;
}
