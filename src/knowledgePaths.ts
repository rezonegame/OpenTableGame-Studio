import type { Entry, Pack, Shelf, catalog } from "./resources.ts";
import type { ToolKey } from "./catalog.ts";

export const tasks = {
  idea: "找灵感",
  mechanic: "选机制",
  opening: "查开局",
  play: "试玩",
  make: "制作",
};
export type Task = keyof typeof tasks;
export const checks = { hand: "起手够不够", bank: "金币够不够", scale: "校准框尺寸" } as const;
export type Check = keyof typeof checks;
export type Related = { key: string; reason: string };
export type Guide = {
  task?: Task;
  when?: string;
  related?: Related[];
  check?: Check;
};

// Only the application can pick a destination. A resource pack supplies
// text, other entry IDs and optional names of the three built-in checks.
type Route = [Task, ToolKey, string, string, string, Check?];
const routes: Record<string, Route> = {
  base0: ["mechanic","sequence","想让玩家争夺同一处行动位置。","order","先手总能抢占最好的位置时"],
  base1: ["opening","setup","多人同时选牌，先检查每人能分到几张。","scale","人数变化后再测一次","hand"],
  base2: ["mechanic","sequence","玩家要为稀缺物品估价，又看不到对手出价。","tie","两人出价相同时","bank"],
  base3: ["mechanic","lab","希望每次购入都会改变之后的抽牌机会。","bag","换成立体标记试一试","hand"],
  base4: ["mechanic","lab","每一次继续都要权衡眼前收益和爆仓风险。","threshold","把个人风险变成共同风险"],
  base5: ["mechanic","atlas","想让同一块地盘在不同时间都值得争夺。","network","用路线改变区域之间的价值"],
  base6: ["mechanic","lab","需要在产出、消耗和胜利目标之间设计循环。","lock","生产链断掉时","bank"],
  base7: ["idea","rules","全员合作，但每个人只能看见部分信息。","alpha","总是同一位玩家指挥时"],
  base8: ["mechanic","sequence","想让玩家在多做小事和专注大事间取舍。","queue","把行动费用换成等待时间"],
  base9: ["mechanic","atlas","玩家需要在延伸道路与封闭区域之间抉择。","grid","试拼时检查边缘衔接"],
  method0: ["idea","board","有一种想传达的感受，还没有具体玩法。","pivot","把感受变成桌面动作"],
  method1: ["idea","board","构思遇到瓶颈，想从反面寻找突破。","subtract","先删掉一条可能碍事的规则"],
  method2: ["idea","board","熟悉的机制缺少新鲜感，想换一种代价。","base2","试试改造竞价的支付方式"],
  method3: ["play","lab","两套版本都能玩，需要用同一指标比较。","control","控制两轮测试之间的差异"],
  order: ["mechanic","sequence","固定顺序让同一位玩家反复取得优势。","control","交换先手后复测"],
  queue: ["mechanic","sequence","大行动和小行动不该占用相同的时间。","handoff","行动交接容易混淆时"],
  plan: ["mechanic","sequence","多人等待时间过长，希望大家同时计划。","handoff","冲突结算后明确下一个人"],
  bag: ["mechanic","lab","需要抽取的不确定性，又希望玩家能调整机会。","base3","改为卡牌并比较抽取节奏"],
  set: ["mechanic","cards","同一组卡需要长线得分和即时收益两种用途。","goal","把成套目标改成个人秘密"],
  network: ["mechanic","atlas","路线争夺可能封死对手的行动空间。","grid","跨板块路线成形后"],
  bid: ["mechanic","sequence","市场里总有无人购买的物品。","base2","改用竞价检验真实需求"],
  catch: ["mechanic","lab","前期落后者发现自己已没有机会追上。","king","落后者开始替别人决定胜负时"],
  engine: ["mechanic","lab","投入资源购买能力后，需要判断多久能回本。","economy","产出多到无法使用时"],
  goal: ["mechanic","rules","公开计分过于透明，想保留少量终局悬念。","tie","为隐藏分引起的平局预留规则"],
  clock: ["mechanic","rules","想明确触发结束后谁还可以行动。","king","有人能主导最后一轮胜负时"],
  trade: ["mechanic","table","谈判容易拖慢节奏，想限制每轮报价机会。","plan","让未参与报价的人同时准备"],
  pivot: ["idea","board","有一个题材，缺少玩家能亲手完成的动作。","method0","再确认动作带来的感受"],
  subtract: ["idea","board","规则越写越长，想做更小的可玩原型。","blind","请首次接触的人独立开局"],
  scale: ["opening","setup","更换人数后，检查行动位和起手牌是否足够。","base1","让玩家从起手牌里选择并传牌","hand"],
  teach: ["opening","rules","新手读过规则，仍需要作者口头解释。","blind","把教学交给组件和规则书"],
  lock: ["play","lab","玩家耗尽资源后可能无法继续行动。","base6","重新连通资源循环","bank"],
  king: ["play","table","落后者的最后一步可能决定别人的名次。","catch","为落后者找回有意义的选择"],
  alpha: ["play","play","合作游戏里有人一直替队友决定。","base7","把部分线索分给其他玩家"],
  tie: ["play","rules","同分、同时结束或同时触发时缺少裁决。","clock","重新核对终局触发时点"],
  color: ["make","cards","玩家在光线较暗或灰度试印时分不清资源。","reach","从每个座位再观察一次"],
  back: ["make","cards","怀疑玩家能从牌背、裁边或转向认牌。","duplex","排除正背面错位造成的线索"],
  grid: ["make","atlas","道路、河流或边框需要跨越板块边界。","seams","检查跨页接缝"],
  stock: ["opening","setup","满员时可能出现开局标记不够分。","economy","供应有限时考虑设置上限","bank"],
  "print-scale": ["make","production","首张校准页的实测长度与设计尺寸不符。","duplex","先排除缩放再调整套准","scale"],
  duplex: ["make","production","双面试印的牌背总是偏向某一侧。","print-scale","四角偏移量不一致时"],
  seams: ["make","atlas","大版图拆成多张纸后需要对齐格线。","grid","拼好后再看道路是否相通"],
  standee: ["make","production","立牌常倒下，或在格子里互相遮挡。","reach","把样品放到最远的桌角试一试"],
  dialfit: ["make","production","转盘窗口露出相邻数字，或底座无法固定。","print-scale","孔距与实物尺寸不符时"],
  insert: ["make","production","为成叠卡牌设计收纳盒，需要预留牌套厚度。","print-scale","折叠前校验打印比例"],
  reach: ["play","table","桌面布局让某些座位很难拿取公共配件。","color","在远端核对辨识度"],
  blind: ["opening","play","要知道没有作者在场时能否顺利开始。","teach","进一步定位规则误解"],
  handoff: ["play","sequence","轮到谁、跳过谁或该重置什么经常引发疑问。","order","重新安排玩家顺序"],
  economy: ["mechanic","lab","资源被大量囤积，后续奖励不再有吸引力。","stock","估算桌上最多需要的标记数"],
  threshold: ["idea","sequence","想让个人加速行动带来团队必须处理的代价。","alpha","检查风险决策由谁主导"],
  control: ["play","lab","刚收到试玩反馈，想确认改动是否真的有效。","method3","设计两组相同起点的试玩"],
};
export function coreGuide(id:string): Guide {
  const [task,,when,target,reason,check]=routes[id];
  return {task,when,related:[{key:"core/"+target,reason}],...(check ? {check} : {})};
}
type Row=ReturnType<typeof catalog>[number];
const defaultTask = {机制:"mechanic",方法:"idea",诊断:"play",制作:"make"} as const;
export const taskFor=(e:Entry)=>e.task??defaultTask[e.kind];
const destination: Record<Task,ToolKey> = {
  idea:"board",mechanic:"sequence",opening:"setup",play:"play",make:"production",
};
export function toolFor(e:Row):ToolKey {
  return (e.pack==="core"&&routes[e.id]?.[1]) || destination[taskFor(e)];
}
export function relatedEntries(active:Row, entries:Row[]) {
  const byKey=new Map(entries.map(e=>[e.key,e]));
  const found=new Map<string,{entry:Row;reason:string}>();
  function add(entry:Row|undefined,reason:string) {
    if(entry && entry.key!==active.key && !found.has(entry.key))
      found.set(entry.key,{entry,reason});
  }
  for (const r of active.related??[]) add(byKey.get(r.key),r.reason);
  for (const e of entries) {
    if (found.size>=3) break;
    if (e.related?.some(r=>r.key===active.key)) add(e,"可搭配");
  }
  if(found.size<3) {
    const matches=entries.map(entry=>({entry,tags:entry.tags.filter(t=>active.tags.includes(t))}))
      .filter(m=>m.tags.length).sort((a,b)=>b.tags.length-a.tags.length);
    for(const {entry,tags} of matches) {
      if (found.size>=3)break;
      add(entry,"同样关注"+tags[0]);
    }
  }
  return [...found.values()].slice(0,3);
}
export function changeSummary(shelf:Shelf,next:Pack) {
  const previous=shelf.packs.find(p=>p.id===next.id);
  const old=new Map(previous?.entries.map(e=>[e.id,e]));
  const added:string[]=[], changed:string[]=[];
  for(const e of next.entries){
    const item=old.get(e.id);
    if(!item)added.push(e.name);
    else if(JSON.stringify(item)!==JSON.stringify(e))changed.push(e.name);
    old.delete(e.id);
  }
  const removed=[...old.values()].map(e=>e.name);
  const favorites=shelf.stars.filter(k=>k.startsWith(next.id+"/")&&old.has(k.slice(next.id.length+1))).length;
  return {added,changed,removed,favorites,previous:previous?.version};
}
