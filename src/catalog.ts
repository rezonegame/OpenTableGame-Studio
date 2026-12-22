// Storage IDs are permanent. Presentation order is independent of Draft.tool.
export const catalog = [
  { id: 0, key: "board", title: "灵感画板", aliases: "记下灵感 自由画板 构思画板 便签 连线 无限画板 头脑风暴" },
  { id: 1, key: "cards", title: "卡牌设计", aliases: "卡片 排版 牌背 牌组" },
  { id: 2, key: "rules", title: "规则书", aliases: "说明书 章节 写规则" },
  { id: 3, key: "lab", title: "设计实验室", aliases: "起手概率 骰子 抽牌 分析 资源收支" },
  { id: 4, key: "production", title: "制作清单", aliases: "打印 补打 裁切 PDF 试印 校准 分批 准备纸样" },
  { id: 5, key: "play", title: "试玩记录", aliases: "测试 反馈 复盘 开始试玩" },
  { id: 6, key: "setup", title: "开局配置", aliases: "人数 初始资源 方案" },
  { id: 7, key: "atlas", title: "板块与版图", aliases: "地图 地块 拼图 六角" },
  { id: 8, key: "batch", title: "批量设计", aliases: "表格 CSV 导入 批量调整" },
  { id: 9, key: "methods", title: "设计方法", aliases: "模板 灵感 资料库" },
  { id: 10, key: "table", title: "虚拟桌面", aliases: "摆放 模拟 试摆 发牌" },
  { id: 11, key: "sequence", title: "机制编排", aliases: "阶段 回合 行动 推演" },
] as const;
export type ToolKey = typeof catalog[number]["key"];
export const toolByKey = new Map(catalog.map(t=>[t.key,t] as const));
export const toolById = new Map<number,typeof catalog[number]>(catalog.map(t=>[t.id,t]));
export const tools = Array.from({length:catalog.length},(_,id)=>toolById.get(id)!.title);
export const groups = [
  { title: "构思", ids: [0, 9] },
  { title: "设计", ids: [2, 6, 11] },
  { title: "制作", ids: [1, 8, 7, 4] },
  { title: "实验与试玩", ids: [3, 10, 5] },
] as const;
// Tool 10/11 share the original workspace/flow icons, not the command key.
export function toolGlyph(id: number) {
  return id === 11 ? 15 : id === 10 ? 11 : id;
}
const tones = ["idea", "rules", "make", "test"] as const;
const toolTones = new Map<number, string>();
groups.forEach((group, index) => {
  for (const id of group.ids) toolTones.set(id, tones[index]);
});
export function toolTone(id: number) { return toolTones.get(id); }

export function isTool(n: unknown): n is number {
  return typeof n === "number" && toolById.has(n);
}

export function validTools(ids: unknown): ids is number[] {
  return Array.isArray(ids) && ids.length > 0 && ids.every(isTool)
    && new Set(ids).size === ids.length;
}

export const taskSpaces = [
  [0], [1,4,8], [0,2,9], [0,3,5,6,11], [0,1,7,4], [5,10],
  [0,3,5,6,11], [7,4], [1,4,8], [0,2,9], [5,10], [0,3,5,6,11],
] as const;

export type View = { active: number[]; minimal: boolean };
export function viewFor(tool: number, raw: string | null, preferred?: number[]): View {
  let active: number[] | undefined, minimal = false;
  try {
    const saved = raw && JSON.parse(raw);
    if (saved && validTools(saved.active) && typeof saved.minimal === "boolean") {
      active = saved.active;
      minimal = saved.minimal;
    }
  } catch { /* View data is optional, never replace the draft. */ }
  return { active: [...(preferred ?? active ?? taskSpaces[tool] ?? [0])], minimal };
}
export function visibleTools(active: number[], tool: number) {
  return active.includes(tool) ? active : [...active, tool];
}
