import { shallowReactive, ref } from "vue";
import type { Layout } from "./layout";
type Media = Record<string, string>;
const tick = ref(0);
const images = shallowReactive(new Map<string, HTMLImageElement>());
export function clearImages() {
  images.clear();
}
function load(url: string) {
  void tick.value;
  if (!url) throw Error("图片缺失");
  let img = images.get(url);
  if (!img) {
    img = new Image();
    img.src = url;
    images.set(url, img);
    img
      .decode()
      .then(() => {
        if (images.get(url) === img) tick.value++;
      })
      .catch(() => {
        tick.value++;
      });
  }
  return img;
}
export function resolution(l: Layout, media: Media = {}) {
  let ppi = Infinity;
  for (const layer of l.layers)
    if (layer.kind === "image" && !layer.hidden) {
      const img = load(media[layer.text]);
      ppi = Math.min(
        ppi,
        (img.naturalWidth * 2540) / (l.width * layer.w),
        (img.naturalHeight * 2540) / (l.height * layer.h),
      );
    }
  return Math.floor(ppi);
}
export async function ready(l?: Layout, media: Media = {}) {
  for (const item of l?.layers ?? [])
    if (item.kind === "image" && !item.hidden) {
      const img = load(media[item.text]);
      await img.decode();
    }
}
export function draw(
  c: HTMLCanvasElement,
  l: Layout,
  media: Media = {},
  color = "#ffffff",
  hex = false,
  tile = false,
  maxSide = Infinity,
  border = true,
  cut = false,
) {
  const W = tile ? 480 : l.width * 12,
    H = tile ? (hex ? 416 : 480) : l.height * 12;
  const scale = Math.min(1, maxSide / Math.max(W, H));
  c.width = Math.round(W * scale);
  c.height = Math.round(H * scale);
  const g = c.getContext("2d")!;
  g.scale(c.width / W, c.height / H);
  g.beginPath();
  const contour = cut
    ? l.layers.find((p) => p.kind === "poly" && !p.hidden)
    : undefined;
  if (cut && !contour) throw Error("异形裁切需要一个可见的多边形图层");
  if (contour) {
    for (const [a, b] of contour.points!)
      g.lineTo(
        ((contour.x + (contour.w * a) / 100) * (W - 2)) / 100 + 1,
        ((contour.y + (contour.h * b) / 100) * (H - 2)) / 100 + 1,
      );
    g.closePath();
  } else if (hex) {
    for (const [x, y] of [
      [0.25, 0],
      [0.75, 0],
      [1, 0.5],
      [0.75, 1],
      [0.25, 1],
      [0, 0.5],
    ])
      g.lineTo(1 + x * (W - 2), 1 + y * (H - 2));
    g.closePath();
  } else if (border) g.rect(1, 1, W - 2, H - 2);
  else g.rect(0, 0, W, H);
  g.fillStyle = color;
  g.fill();
  g.save();
  g.clip();
  for (const item of l.layers) {
    if (item.hidden) continue;
    const x = (item.x * W) / 100,
      y = (item.y * H) / 100,
      w = (item.w * W) / 100,
      h = (item.h * H) / 100;
    g.fillStyle = item.color;
    if (item.kind === "box") g.fillRect(x, y, w, h);
    else if (item.kind === "disc") {
      const path = new Path2D();
      path.ellipse(x + w / 2, y + h / 2, w / 2, h / 2, 0, 0, Math.PI * 2);
      g.fill(path);
    } else if (item.kind === "poly") {
      const path = new Path2D();
      for (const [a, b] of item.points!)
        path.lineTo(x + (a * w) / 100, y + (b * h) / 100);
      path.closePath();
      g.fill(path);
    } else if (item.kind === "image") {
      const img = load(media[item.text]);
      if (!img.complete) throw Error("图片加载中");
      if (!img.naturalWidth) throw Error("图片无法读取");
      const scale = Math.min(w / img.naturalWidth, h / img.naturalHeight);
      const dw = img.naturalWidth * scale,
        dh = img.naturalHeight * scale;
      g.drawImage(img, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
    } else {
      const size = Math.round((item.size * Math.min(W, H)) / 100),
        step = size * 1.25;
      g.font = "600 " + size + "px sans-serif";
      g.textBaseline = "middle";
      g.textAlign = "center";
      const lines: string[] = [];
      let cur = "";
      for (const ch of item.text) {
        if (g.measureText(ch).width > w) throw Error("文本框过窄");
        if (ch === "\n" || g.measureText(cur + ch).width > w) {
          lines.push(cur);
          cur = "";
        }
        if (ch !== "\n") cur += ch;
      }
      lines.push(cur);
      if (step * lines.length > h + 0.01)
        throw Error("文字溢出，请扩大文本框或缩小字号");
      lines.forEach((s, i) =>
        g.fillText(
          s,
          x + w / 2,
          y + h / 2 + step * (i - (lines.length - 1) / 2),
        ),
      );
    }
  }
  g.restore();
  g.strokeStyle = "#36554b";
  g.lineWidth = 2;
  if (border) g.stroke();
}
