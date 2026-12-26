import { piece, type Draft, type Method } from "./model.ts";
export const methods: Method[] = [
  {
    name: "核心体验倒推",
    prompts: [
      "希望玩家在哪个瞬间感到紧张？",
      "当时有哪两个都值得选的行动？",
      "只留下一个资源和一个目标，如何做出这次抉择？",
      "哪种玩家行为说明紧张感没有出现？",
    ],
  },
  {
    name: "反向头脑风暴",
    prompts: [
      "怎样让玩家全程无事可做？",
      "把一个糟糕设计反过来，写出两种新规则。",
      "用一轮试玩检验哪种规则减少等待。",
    ],
  },
  {
    name: "机制嫁接",
    prompts: [
      "写下一个熟悉动作，例如拍卖。",
      "换掉一种支付物，例如用未来行动出价。",
      "谁能利用新规则获得不对称优势？",
      "下一局记录最高出价与回本轮次。",
    ],
  },
  {
    name: "对照试玩",
    prompts: [
      "哪一条规则可能让领先者越赢越多？",
      "A 组保留原规则，记录每轮分差。",
      "B 组只改变这一项，其余设置与 A 组相同。",
      "差异有多大才值得保留改动？",
    ],
  },
];
export const references = [
  [
    "工人放置",
    "分配有限行动位。先占位置可能阻止对手执行同一行动。",
    "让最热门的位置可共享，但后来者多付一枚金币。",
    "末位玩家有几次只能选择无用行动？",
  ],
  [
    "轮抽",
    "从一组牌中取走一张，再把其余牌传给邻座。",
    "让玩家同时选一张保留、一张弃置。",
    "玩家为阻断对手放弃自身收益的频率如何？",
  ],
  [
    "暗标拍卖",
    "同时秘密出价，揭晓后按规则分配标的。",
    "比较全员支付与仅赢家支付。提前约定平手规则。",
    "落败者是否还有能力参加下一轮？",
  ],
  [
    "牌库构筑",
    "在对局中获得新牌，洗牌后改变后续抽牌分布。",
    "增加一次移除基础牌的机会。",
    "新牌第一次被抽到时游戏还剩几轮？",
  ],
  [
    "风险累积",
    "每次继续都能争取额外收益，也可能失去未结算所得。",
    "允许玩家提前锁定一半收益。",
    "玩家是否总在同一阈值停手？",
  ],
  [
    "区域控制",
    "通过部署改变区域内的相对影响力，在指定时点结算。",
    "把终局计分改为两次公开计分。",
    "最后行动者是否经常以最小成本反超？",
  ],
  [
    "资源转换",
    "把生产、库存、消耗和目标连接成循环。",
    "比较固定收入与同均值的随机收入。",
    "连续两轮无法支付时，玩家能否调整策略？",
  ],
  [
    "合作与信息限制",
    "玩家共享目标，但分别掌握部分线索。",
    "每轮每人只能给出一条公开提示。",
    "谁在替其他人做决定？记录发言分布。",
  ],
  [
    "行动点分配",
    "每回合在不同成本的行动中分配固定点数。",
    "允许将一点留到下一轮。",
    "是否存在每轮都严格占优的行动序列？",
  ],
  [
    "拼放版块",
    "通过摆放相邻的地形改变可到达区域或计分条件。",
    "让连接道路与完成区域竞争同一个位置。",
    "后期是否经常出现完全无处可放的板块？",
  ],
];
// Restoring a document in undo/redo replaces the Vue prop. Reflecting a
// pristine editor in the UI must not save a new method over that snapshot.
export function recordMethod(d: Draft, name: string, prompts: string[]) {
  const current = d.methodDraft ?? methods[0];
  if (name === current.name && prompts.length === current.prompts.length &&
      prompts.every((s,i) => s === current.prompts[i])) return;
  d.methodDraft = { name, prompts: [...prompts] };
}
export function insert(d: Draft, m: Method) {
  const top = d.items.reduce((y, p) => Math.max(y, p.y + 240), 72);
  const names = new Set([...d.items.map((p) => p.area), ...d.stage?.skip ?? []]);
  let name = m.name,
    n = 2;
  while (names.has(name)) name = m.name + " · " + n++;
  // Do not reveal hidden notes or unmute a layer managed by the author.
  const unavailable = new Set([...d.stage?.hidden ?? [], ...d.stage?.muted ?? []]);
  let layer = "设计方法";
  for (let i=2; unavailable.has(layer); i++) layer = "设计方法 · " + i;
  const notes = m.prompts.map((text, i) => {
    const p = piece(
      i === m.prompts.length - 1 ? "试玩问题" : "构思 " + (i + 1),
      "note",
      44 + (i % 2) * 302,
      top + Math.floor(i / 2) * 210,
      text,
    );
    p.area = name;
    p.layer = layer;
    if (i === m.prompts.length - 1) p.issue = "待验证";
    return p;
  });
  d.items.push(...notes);
  for (let i = 1; i < notes.length; i++)
    d.links.push([notes[i - 1].id, notes[i].id]);
  return notes;
}
