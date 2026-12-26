import { compensate, selectPages, type Press, backFace, defaults, sheetGrid, slot } from "./press";
import { expand } from "./layout";
import { draw, ready } from "./draw";
import { tokenPlan, problem } from "./setup";
import { rgb, PDFDocument, type PDFImage, type PDFPage } from "pdf-lib";
import { resolved, type Draft } from "./model";
import {cardJobs,profileView} from "./printVariants";
const mm = 72 / 25.4;
// Reflect the outer artwork into the bleed without scaling the trimmed face.
function withBleed(c: HTMLCanvasElement, b: number) {
  if (!b) return c;
  const m = b * 12,
    w = c.width,
    h = c.height,
    out = document.createElement("canvas");
  out.width = w + 2 * m;
  out.height = h + 2 * m;
  const g = out.getContext("2d")!;
  for (const i of [-1, 0, 1])
    for (const j of [-1, 0, 1]) {
      g.setTransform(
        i ? -1 : 1,
        0,
        0,
        j ? -1 : 1,
        m + (i > 0 ? 2 * w : 0),
        m + (j > 0 ? 2 * h : 0),
      );
      g.drawImage(c, 0, 0);
    }
  return out;
}
function place(
  page: PDFPage,
  image: PDFImage,
  pos: { x: number; y: number },
  w: number,
  h: number,
  b: number,
  marks: boolean,
) {
  const { x, y } = pos;
  page.drawImage(image, {
    x: (x - b) * mm,
    y: (297 - y - h - b) * mm,
    width: (w + 2 * b) * mm,
    height: (h + 2 * b) * mm,
  });
  if (!marks) return;
  function line(x: number, y: number, dx: number, dy: number) {
    page.drawLine({
      start: { x: x * mm, y: (297 - y) * mm },
      end: { x: (x + dx) * mm, y: (297 - y - dy) * mm },
      thickness: 0.3,
    });
  }
  for (const i of [-1, 1])
    for (const j of [-1, 1]) {
      const u = x + (i === 1 ? w : 0),
        v = y + (j === 1 ? h : 0);
      line(u + i * (b + 0.4), v, i * 1.8, 0);
      line(u, v + j * (b + 0.4), 0, j * 1.8);
    }
}
export async function sheet(d: Draft, only: boolean, proof=false, counts?:ReadonlyMap<string,number>) {
  if (d.setup && problem(d.setup)) throw Error(problem(d.setup));
  const pdf = await PDFDocument.create();
  const rows=cardJobs(d,only,proof,counts);
  const total=rows.reduce((s,r)=>s+r.copies,0);
  if (!total) throw Error("没有要打印的卡牌");
  if (!proof && total > 1200) throw Error("单次最多输出 1200 张，请在制作清单展开「分批导出卡牌」");
  const settings = d.press ?? defaults(),
    duplex = settings.flip !== "single",
    border = !settings.marks && !settings.bleed;
  const backs = new Map<string, PDFImage>();
  let page: PDFPage,
    reverse: PDFPage,
    index = 0,
    last = "";
  const c = document.createElement("canvas");
  let rendered = 0;
  cards: for (const {p,copies,profile} of rows) {
    const view=profileView(d,profile);
    if(proof && last && last !== (p.layout?.width??63)+"x"+(p.layout?.height??88))break;
    if (rendered++ % 4 === 0) await new Promise((r) => setTimeout(r, 0));
    const layout = expand(view, p);
    const { width: w, height: h } = layout ?? { width: 63, height: 88 };
    if (layout) {
      await ready(layout, d.media);
      draw(c, layout, d.media, "#ffffff", false, false, Infinity, border);
    } else {
      c.width = 756;
      c.height = 1056;
      const g = c.getContext("2d")!;
      g.fillStyle = "white";
      g.fillRect(0, 0, 756, 1056);
      g.strokeStyle = "#87948a";
      g.lineWidth = 2;
      if (border) g.strokeRect(1, 1, 754, 1054);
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
      wrap(resolved(view, p), 355, 36, 985);
    }
    const spec = w + "x" + h;
    if (last !== spec) {
      index = 0;
      last = spec;
    }
    const box = sheetGrid(w, h, settings);
    const image = await pdf.embedPng(withBleed(c, settings.bleed).toDataURL());
    let back: PDFImage | undefined;
    if (duplex) {
      const l = backFace(view, p),
        key = JSON.stringify(l);
      back = backs.get(key);
      if (!back) {
        await ready(l, d.media);
        draw(c, l, d.media, "#ffffff", false, false, Infinity, border);
        back = await pdf.embedPng(withBleed(c, settings.bleed).toDataURL());
        backs.set(key, back);
      }
    }
    for (let i = 0; i < copies; i++) {
      if (index % box.per === 0) {
        page = pdf.addPage([210 * mm, 297 * mm]);
        if (duplex) reverse = pdf.addPage([210 * mm, 297 * mm]);
      }
      place(
        page!,
        image,
        slot(box, index),
        w,
        h,
        settings.bleed,
        settings.marks,
      );
      if (back)
        place(
          reverse!,
          back,
          compensate(slot(box, index, settings.flip),settings),
          w,
          h,
          settings.bleed,
          settings.marks,
        );
      index++;
      if(proof && index===box.per)break cards;
    }
  }
  return pdf.save({ objectsPerTick: 30 });
}

export async function tokens(d: Draft, only: boolean, counts?:ReadonlyMap<string,number>) {
  if (!d.setup || problem(d.setup))
    throw Error(d.setup ? problem(d.setup) : "请先设置开局方案");
  const rows = tokenPlan(d).map(r=>({...r,n:counts?counts.get(r.s.id)??0:only?r.pending:r.print}));
  const count = rows.reduce((s, r) => s + r.n, 0);
  if (!count || count > 10800) throw Error("单次可输出 1 至 10800 枚标记");
  const pdf = await PDFDocument.create();
  let page: ReturnType<typeof pdf.addPage>,
    index = 0;
  for (const { s,n } of rows) {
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

import {
  pushGraphicsState,
  popGraphicsState,
  rectangle,
  clip,
  endPath,
} from "pdf-lib";
import { sizeOf, face, plan, tile, type Tile } from "./atlas";
import { paint } from "./paint";
export async function tiles(d: Draft, shape: string) {
  const list = d.items.map((p) => tile(shape === "hex" ? "hex" : "square", p));
  return compose(d, list, []);
}
export async function atlasPdf(d: Draft, only: boolean, counts?:ReadonlyMap<string,number>) {
  if (d.setup && problem(d.setup)) throw Error(problem(d.setup));
  const { loose, boards, rows } = plan(d);
  const count = (r: { id:string; pending: number; total: number }) =>
    counts?counts.get(r.id)??0:only ? r.pending : r.total;
  if (boards.reduce((n, b) => n + b.pages.length * count(b), 0) > 900)
    throw Error("请分批输出，版图每批最多 900 页");
  if (rows.reduce((s, r) => s + count(r), 0) > 900)
    throw Error("每批最多输出 900 件");
  function copies<T extends object>(r:typeof rows[number],item:T){
    if(counts)return Array<T>(count(r)).fill(item);
    return r.variants.flatMap(v=>Array(only?v.pending:v.total).fill({...item,printProfile:v.profile}));
  }
  return compose(d,loose.flatMap(r=>copies(r,r.t)),boards.flatMap(r=>copies(r,r)));
}
export async function boardProof(d:Draft,id:string,range:string){
  const board=plan(d).boards.find(b=>b.id===id);
  if(!board)throw Error("版图已更改，请重新选择");
  const pages=selectPages(range,board.pages.length).map(i=>board.pages[i]);
  return compose(d,[],[{...board,pages}]);
}
export async function partProof(d:Draft,id:string){
  const t=d.atlas?.tiles.find(t=>t.id===id);
  if(!t)throw Error("请重新选择配件");
  return compose(d,[t],[]);
}
async function compose(
  d: Draft,
  list: (Tile & {printProfile?:number})[],
  boards: (ReturnType<typeof plan>["boards"][number] & {printProfile?:number})[],
) {
  if ((!list.length && !boards.length) || list.length > 900)
    throw Error("每批可输出 1 至 900 件");
  const pdf = await PDFDocument.create();
  const cache = new Map<string, Awaited<ReturnType<typeof pdf.embedPng>>>();
  async function image(t: Tile,profile=d.setup?.selected??0) {
    const key=profile+"/"+t.id;
    let img = cache.get(key);
    if (!img) {
      const canvas = document.createElement("canvas");
      await ready(t.layout, d.media);
      paint(canvas, face(profileView(d,profile), t), d.media);
      img = await pdf.embedPng(canvas.toDataURL());
      cache.set(key, img);
    }
    return img;
  }
  const page = () => pdf.addPage([210 * mm, 297 * mm]);
  let sheet: PDFPage | undefined,
    last = "",
    i = 0;
  for (const t of [...list].sort((a, b) => a.shape.localeCompare(b.shape))) {
    const { w, h } = sizeOf(d.atlas, t),
      key = t.shape + "-" + w + "-" + h;
    const cols = Math.floor(192 / (w + 2)),
      per = cols * Math.floor(279 / (h + 2));
    if (!per) throw Error("散件尺寸超出 A4");
    if (key !== last) {
      last = key;
      i = 0;
    }
    if (i % per === 0) sheet = page();
    sheet!.drawImage(await image(t,t.printProfile), {
      x: ((210 - cols * (w + 2) + 2) / 2 + (i % cols) * (w + 2)) * mm,
      y: (287 - h - Math.floor((i % per) / cols) * (h + 2)) * mm,
      width: w * mm,
      height: h * mm,
    });
    i++;
  }
  if (boards.reduce((n, b) => n + b.pages.length, 0) > 900)
    throw Error("版图拼接超过 900 页，请分批输出");
  for (const b of boards) {
    for (const s of b.pages) {
      const p = page(),
        left = (210 - s.w) / 2,
        bottom = (297 - s.h) / 2;
      if (s.nx*s.ny > 1) {
        // Edge ticks at the center of each shared 6 mm strip, outside artwork.
        const tick=(x:number,y:number,dx:number,dy:number)=>p.drawLine({
          start:{x:(left+x)*mm,y:(bottom+y)*mm},
          end:{x:(left+x+dx)*mm,y:(bottom+y+dy)*mm},thickness:0.6});
        for(const x of [...(s.col?[3]:[]),...(s.col+1<s.nx?[s.w-3]:[])]){
          tick(x,0,0,-3);tick(x,s.h,0,3);
        }
        for(const y of [...(s.row?[s.h-3]:[]),...(s.row+1<s.ny?[3]:[])]){
          tick(0,y,-3,0);tick(s.w,y,3,0);
        }
        p.drawText("R"+(s.row+1)+" C"+(s.col+1)+"    "+(s.row*s.nx+s.col+1)+"/"+(s.nx*s.ny)+"    TOP", {x:16*mm,y:290*mm,size:8});
        p.drawText(
          s.row +
            1 +
            " / " +
            s.ny +
            "    " +
            (s.col + 1) +
            " / " +
            s.nx +
            "    6 mm",
          { x: left * mm, y: 5 * mm, size: 8 },
        );
        for (const x of [0, s.w])
          for (const y of [0, s.h]) {
            const X = (left + x) * mm,
              Y = (bottom + y) * mm;
            p.drawLine({
              start: { x: X, y: Y },
              end: { x: X + (x ? 1 : -1) * 3 * mm, y: Y },
              thickness: 0.4,
            });
            p.drawLine({
              start: { x: X, y: Y },
              end: { x: X, y: Y + (y ? 1 : -1) * 3 * mm },
              thickness: 0.4,
            });
          }
      }
      p.pushOperators(
        pushGraphicsState(),
        rectangle(left * mm, bottom * mm, s.w * mm, s.h * mm),
        clip(),
        endPath(),
      );
      for (const [i, o] of b.objects.entries()) {
        if (
          o.x + o.w <= s.x ||
          o.y + o.h <= s.y ||
          o.x >= s.x + s.w ||
          o.y >= s.y + s.h
        )
          continue;
        p.drawImage(await image(b.cells[i],b.printProfile), {
          x: (left + o.x - s.x) * mm,
          y: (bottom + s.h - o.y + s.y - o.h) * mm,
          width: o.w * mm,
          height: o.h * mm,
        });
      }
      p.pushOperators(popGraphicsState());
    }
  }
  return pdf.save();
}

// Calibration targets use the same flip and correction as actual card backs.
export async function calibration(settings:Press){
  const pdf=await PDFDocument.create();
  for(const back of settings.flip==="single"?[false]:[false,true]){
    const p=pdf.addPage([210*mm,297*mm]);
    const line=(x:number,y:number,u:number,v:number,thickness=0.45)=>p.drawLine({
      start:{x:x*mm,y:(297-y)*mm},end:{x:u*mm,y:(297-v)*mm},thickness});
    const label=(text:string,x:number,y:number,size=10)=>p.drawText(text,{x:x*mm,y:(297-y)*mm,size});
    label("OpenTableGame Studio    /    A4   100%    /    "+(back?"BACK":"FRONT")+"    /    "+settings.flip,20,20,13);
    const strip=document.createElement("canvas");
    strip.width=1800;strip.height=220;
    const ctx=strip.getContext("2d")!;
    ctx.fillStyle="#17463d";
    ctx.font="bold 43px sans-serif";
    const mode=settings.flip==="long"?"长边翻转":settings.flip==="short"?"短边翻转":"单面";
    ctx.fillText((back?"背面":"正面")+"  /  "+mode+"  ·  "+(back?"透光时从正面观察":"实际大小 100%"),12,52);
    ctx.font="34px sans-serif";
    ctx.fillText(back?"把纸翻回正面，先确认小方块落在左上角空框内。":"先量中间方框的宽高，均应为 100 mm。尺寸错误请关闭页面缩放。",12,123);
    ctx.fillText(back?"若落在对角，请检查翻边方向。四角偏差不同请检查进纸。":
      settings.flip==="single"?"沿上边与左边核对刻度，每小格 1 mm。":"透光读背面圆心相对十字的偏差，每格 1 mm。向右、向下为正。",12,184);
    p.drawImage(await pdf.embedPng(strip.toDataURL()),{x:24*mm,y:208*mm,width:162*mm,height:19.8*mm});
    if(settings.flip!=="single"){
      const orient=back?compensate({x:settings.flip==="long"?151:59,y:settings.flip==="short"?255:42},settings):{x:59,y:42};
      const r=back?1.5:5;
      p.drawRectangle({x:(orient.x-r)*mm,y:(297-orient.y-r)*mm,width:2*r*mm,height:2*r*mm,
        ...(back?{color:rgb(0,0,0)}:{borderColor:rgb(0,0,0),borderWidth:.5})});
    }
    if(!back){
      label("100 mm",94,93);
      label("100 mm",36,150);
      for(let i=0;i<=100;i++){
        const r=i%10===0?3:i%5===0?2:1;
        line(55+i,98.5,55+i,98.5-r);
        line(55,98.5+i,55-r,98.5+i);
      }
      p.drawRectangle({x:55*mm,y:98.5*mm,width:100*mm,height:100*mm,borderColor:rgb(0,0,0),borderWidth:0.5});
      label("X  + right      Y  + down",81,218);
      label("Measure from FRONT.  +  front cross     O  back ring",55,227);
    }
    for(const x of [32,178])for(const y of [42,255]){
      if(back){
        const center=compensate({x:settings.flip==="long"?210-x:x,y:settings.flip==="short"?297-y:y},settings);
        p.drawCircle({x:center.x*mm,y:(297-center.y)*mm,size:2*mm,borderColor:rgb(0,0,0),borderWidth:1});
      }else{
        line(x-6,y,x+6,y);line(x,y-6,x,y+6);
        for(let i=-5;i<=5;i++){
          line(x+i,y-.55,x+i,y+.55);line(x-.55,y+i,x+.55,y+i);
        }
      }
    }
    const o=settings.offset;
    label(o && o.flip===settings.flip?"Correction active (measured mm): X "+o.x+"   Y "+o.y:"No correction",20,278);
  }
  return pdf.save();
}
