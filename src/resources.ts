import { methods, references } from "./methods.ts";
import type { Method } from "./model.ts";
import { checks, coreGuide, taskFor, tasks, type Guide } from "./knowledgePaths.ts";
export const categories = ["机制", "方法", "诊断", "制作"] as const;
export type Entry = Method & Guide & {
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
  ["print-scale", "制作", "纸样 试印 校准", "打印尺寸校准", "在制作清单展开试印与校准，导出 A4 校准页。", "关闭适合页面与无边距放大，按 100% 打印，分别量方框的宽和高。", "目标均为 100 mm。若宽高比例不同，先检查走纸和驱动，再用同一纸张复测。"],
  ["duplex", "制作", "纸样 试印 卡牌 双面 对位", "双面套准检查", "按装订方向选择长边或短边翻转，清除旧修正后打印校准页。", "正面朝自己透光观察，读取四个圆心偏差。向右和向下为正，每格 1 mm。", "四角偏差一致才应用平移。再印一张校准页并记录剩余误差，再试印真实牌面。"],
  ["seams", "制作", "纸样 版图 拼接", "跨页版图装配", "按 R 行和 C 列排页，TOP 统一朝上。先试拼一条穿过接缝的道路。", "沿页边短线确定重叠区中线，只裁掉一侧多余纸边。对齐另一页中线并临时固定。", "检查道路和格线连续后粘合。坏页在制作清单按原页码补印。"],
  ["standee", "制作", "纸样 立绘 纸厚", "折叠立绘站立测试", "只印一个立绘，标明正反和折线，先压折再裁切。", "装上实际底座，放在版图最小格中并轻推桌面。", "若相邻立绘互相遮挡，缩窄轮廓或底座后复测。"],
  ["dialfit", "制作", "纸样 转盘 组装", "转盘窗口校验", "只印一套转盘，在中心对齐后用可拆连接件固定。", "逐格旋转一周，记录窗口同时露出两个数字的位置。", "改小窗口或调整数字间距，检查顺逆两向都可读。"],
  ["insert", "制作", "纸样 卡盒 收纳", "实测卡盒余量", "把实际纸张和牌套叠到计划张数，量长、宽和整叠厚度。", "用普通纸试折盒体，逐项检查开口、插舌、粘边和取牌空间。", "记录卡套最宽处与盒内净宽，连续取放五次再确认批量制作。"],
  ["reach", "诊断", "试玩 版图 空间", "桌面可达性", "按最多人数摆出开局，将公共区、牌堆和弃牌区放在预定位置。", "让每个座位各执行一次最常用动作，记录需要他人代拿的组件。", "移动高频组件，检查手臂是否仍会遮挡隐藏信息。"],
  ["blind", "方法", "试玩 新手 规则", "首次独立开局", "只提供纸样和规则书，请未接触过游戏的人独立完成准备。", "观察者保持安静，记下第一次停顿、翻页和求助的准确位置。", "只修改最早卡住的一处，请另一位新玩家复测。"],
  ["handoff", "诊断", "试玩 新手 回合", "回合交接检查", "请当前玩家在结束回合时指出下一位执行者与需要清理的区域。", "制造一次跳过、插队或额外回合，记录出现分歧的顺序。", "在规则书加一个异常顺序示例，用同一局面重新演练。"],
  ["economy", "机制", "机制 资源 节奏", "库存上限与溢出", "每名玩家只能储存有限资源，超过上限的部分回到供应区。", "试验将溢出转成较低价值的公共行动，比较囤积和即时消费。", "每轮记录溢出、可执行行动和被迫放弃次数。"],
  ["threshold", "机制", "机制 合作 风险", "共同危机阈值", "玩家每次加速生产都会推进危机轨，达到阈值时全体受损。", "尝试公开下一次危机，或允许一人耗费行动降低危机。", "记录谁承担了减灾成本，最后一轮是否有人能无代价转嫁风险。"],
  ["control", "方法", "试玩 平衡 迭代", "单变量复测", "选一个可观察问题，如首位玩家总能抢到最后一份货物。", "锁定人数、起手和回合顺序，只调整一个共享变量，写下变化预期。", "交换座位再测一次，比较结果和玩家感受，决定保留还是撤回。"],
];
export const core: Pack = {
  format: "otgs.resources/1",
  id: "core",
  title: "内置设计资料",
  version: 3,
  entries: [
    ...references.map(([name, ...prompts], i) => ({
      id: "base" + i,
      ...coreGuide("base"+i),
      name,
      prompts,
      kind: "机制" as const,
      tags: topics[i].split(" "),
    })),
    ...methods.map((m, i) => ({
      ...m,
      id: "method" + i,
      ...coreGuide("method"+i),
      kind: "方法" as const,
      tags: ["构思", "试玩"],
    })),
    ...extra.map(([id, kind, tags, name, ...prompts]) => ({
      id,
      ...coreGuide(id),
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
      (e.task !== undefined && (typeof e.task !== "string" || !Object.hasOwn(tasks,e.task))) ||
      (e.check !== undefined && (typeof e.check !== "string" || !Object.hasOwn(checks,e.check))) ||
      (e.when !== undefined && !str(e.when,240)) ||
      (e.related !== undefined && (
        !Array.isArray(e.related) || e.related.length > 3 ||
        e.related.some(r=>!r || !str(r.reason,80) || !str(r.key,121)) ||
        new Set(e.related.map(r=>r.key)).size !== e.related.length
      )) ||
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
      ...(e.when ? {when:e.when}:{}),
      ...(e.task ? {task:e.task}:{}),
      ...(e.check ? {check:e.check}:{}),
      ...(e.related ? {related:e.related.map(({key,reason})=>({key,reason}))}:{}),
    };
  });
  // Relations stay usable after export. Packs can depend only on their own
  // entries or a built-in item, never on a URL or a script supplied by a file.
  for(const e of entries) for(const r of e.related??[]) {
    const [target,id,...extra]=r.key.split("/");
    const valid = target===p.id ? ids.has(id) && id!==e.id
      : target==="core" && core.entries.some(v=>v.id===id);
    if(extra.length || !valid) throw Error("相关资料必须指向包内其他条目或内置资料。");
  }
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
  const kept=new Set(p.entries.map(e=>p.id+"/"+e.id));
  const next = {
    ...s, packs: [...s.packs.filter((x) => x.id !== p.id), p],
    stars:old ? s.stars.filter(k=>!k.startsWith(p.id+"/") || kept.has(k)) : s.stars,
  };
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
        search: [e.name, e.kind, ...e.tags, ...e.prompts, p.title,
          e.when, tasks[taskFor(e)], e.check && checks[e.check],
          e.check==="hand" ? "开局 手牌 发牌 起手不足 卡不够" : "",
          e.check==="bank" ? "启动资金 初始金币" : "",
          e.check==="scale" ? "打印机 缩放 百分比" : ""]
          .join(" ")
          .normalize("NFKC").toLowerCase(),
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
  const trimmed=q.trim().normalize("NFKC").toLowerCase();
  const terms = trimmed.split(/\s+/);
  const saved = stars && new Set(stars);
  const hits = entries.filter(
    (e) =>
      (!kind || e.kind === kind) &&
      (!pack || e.pack === pack) &&
      (!saved || saved.has(e.key)) &&
      terms.every((t) => e.search.includes(t)),
  );
  if (!trimmed) return hits;
  const exact=hits.findIndex(e=>e.name.normalize("NFKC").toLowerCase()===trimmed);
  if (exact>0) hits.unshift(...hits.splice(exact,1));
  return hits;
}
export function template(e: Method) {
  return { name: e.name, prompts: [...e.prompts] };
}

export function checklist(entries:ReturnType<typeof catalog>,observations?:ReadonlyMap<string,string>){
  return ["# 桌游设计检查清单", ...entries.map(e=>[
    "## "+e.name, "来源 · "+e.source+" / "+e.key,
    e.prompts.map(t=>"- [ ] "+t).join("\n"),
    ...(observations?.has(e.key)?["试算 · "+observations.get(e.key)]:[]),"观察记录 ________"
  ].join("\n\n"))].join("\n\n");
}
