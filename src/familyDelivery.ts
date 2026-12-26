import { design } from "./family.ts";
import type { Draft } from "./model.ts";
import { plan, sizeOf } from "./atlas.ts";
import { describe, problem, tokenPlan } from "./setup.ts";
import { cardFaces,profileView } from "./printVariants.ts";
import { defaults, dimensions, flips } from "./press.ts";
import { literal } from "./studyReport.ts";

export const kindLabels = {
  card: "卡牌", part: "板块与版图", token: "纸质标记", supply: "自备物资",
};
type Kind = keyof typeof kindLabels;
type Printable = Exclude<Kind,"supply">;
export interface DeliveryRow {
  key:string; id:string; kind:Kind;
  title:string; spec:string; status:string;
  before:number; after:number; make:number; reuse:number; remove:number;
}
interface Lot {
  kind:Printable; count:number; label:string;
  entries:{key:string;count:number}[];
  render:()=>Promise<Uint8Array>;
}
export interface Delivery {
  title:string; prior?:string;
  config:string; priorConfig?:string;
  press:string; rows:DeliveryRow[]; lots:Lot[];
  totals:{print:number;buy:number;reuse:number;remove:number};
}

type Variant = {
  kind:Kind; id:string; title:string; spec:string; signature:string; qty:number;
  profile:number; uses:string[]; pages:number;
};
const size=(w:number,h:number)=>Number(w.toFixed(2))+" × "+Number(h.toFixed(2))+" mm";
const config=(d:Draft)=>d.setup?describe(d.setup):"默认开局 · 1 套";

// The regular production list and independent deliveries share their face
// signatures, opening formulas, board sizes and selected table counts.
function collect(d:Draft) {
  const groups=new Map<string,Map<string,Variant>>();
  const s=d.setup;
  if(s && problem(s))throw Error(problem(s));
  function add(kind:Kind,id:string,title:string,spec:string,
    faces:readonly {key:string;profile:number;profiles:number[];total:number}[],pages=1){
    if(!faces.length)return;
    const entries=new Map<string,Variant>();
    for(const f of faces){
      const uses=s?f.profiles.map(i=>s.profiles[i].name||"方案 "+(i+1)):[];
      entries.set(f.key,{kind,id,title,spec,signature:f.key,qty:f.total,profile:f.profile,uses,pages});
    }
    groups.set(kind+"/"+id,entries);
  }
  for(const p of d.items){
    if(p.kind!=="card")continue;
    const {width,height}=dimensions(p);
    add("card",p.id,p.title,(p.pile||"主牌堆")+" · "+size(width,height),cardFaces(d,p,true).variants);
  }
  for(const r of plan(d).rows){
    if("t" in r){
      const {w,h}=sizeOf(d.atlas,r.t);
      add("part",r.id,r.t.title,size(w,h),r.variants);
    }else{
      const name={hex:"六角版图",square:"方形版图",free:"自由版图"}[r.shape];
      add("part",r.id,name,size(r.width,r.height)+" · "+r.pages.length+" 页拼接",r.variants,r.pages.length);
    }
  }
  for(const {s,key,need} of tokenPlan(d)){
    if(need)add(s.print?"token":"supply",s.id,s.name,s.print?"直径 18 mm":"实物",
      [{key,total:need,profile:d.setup?.selected??0,profiles:[]}]);
  }
  return groups;
}

async function pdf(target:Draft,kind:Printable,profile:number,counts:Map<string,number>){
  const engine=await import("./print");
  // Tokens have the same face at every table. Keep their whole setup so a
  // currently selected zero-table profile cannot block an unrelated export.
  if(kind==="token")return engine.tokens(target,false,counts);
  const v=profileView(target,profile);
  if(kind==="card")return engine.sheet(v,false,false,counts);
  return engine.atlasPdf(v,false,counts);
}

function batches(target:Draft,jobs:{row:DeliveryRow;item:Variant}[]) {
  const lots:Lot[]=[];
  for(const kind of ["card","part","token"] as const){
    const limit={card:1200,part:900,token:10800}[kind];
    const group:Lot[]=[];
    const profiles=new Map<number,typeof jobs>();
    for(const job of jobs){
      if(job.item.kind!==kind)continue;
      const i=job.item.profile;
      if(!profiles.has(i))profiles.set(i,[]);
      profiles.get(i)!.push(job);
    }
    for(const [profile,list] of profiles){
      let lot:Lot|undefined,counts=new Map<string,number>(),used=0;
      for(const {row,item} of list){
        if(item.pages>limit)throw Error(item.title+" 的拼接页数超出单批上限。");
        let left=row.make;
        while(left){
          // Keep a single design together if it fits on its own. Split only
          // when that design itself exceeds the PDF engine's limits.
          const required=Math.min(left*item.pages,limit);
          if(!lot || used+required>limit || counts.size>=96){
            // Hard ceiling for accidental giant multi-table requests.
            if(lots.length+group.length>=4096)throw Error("本次交付超过 4096 批，请减少同时制作的桌数。");
            const batch=new Map<string,number>();
            counts=batch;
            used=0;
            lot={kind,label:"",count:0,entries:[],render:()=>pdf(target,kind,profile,batch)};
            group.push(lot);
          }
          const count=Math.min(left,Math.floor((limit-used)/item.pages));
          counts.set(item.id,count);
          lot.entries.push({key:row.key,count});
          lot.count+=count;
          left-=count;
          used+=count*item.pages;
        }
      }
    }
    group.forEach((lot,i)=>{
      lot.label=kindLabels[kind]+(group.length>1?" "+(i+1)+"/"+group.length:"")+" · "+
        lot.count+({card:" 张",part:" 件",token:" 枚"})[kind];
      lots.push(lot);
    });
  }
  return lots;
}

export function delivery(target:Draft,prior?:Draft):Delivery{
  // Freeze the delivery input, not the editor. Library links, private stock,
  // trial notes and previous print confirmations never become deliverables.
  const d=design(target), old=prior&&design(prior);
  const before=old?collect(old):new Map<string,Map<string,Variant>>();
  const after=collect(d), rows:DeliveryRow[]=[];
  const jobs:{row:DeliveryRow;item:Variant}[]=[];
  const totals={print:0,buy:0,reuse:0,remove:0};
  for(const id of new Set([...after.keys(),...before.keys()])){
    const a=before.get(id),b=after.get(id);
    const unmatched=[...(a?.values()??[])].filter(r=>!b?.has(r.signature));
    const split=(a?.size??0)>1||(b?.size??0)>1;
    let cursor=0;
    function append(next?:Variant,last?:Variant){
      const line=(next??last)!;
      const n=last?.qty??0,m=next?.qty??0;
      const same=next?.signature===last?.signature;
      const reuse=same?Math.min(n,m):0;
      const buy=line.kind==="supply";
      const status=!m?"移除":!old?(buy?"自备":"制作"):!n?"新增":
        !same?(buy?"替换物资":"替换重印"):m>n?"增补":m<n?"减量":"沿用";
      let title=last&&next&&last.title!==next.title?last.title+" → "+next.title:line.title;
      if(split && line.uses.length)title+=" · "+line.uses.join("、");
      const row:DeliveryRow={
        key:"r"+(rows.length+1),kind:line.kind,id:line.id,title,spec:line.spec,status,
        before:n,after:m,make:m-reuse,reuse,remove:n-reuse,
      };
      rows.push(row);
      totals.reuse+=row.reuse;
      totals.remove+=row.remove;
      totals[buy?"buy":"print"]+=row.make;
      if(row.make&&!buy)jobs.push({row,item:line});
    }
    // Match all exact variants first. A changed face must never consume an
    // unchanged copy that is still useful for another player count.
    for(const v of b?.values()??[])append(v,a?.get(v.signature)??unmatched[cursor++]);
    for(;cursor<unmatched.length;cursor++)append(undefined,unmatched[cursor]);
  }
  const p=d.press??defaults();
  return {
    title:d.title,config:config(d),
    ...(old?{prior:old.title,priorConfig:config(old)}:{}),
    press:flips[p.flip]+" · 出血 "+p.bleed+" mm · "+(p.marks?"有裁切标记":"无裁切标记"),
    rows,totals,lots:batches(d,jobs),
  };
}

export async function deliveryPdf(d:Delivery,index:number):Promise<Uint8Array>{
  if(!Number.isInteger(index)||!d.lots[index])throw Error("请选择有效的 PDF 批次。");
  return d.lots[index].render();
}

export function deliveryJSON(d:Delivery){
  return JSON.stringify({format:"otgs.delivery/1",...d},null,2);
}
export function deliveryMarkdown(d:Delivery) {
  const clean=(s:string)=>literal(s.replace(/\s+/gu," ").trim());
  const t=d.totals;
  const lines=[
    "# "+clean(d.title)+" · 制作交付",
    d.prior===undefined?"整套制作":"差量制作 · 假定已备齐 "+clean(d.prior)+"（"+clean(d.priorConfig!)+"）",
    "目标开局 · "+clean(d.config),
    "打印 "+t.print+" 件 · 自备 "+t.buy+" 件 · 沿用 "+t.reuse+" 件 · 取出 "+t.remove+" 件",
    "清单按设计用量统计，未扣减个人库存。替换时先取出旧件。导出不会确认制作完成。",
    "A4 原尺寸打印 · 卡牌 "+d.press,
    "| 类别 | 配件 | 规格 | 已有 | 需要 | 沿用 | 制作或自备 | 取出 | 操作 | PDF |\n"+
    "| --- | --- | --- | ---: | ---: | ---: | ---: | ---: | --- | --- |",
  ];
  const parts=new Map<string,string[]>();
  for(const lot of d.lots)for(const entry of lot.entries){
    if(!parts.has(entry.key))parts.set(entry.key,[]);
    parts.get(entry.key)!.push(lot.label+"（本项 "+entry.count+"）");
  }
  const table=d.rows.map(r=>"| "+[kindLabels[r.kind],clean(r.title),clean(r.spec),r.before,r.after,
    r.reuse,r.make,r.remove,r.status,parts.get(r.key)?.join("、")??"—"].join(" | ")+" |");
  return lines.join("\n\n")+"\n"+table.join("\n")+"\n";
}
