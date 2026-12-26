import { zipSync,strToU8,type Zippable } from "fflate";
import { deliveryJSON,deliveryMarkdown,deliveryPdf,type Delivery } from "./familyDelivery.ts";

// Print shops receive final sheets and quantities. Do not include a game JSON,
// the editable family, history, asset library or local stock in this archive.
export async function deliveryZip(plan:Delivery,progress:(index:number)=>void=()=>{}){
  const order=deliveryJSON(plan);
  const pending=new Map(plan.rows.filter(row=>row.make&&row.kind!=="supply")
    .map(row=>[row.key,{kind:row.kind,count:row.make}]));
  const stale="打印批次与交付清单不一致，请重新预演。";
  for(const lot of plan.lots){
    let left=lot.count;
    if(!["card","part","token"].includes(lot.kind)||!lot.entries.length)throw Error(stale);
    for(const item of lot.entries){
      const line=pending.get(item.key);
      if(!line||line.kind!==lot.kind||!Number.isSafeInteger(item.count)||
          item.count<=0||item.count>line.count)throw Error(stale);
      line.count-=item.count;
      left-=item.count;
      if(!line.count)pending.delete(item.key);
    }
    if(left!==0)throw Error(stale);
  }
  if(pending.size||plan.lots.reduce((n,l)=>n+l.count,0)!==plan.totals.print)throw Error(stale);
  const sheets=plan.lots.map((lot,i)=>({
    file:"print/"+String(i+1).padStart(3,"0")+"-"+lot.kind+".pdf",
    label:lot.label,
  }));
  const manifest=JSON.parse(order);
  manifest.lots.forEach((lot:{file:string},i:number)=>{lot.file=sheets[i].file});
  const table=deliveryMarkdown(plan)+"\n## 文件索引\n\n"+(sheets.length?
    sheets.map(s=>"- "+s.label+" · "+s.file).join("\n"):"本批次无需打印。")+"\n";
  const files:Zippable={
    "delivery.md":strToU8(table),
    "delivery.json":strToU8(JSON.stringify(manifest,null,2)),
  };
  let bytes=(files["delivery.md"] as Uint8Array).length+(files["delivery.json"] as Uint8Array).length;
  const tooLarge="交付内容超过 48 MB。请导出清单，按批次分别保存 PDF。";
  if(bytes>48*1024*1024)throw Error(tooLarge);
  for(const [i,s] of sheets.entries()){
    progress(i);
    await new Promise<void>(resolve=>setTimeout(resolve,0));
    const data=await deliveryPdf(plan,i);
    if(new TextDecoder().decode(data.subarray(0,5))!=="%PDF-")
      throw Error("无法生成 "+s.label+"，请检查配件。");
    bytes+=data.length;
    if(bytes>48*1024*1024)throw Error(tooLarge);
    files[s.file]=[data,{level:0}];
  }
  progress(sheets.length);
  if(deliveryJSON(plan)!==order)throw Error(stale);
  const zipped=zipSync(files,{level:1});
  if(zipped.length>48*1024*1024)throw Error(tooLarge);
  return zipped;
}
