import { dealSummary, stacks } from "./engine.ts";
import type { Draft } from "./model.ts";
import { currentSetup } from "./setup.ts";
import type { Check } from "./knowledgePaths.ts";

type Field = { label:string; value:number; min:number; max:number; step:number };
export type Scenario = { check:Check; source:string; fields:Field[]; limit?:number };
const field=(label:string,value:number,min:number,max:number,step=1)=>({label,value,min,max,step});

// Isolate experiments from the document, even when the values originate in
// the current setup. A single player count and a single pile determine a deal.
export function scenario(check:Check,d?:Draft):Scenario {
  const profile=d && currentSetup(d);
  const players=profile?.players??2;
  if (check==="hand") {
    const opening=d && dealSummary(d);
    const stack=d && !opening ? stacks(d).entries().next().value : undefined;
    const total=opening?.total ?? (stack ? stack[1].reduce((n,e)=>n+e.total,0) : 18);
    const start=opening?.hand.start ?? 3;
    const source=opening ? "本稿 · "+opening.hand.pile+" · 手牌上限 "+opening.hand.limit :
      stack ? "本稿 · "+stack[0]+" · 试设每人 3 张" : "示例 · 18 张牌";
    return {check,source,limit:opening?.hand.limit,fields:[field("人数",players,1,99),field("每人起手",start,0,30),field("牌堆张数",total,0,Number.MAX_SAFE_INTEGER)]};
  }
  if (check==="bank") {
    const source=profile?.fixed ? "本稿 · "+profile.name+" · 固定总量" :
      profile ? "本稿按需添补，试设固定总量" : "示例 · 固定金币总量";
    return {check,source,fields:[field("人数",players,1,99),field("每人金币",profile?.coins??d?.coins??3,0,9999),field("金币总量",profile?.bank??20,0,Number.MAX_SAFE_INTEGER)]};
  }
  return {check,source:"校准页 · 目标 100 × 100 mm",fields:[
    field("实测宽 mm",100,0.1,1000,0.1), field("实测高 mm",100,0.1,1000,0.1),
  ]};
}
const round=(x:number)=>Number(x.toFixed(1));
export function checkResult(test:Scenario){
  if (!test.fields.every(({value,min,max,step})=>Number.isFinite(value) && value>=min && value<=max &&
    (step===1 ? Number.isSafeInteger(value) : round(value)===value))) return;
  const [a,b,total]=test.fields.map(f=>f.value);
  if(test.check==="scale") {
    const bias=(value:number)=>(value>100?"+":"")+round(value-100)+"%";
    const next = a!==b ? "横纵偏差不同。检查走纸与打印驱动后复测。" :
      a!==100 ? "请检查缩放设置，用实际大小重新试印。" : "宽高均与目标一致。";
    return "横向 "+bias(a)+"，纵向 "+bias(b)+"。"+next;
  }
  const unit=test.check==="hand"?" 张":" 枚";
  const need=a*b;
  const remain=total-need;
  return a+" 人每人 "+b+unit+"，共需 "+need+unit+"。"+
    (remain<0?"还差 "+(-remain)+unit:remain===0?"刚好用完":"剩余 "+remain+unit)+"。"+
    (test.limit!==undefined && b>test.limit ? "起手超过本稿手牌上限 "+test.limit+" 张。" : "");
}
