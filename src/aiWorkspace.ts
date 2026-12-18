import { endpoint, type Turn } from "./assistant.ts";
import { resolved, manifest, type Draft, type Piece } from "./model.ts";
import { scenario,instructions } from "./engine.ts";
import { currentSetup, tokenPlan } from "./setup.ts";
import { plan } from "./atlas.ts";

export const platforms = [
  {
    "name": "ChatGPT · OpenAI",
    "url": "https://api.openai.com/v1/chat/completions",
    "model": "gpt-5.4-mini",
    "tip": "使用 OpenAI API 密钥。ChatGPT 网页登录和会员不等于 API 凭据。"
  },
  {
    "name": "Claude",
    "url": "https://api.anthropic.com/v1/chat/completions",
    "model": "claude-sonnet-5-5",
    "tip": "使用 Claude API 密钥，通过 Chat Completions 兼容接口对话。"
  },
  {
    "name": "Gemini",
    "url": "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions",
    "model": "gemini-4-hydrogen",
    "tip": "使用 Gemini API 密钥。模型权限以你的项目为准。"
  },
  {
    "name": "GLM 中国",
    "url": "https://open.bigmodel.cn/api/paas/v4/chat/completions",
    "model": "glm-5.3-flash",
    "tip": "使用智谱中国通用 API，专属套餐如需不同地址请选自定义。"
  },
  {
    "name": "DeepSeek",
    "url": "https://api.deepseek.com/chat/completions",
    "model": "deepseek-flash",
    "tip": "使用 DeepSeek 开放平台密钥。先测试 Flash，按需再试其他可用模型。"
  },
  {
    "name": "MiniMax",
    "url": "https://api.minimax.cn/v1/chat/completions",
    "model": "MiniMax-M4",
    "tip": "这里使用中国站通用 API。其他站点请核对密钥来源和服务域名。"
  },
  {
    "name": "硅基流动",
    "url": "https://api.siliconflow.cn/v1/chat/completions",
    "model": "deepseek-ai/DeepSeek-V3.2",
    "tip": "使用硅基流动中国站密钥。模型名称需要保留组织名和斜杠。"
  },
  {
    "name": "自定义",
    "url": "http://127.0.0.1:11434/v1/chat/completions",
    "model": "",
    "tip": "预填本机兼容服务。填写已安装的模型名；也可以使用其他可信的 HTTPS 服务。"
  }
];
export const tasks = [
 ["整理灵感","提取核心冲突，给出三条可以分别放在便签上的想法。","把这个想法改造成十分钟能验证的玩法。"],
 ["检查牌文","不改数值，指出歧义并给出一版简短的卡面文字。","比较这张牌的费用和收益，还缺什么信息？"],
 ["审阅规则","找出新玩家最可能误解的一处规则，列出原句和改写。","用一个实际回合举例说明结算顺序。"],
 ["解读试算","根据给定的统计区分现象和原因，提出两个可复测的假设。","设计只改动一个变量的对照试验。"],
 ["核对制作","根据制作清单列出需自备的物件，不确定的数量请标出来。","给出试印前检查清单。"],
 ["分析试玩","解释记录中最常卡住的阶段，区分缺资源、缺牌和自愿跳过。","把这次记录变成下一局的三个观察问题。"],
 ["检查开局","按当前人数检查起始资源与发牌是否可能造成不公平。","建议一个调整人数的测试方案。"],
 ["评估版图","根据已提供的尺寸和摆件，指出需要实物验证的空间问题。","给出缩减版图面积的两个思路。"],
 ["统一用词","找出卡牌中指代同一事物的不同说法，按牌名列出修改建议。","检查同系列牌的费用梯度。"],
 ["扩展创意","围绕现有想法提出三种不同的玩家互动方式。","设计一次五分钟的头脑风暴练习。"],
 ["检查摆放","检查桌面摆件的可达性，标出还需要实测的信息。","如何减少玩家跨桌拿取配件？"],
 ["检查机制","检查行动条件与资源循环，给出可能卡住的位置及验证步骤。","按阶段说明每位玩家可做什么。"]
] as const;

export type Mode="静默辅助"|"情境辅助"|"主动辅助";
export interface Service {url:string;model:string}
export type Config={index:number;mode:Mode;profiles:Service[]};
export function readConfig():Config{
 let data:Partial<Config> | null=null;
 try{data=JSON.parse(localStorage.getItem("otgs.ai.config")||"null")}catch{}
 const requested=data?.index??0;
 const index=Number.isInteger(requested)&&platforms[requested]?requested:0;
 const mode=data?.mode==="静默辅助"||data?.mode==="主动辅助"?data.mode:"情境辅助";
 return {index,mode,profiles:platforms.map((p,i)=>{
  const v=data?.profiles?.[i];
  let url=p.url;
  if(i===7&&typeof v?.url==="string"){try{url=endpoint(v.url)}catch{}}
  return {url,model:typeof v?.model==="string"?v.model:p.model}
 })};
}
// Secrets, questions and responses never enter the document or backups.
export const temporary={key:"",host:"",requests:0,once:false};
export function forget(){temporary.key="";temporary.host=""}
export type Exchange=Turn&{source:string};
export type Thread={question:string;draft:string;turns:Exchange[];source:string};
const threads=new Map<string,Thread>();
export function thread(id:string){
 if(!threads.has(id))threads.set(id,{question:"",draft:"",turns:[],source:""});
 return threads.get(id)!;
}
export function clearThreads(){threads.clear()}

export function materials(d:Draft,p?:Piece){
 const choices:{title:string;text:()=>string}[]=[];
 function add(title:string,text:()=>string){choices.push({title,text})}
 if(d.tool===5||d.tool===3){
   for(const v of d.plays.slice(0,5))add("记录 · "+new Date(v.date).toLocaleString()+" "+(v.configuration??""),()=>v.text);
   if(d.playDraft)add("未提交的试玩笔记",()=>d.playDraft!);
 }
 if((d.tool===0||d.tool===1)&&p)add("选中 · "+p.title,()=>p.title+"\n"+resolved(d,p));
 if(d.tool===0||d.tool===9)add("画板便签",()=>d.items.filter(v=>v.kind==="note").map(v=>v.title+" · "+resolved(d,v)).join("\n"));
 if(d.tool===4)add("制作清单与缺口",()=>[
  ...manifest(d).map(r=>r.p.title+" 共 "+r.total+" 张，待制作 "+r.n),
  ...tokenPlan(d).map(r=>r.s.name+" 需要 "+r.need+"，缺 "+r.gap+"，计划打印 "+r.print),
  ...plan(d).loose.map(r=>r.t.title+" × "+r.total)
 ].join("\n"));
 if(d.tool===6&&currentSetup(d))add("当前开局方案",()=>JSON.stringify(currentSetup(d)));
 if(d.tool===7)add("版图尺寸与散件",()=>{const a=plan(d);return [...a.boards.map(b=>b.width+" × "+b.height+" mm，"+b.objects.length+" 个摆件"),...a.loose.map(r=>r.t.title+" × "+r.total)].join("\n")});
 if(d.tool===10&&d.table)add("桌面摆件位置",()=>JSON.stringify(d.table?.objects.map(({name,x,y})=>({name,x,y}))));
 if(d.sequence&&d.tool!==2)add("当前方案与机制流程",()=>instructions(scenario(d,d.sequence!)));
 if(d.rules.trim())add("规则正文与适用章节",()=>resolved(d));
 if(d.sequence&&d.tool===2)add("当前方案与机制流程",()=>instructions(scenario(d,d.sequence!)));
 if(d.items.some(v=>v.kind==="card"))add("所有卡牌文字",()=>d.items.filter(v=>v.kind==="card").map(v=>v.title+" · "+resolved(d,v)).join("\n"));
 return choices
}
export function freePosition(d:Draft){
 const occupied=new Set(d.items.map(v=>Math.round((v.x-80)/260)+","+Math.round((v.y-80)/190)));
 for(let n=0;;n++){
   const x=n%5,y=Math.floor(n/5);
   if(!occupied.has(x+","+y))return {x:80+x*260,y:80+y*190}
 }
}