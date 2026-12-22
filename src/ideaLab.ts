import { create, piece, validateDraft, type Piece } from "./model.ts";
import { move, phase, resource, scenario, concerns, simulate } from "./engine.ts";
import { initial } from "./setup.ts";
import { layer, type Layout } from "./layout.ts";
import type { Table } from "./design.ts";

export type IdeaSeed = { title?: string; text?: string; question?: string; source?: string };
export type IdeaCard = { name: string; n: number; points: number; change: number };
export const speech = [
  "全局保持沉默，只能通过出牌表达意图。",
  "每轮开始时每人可说一句话，行动中保持沉默。",
  "可以公开协商，行动由当事人决定。",
];
export type IdeaPlan = {
  title: string; inspiration: string; question: string;
  shared: boolean; rotate: boolean; talk: number;
  players: number; hand: number; rounds: number; reserve: number;
  seed: number; deck: IdeaCard[];
};

export function ideaPlan(seed?: IdeaSeed): IdeaPlan {
  const sample = !seed?.title?.trim() && !seed?.text?.trim();
  return {
    title: seed?.title?.trim() || (sample ? "无声之桥" : "我的原型"),
    inspiration: seed?.text || (sample ? "一座摇晃的桥上，每个人都想抢先。谁愿意停下来为大家加固桥面？" : ""),
    question: seed?.question || (sample ? "第一次有人放弃高分去加固时，桥还剩几点承重？" : ""),
    shared: true, rotate: true, talk: sample ? 0 : 2,
    players: 2, hand: 3, rounds: 6, reserve: 6, seed: 95,
    deck: [
      {name:sample?"加固":"补给", n:8, points:1, change:2},
      {name:sample?"慢行":"推进", n:6, points:2, change:-1},
      {name:sample?"飞跃":"冲刺", n:4, points:4, change:-3},
    ],
  };
}

// Deterministically visit all 12 combinations without changing the author's text or cards.
export function nextMix(p:IdeaPlan) {
  const code = p.talk + (p.shared ? 0 : 3) + (p.rotate ? 0 : 6);
  const next = (code+5)%12;
  return {talk:next%3, shared:next%6<3, rotate:next<6};
}
export function dilemma(p:IdeaPlan) {
  return p.shared
    ? "高分要冒全桌失败的风险。谁会先放弃得分，给大家留余地？"
    : "每人只花自己的储备。现在拿高分，还是为下一轮积攒资源？";
}

export function inspectPlan(p:IdeaPlan) {
  const integer=(n:number, min:number, max:number)=>Number.isInteger(n) && n>=min && n<=max;
  if (!p.title.trim()) return "请给原型起个名字。";
  if (!integer(p.players,2,8)) return "请设置 2 到 8 位玩家。";
  if (!integer(p.hand,1,10)) return "每人起手可设 1 到 10 张。";
  if (!integer(p.reserve,1,99)) return "起始储备可设 1 到 99 点。";
  if (!integer(p.rounds,1,30)) return "试玩轮数可设 1 到 30 轮。";
  if (!integer(p.seed,1,999999) || !integer(p.talk,0,speech.length-1)) return "请重新选择组合与发牌编号。";
  if (!integer(p.deck.length,2,31)) return "保留 2 到 31 款牌，再加一个休整行动。";
  const seen = new Set(["休整"]);
  for (const [i,row] of p.deck.entries()) {
    const name = row.name.trim();
    if (!name || /[\n\r{}\[\]]/.test(name) || Array.from(name).length>18)
      return "第 "+(i+1)+" 款请填写 1 到 18 字的单行卡名，避开方括号和花括号。";
    if (seen.has(name)) return "「"+name+"」与其他行动重名，请换个卡名。";
    seen.add(name);
    if (!integer(row.n,1,99)) return "「"+name+"」需要 1 到 99 张。";
    if (!integer(row.points,0,99) || !integer(row.change,-99,99))
      return "「"+name+"」的得分须是 0 到 99 的整数，储备变化须是 -99 到 99 的整数。";
  }
  const n = p.deck.reduce((s,c)=>s+c.n,0);
  if(n>400)return "原型桌最多同时摆 400 张。可在建稿后通过批量设计增加。";
  if(!p.deck.some(r=>r.points)) return "至少让一款牌能够得分。";
  const need=p.hand*p.players;
  if (need>n) return "起手还差 "+(need-n)+" 张。请减少手牌或增加牌量。";
  return "";
}

export function cardText(p:IdeaPlan,row:IdeaCard) {
  const delta=(row.change>0?"+":"")+row.change;
  return "得 "+row.points+" 分\n"+(p.shared?"全桌":"个人")+"储备 "+delta+"\n\n打出后补 1 张";
}

// Simple editable layers. The print file, canvas preview and tabletop use the same face.
function face(row:IdeaCard):Layout {
  const tone=row.change<0 ? "#934115" : row.change>0 ? "#11604f" : "#385687";
  const count=Array.from(row.name.trim()).length;
  const size=count<=4?18:count<=6?14:count<=14?10:8;
  return {width:63,height:88,layers:[
    {...layer("box"),x:0,y:0,w:100,h:5,color:tone},
    {...layer("text","{名称}"),x:5,y:8,w:90,h:23,color:tone,size},
    {...layer("box"),x:37,y:34,w:26,h:1,color:tone},
    {...layer("text","{内容}"),x:5,y:38,w:90,h:55,size:12},
  ]};
}

// Lay out the exact hands drawn by the engine. The manual tabletop has no hidden stacks.
// Every remaining copy gets a separate draggable piece, grouped by card type within the reserve.
function firstTable(deck:Piece[], game:ReturnType<typeof simulate>):Table {
  const hands=game.hands;
  const names=new Map(deck.map(c=>[c.id,c.title]));
  const singleRow=hands.length*(hands[0].length+1)<=10;
  const across=singleRow?hands.length:Math.ceil(hands.length/2);
  const pile=game.piles[0];
  const cols=Math.max(6,across*(hands[0].length+1),Math.ceil(Math.sqrt(pile.left*2)));
  const rows=Math.ceil(pile.left/cols);
  const columns=rows?Math.ceil(pile.left/rows):1;
  const w=cols*70+24, h=(singleRow?246:382)+rows*96;
  const t:Table={players:hands.length,w,h,objects:[]};
  function zone(name:string,x:number,y:number,width:number,height:number,source?:string) {
    t.objects.push({id:crypto.randomUUID(),name,x,y,w:width,h:height,
      round:false,role:source?"piece":"slot",...(source?{source}:{})});
  }
  hands.forEach((hand,i)=>{
    const top=i<across;
    const width=(w-24)/across;
    const x=12+(i%across)*width;
    zone("玩家 "+(i+1),x+4,top?6:h-40,width-8,32);
    hand.forEach((id,j)=>zone(names.get(id)!,x+width/2-hand.length*35+j*70+3,top?44:h-134,63,88,id));
  });
  zone("弃牌",14,144,72,92);
  zone("余牌 · "+pile.left+" 张",104,157,w-128,48);
  let pos=0;
  for (const [i,n] of pile.counts.entries()) {
    for(let j=0;j<n;j++,pos++)zone(deck[i].title,(w-columns*70)/2+(pos%columns)*70+3,
      242+Math.floor(pos/columns)*96,63,88,deck[i].id);
  }
  return t;
}

export function buildIdea(p:IdeaPlan,source="") {
  const issue=inspectPlan(p);
  if (issue) throw Error(issue);
  const d=create(10);
  d.title=p.title.trim();
  d.coins=1;
  const pile="行动牌";
  const setup=initial(d.coins);
  const profile=setup.profiles[0];
  setup.profiles=[profile];
  Object.assign(profile,{name:"原型首局",players:p.players,bank:0,tables:1,
    hand:{pile,start:p.hand,limit:p.hand}});
  d.setup=setup;
  const cards=p.deck.map((row,i)=>({
    ...piece(row.name.trim(),"card",60+i%4*250,288+Math.floor(i/4)*190,cardText(p,row)),
    n:row.n,pile,layout:face(row),
  }));
  const reserve=resource("储备",p.reserve);
  reserve.shared=p.shared;
  const points=resource("得分",0,1);
  const turn=phase("出牌或休整");
  turn.required=true;
  turn.moves=cards.map((card,i)=>({
    ...move(card.title,[
      {id:points.id,min:0,delta:p.deck[i].points},
      {id:reserve.id,min:0,delta:p.deck[i].change},
    ]),play:card.id,draw:pile,
  }));
  turn.moves.push(move("休整",[{id:reserve.id,min:0,delta:1}]));
  d.sequence={
    rounds:p.rounds,goal:0,rotate:p.rotate,resources:[reserve,points],phases:[turn],
    recycle:[pile],floors:p.shared?[{id:reserve.id,min:1,immediate:true}]:[],
  };
  const inspiration=piece("设计灵感","note",60,54,p.inspiration || dilemma(p));
  inspiration.category=source || "创意原型";
  const test=piece("首局观察","note",310,54,p.question.trim() || dilemma(p));
  test.issue="待验证";
  d.items=[...cards,inspiration,test];
  d.playIssue=test.id;
  d.links=[[inspiration.id,test.id]];
  d.rules=[
    "# "+d.title,
    "## 目标",
    (p.shared?"一起守住储备，同时争取个人最高分。":"管理自己的储备，争取最高分。")+"同分共享胜利。",
    "## 准备",
    "将 [[牌库:行动牌]] 混成一堆。用纸笔记录储备与个人得分。每人拿 1 枚金币，行动后翻面，下一轮复位。",
    "## 做决定",
    speech[p.talk]+"手牌全部公开。轮到你时，打出 1 张手牌，或休整并保留手牌。打出后弃置并补 1 张，休整只恢复 1 点储备。不能让储备变成负数。"+
    (p.shared?"储备降到零，全员立即失败。":""),
    "[[流程]]",
  ].join("\n\n");
  const c=scenario(d,d.sequence);
  const errors=concerns(c);
  if (errors.length) throw Error(errors.join(" · "));
  d.sequence.run={key:JSON.stringify(c),seed:p.seed,choices:[]};
  const game=simulate(c,p.seed,[]);
  d.table=firstTable(cards,game);
  return {draft:validateDraft(d,true),scenario:c,game,cards};
}
