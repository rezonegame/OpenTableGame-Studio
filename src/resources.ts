import { methods, references } from "./methods.ts";
import type { Method } from "./model.ts";
export const categories = ["机制", "方法", "诊断", "制作"] as const;
export type Entry = Method & {
  id: string;
  kind: (typeof categories)[number];
  tags: string[];
};
export type Pack = {
  format: "otgs.resources/1";
  id: string;
  title: string;
  version: number;
  entries: Entry[];
};
export type Shelf = { packs: Pack[]; disabled: string[]; stars: string[] };
export const empty = (): Shelf => ({ packs: [], disabled: [], stars: [] });
const topics = [
  "行动 竞争",
  "卡牌 传递",
  "竞价 经济",
  "卡牌 成长",
  "概率 风险",
  "空间 计分",
  "经济 生产",
  "合作 信息",
  "行动 节奏",
  "空间 拼图",
];
const extra = [
  [
    "order",
    "机制",
    "行动 先手",
    "动态顺位",
    "下一轮按本轮放弃行动的先后排序。",
    "先结束可抢先手，但放弃剩余行动。",
    "记录第一位和最后一位实际拿到的机会差。",
  ],
  [
    "queue",
    "机制",
    "行动 时间",
    "时间轨道",
    "每个行动消耗不同时间，轨道最后的人先动。",
    "把高收益行动前移三格，低收益只前移一格。",
    "连续行动最长有几次？其他人等多久？",
  ],
  [
    "plan",
    "机制",
    "信息 行动",
    "同步编程",
    "所有人暗排两步行动，再按列同时揭晓。",
    "冲突时允许改成保底动作。",
    "第二步因局面改变而落空几次？",
  ],
  [
    "bag",
    "机制",
    "概率 成长",
    "袋中构筑",
    "每轮盲抽标记执行效果，购买新标记改变未来比例。",
    "允许用一次购买移除低收益标记。",
    "新标记入袋后平均几轮第一次出现？",
  ],
  [
    "set",
    "机制",
    "收集 计分",
    "成套收集",
    "同色越多分数越高，不同色可换即时收益。",
    "增加一张不能用于最大套组的万能牌。",
    "第三张的边际收益会不会让选择失去悬念？",
  ],
  [
    "network",
    "机制",
    "空间 路线",
    "线路建设",
    "在节点之间铺设连接，争取连续通路。",
    "主要站点允许共用，支线只容一人。",
    "最早被阻断的玩家有没有代价合理的绕路？",
  ],
  [
    "bid",
    "机制",
    "经济 行动",
    "递减市场",
    "未售出的物品每轮降价，新补充的物品总是最贵。",
    "让无人选的物品累积一枚奖励。",
    "玩家推迟购买是否总比立即买更划算？",
  ],
  [
    "catch",
    "机制",
    "平衡 追赶",
    "落后补偿",
    "每轮开始按公开进度给末位额外选择。",
    "只提供替代行动，不直接送分。",
    "是否有人刻意停在末位等待补偿？",
  ],
  [
    "engine",
    "机制",
    "经济 成长",
    "引擎构筑",
    "把若干永久能力按固定顺序启动。",
    "每轮只允许触发一次同名能力。",
    "最强引擎从投入到回本要几轮？",
  ],
  [
    "goal",
    "机制",
    "计分 信息",
    "隐藏目标",
    "公共计分之外，每人保留一项个人条件。",
    "中盘允许弃掉一张目标换公开奖励。",
    "终局揭晓时有多少分完全无法预判？",
  ],
  [
    "clock",
    "机制",
    "节奏 终局",
    "触发终局",
    "达到条件后完成当前轮，确保行动次数相同。",
    "比较立即结束和再给每人一次行动。",
    "最后一位能否在没有应对窗口时获胜？",
  ],
  [
    "trade",
    "机制",
    "经济 谈判",
    "限时交换",
    "每轮限定一次公开报价，接受后立即交割。",
    "加入不可交易的稀缺资源。",
    "有没有玩家长期被排除在交易之外？",
  ],
  [
    "pivot",
    "方法",
    "主题 叙事",
    "主题动作拆解",
    "写出玩家扮演的角色和一个最常做的动词。",
    "用拿取、摆放或翻面表现这个动词。",
    "只看配件变化，旁观者能解释刚才发生了什么吗？",
  ],
  [
    "subtract",
    "方法",
    "减法 原型",
    "删掉一条规则",
    "挑一条每轮都要查表的规则。",
    "删掉它，用一次便签试玩走完三轮。",
    "哪些决定真的消失了？省掉了几次停顿？",
  ],
  [
    "scale",
    "方法",
    "人数 空间",
    "人数缩放",
    "分别列出两人和满员时可用的行动位。",
    "固定人均位数，再把一个位改为共享位。",
    "不同人数下每人落空多少次？",
  ],
  [
    "teach",
    "方法",
    "规则 教学",
    "反向教学",
    "只给新玩家配件与一页规则。",
    "请他们演示完整一轮，作者先不纠正。",
    "第一处误解出在哪一步？",
  ],
  [
    "lock",
    "诊断",
    "经济 停滞",
    "资源死锁",
    "把某位玩家所有可支付资源清零。",
    "检查是否还存在无成本恢复动作。",
    "不依靠其他人帮助，几轮能再次参与？",
  ],
  [
    "king",
    "诊断",
    "互动 终局",
    "胜负决定权",
    "构造一名无法获胜但仍可行动的玩家。",
    "让其分别帮助两个领先者，比较最终排名。",
    "有没有同时改善自身成绩的合理动作？",
  ],
  [
    "alpha",
    "诊断",
    "合作 沟通",
    "单人指挥",
    "记录每个决策实际由谁提出和拍板。",
    "把部分线索改为只能用一次提示传达。",
    "最少发言的玩家做出了几次关键决定？",
  ],
  [
    "tie",
    "诊断",
    "计分 规则",
    "平局与时序",
    "构造两人同时满足终局且得分相同的局面。",
    "先写触发顺序，再写判平或破平条件。",
    "两组玩家独立判定的结果是否一致？",
  ],
  [
    "color",
    "制作",
    "视觉 无障碍",
    "颜色冗余",
    "给每种资源配不同轮廓或字母。",
    "用灰度打印，随机混合后在桌对面辨认。",
    "哪一对最容易混淆？",
  ],
  [
    "back",
    "制作",
    "卡牌 印刷",
    "隐藏牌背检查",
    "将所有隐藏身份牌背面朝上混洗。",
    "旋转一半，检查裁边、色块和方向线索。",
    "是否能在翻开前猜出某类牌？",
  ],
  [
    "grid",
    "制作",
    "版图 拼放",
    "接缝校验",
    "选两块有跨边道路的板块。",
    "打印并旋转拼接，检查道路中心和边距。",
    "哪种朝向出现错位或意外连通？",
  ],
  [
    "stock",
    "制作",
    "标记 数量",
    "标记峰值",
    "按最大人数列出开局持有量与公共库存。",
    "让所有玩家连续两轮只囤积不消费。",
    "供应耗尽时是规则限制还是配件不足？",
  ],
];
export const core: Pack = {
  format: "otgs.resources/1",
  id: "core",
  title: "内置设计资料",
  version: 1,
  entries: [
    ...references.map(([name, ...prompts], i) => ({
      id: "base" + i,
      name,
      prompts,
      kind: "机制" as const,
      tags: topics[i].split(" "),
    })),
    ...methods.map((m, i) => ({
      ...m,
      id: "method" + i,
      kind: "方法" as const,
      tags: ["构思", "试玩"],
    })),
    ...extra.map(([id, kind, tags, name, ...prompts]) => ({
      id,
      kind: kind as Entry["kind"],
      tags: tags.split(" "),
      name,
      prompts,
    })),
  ],
};
const idOk = (x: unknown) =>
  typeof x === "string" && /^[a-z0-9][a-z0-9._-]{0,59}$/i.test(x);
const str = (x: unknown, max: number) =>
  typeof x === "string" && !!x.trim() && x.length <= max;
export function parsePack(data: string): Pack {
  if (new TextEncoder().encode(data).length > 1048576)
    throw Error("单个资料包不得超过 1 MB");
  const p = JSON.parse(data) as Pack;
  if (
    !p ||
    p.format !== "otgs.resources/1" ||
    !idOk(p.id) ||
    !str(p.title, 80) ||
    !Number.isSafeInteger(p.version) ||
    p.version < 1 ||
    !Array.isArray(p.entries) ||
    !p.entries.length ||
    p.entries.length > 500
  )
    throw Error("请使用有效的 Studio 资料包 JSON");
  const ids = new Set<string>();
  const entries = p.entries.map((e) => {
    if (
      !e ||
      !idOk(e.id) ||
      ids.has(e.id) ||
      !categories.includes(e.kind) ||
      !str(e.name, 100) ||
      !Array.isArray(e.tags) ||
      e.tags.length > 16 ||
      !e.tags.every((s) => str(s, 32)) ||
      !Array.isArray(e.prompts) ||
      !e.prompts.length ||
      e.prompts.length > 12 ||
      !e.prompts.every((s) => str(s, 1500))
    )
      throw Error("条目标识重复或内容格式有误");
    ids.add(e.id);
    return {
      id: e.id,
      name: e.name,
      kind: e.kind,
      tags: e.tags,
      prompts: e.prompts,
    };
  });
  return {
    format: p.format,
    id: p.id,
    title: p.title,
    version: p.version,
    entries,
  };
}
export function install(s: Shelf, p: Pack): Shelf {
  if (p.id === "core") throw Error("内置资料不可替换，请使用独立的资料包 ID");
  const old = s.packs.find((x) => x.id === p.id);
  if (old && old.version >= p.version) throw Error("本机已有相同或更高版本");
  const next = { ...s, packs: [...s.packs.filter((x) => x.id !== p.id), p] };
  if (next.packs.length > 50 || JSON.stringify(next).length > 6000000)
    throw Error("资料包过多，请先导出并移除不常用的资料包");
  return next;
}
export function readShelf(data: string | null) {
  if (!data) return empty();
  const v = JSON.parse(data);
  if (
    !v ||
    ![v.stars, v.disabled, v.packs].every(Array.isArray) ||
    ![...v.stars, ...v.disabled].every((x) => typeof x === "string")
  )
    throw Error("本地资料索引异常");
  let s: Shelf = { stars: v.stars, disabled: v.disabled, packs: [] };
  for (const p of v.packs) s = install(s, parsePack(JSON.stringify(p)));
  return s;
}
export function catalog(s: Shelf) {
  return [core, ...s.packs]
    .filter((p) => p.id === "core" || !s.disabled.includes(p.id))
    .flatMap((p) =>
      p.entries.map((e) => ({
        ...e,
        key: p.id + "/" + e.id,
        source: p.title,
        pack: p.id,
        search: [e.name, e.kind, ...e.tags, ...e.prompts, p.title]
          .join(" ")
          .toLowerCase(),
      })),
    );
}
export function find(
  entries: ReturnType<typeof catalog>,
  q: string,
  kind: string,
  pack: string,
  stars?: string[],
) {
  const terms = q.trim().toLowerCase().split(/\s+/);
  const saved = stars && new Set(stars);
  return entries.filter(
    (e) =>
      (!kind || e.kind === kind) &&
      (!pack || e.pack === pack) &&
      (!saved || saved.has(e.key)) &&
      terms.every((t) => e.search.includes(t)),
  );
}
export function template(e: Method) {
  return { name: e.name, prompts: [...e.prompts] };
}
