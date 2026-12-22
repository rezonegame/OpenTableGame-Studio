export const panes = [
  { id: "card", title: "卡牌校样", tool: 1 },
  { id: "rules", title: "规则书", tool: 2 },
  { id: "setup", title: "开局配置", tool: 6 },
  { id: "kit", title: "制作核对", tool: 4 },
  { id: "play", title: "试玩笔记", tool: 5 },
] as const;
export type Pane = typeof panes[number]["id"];
export type Dock = "left" | "right" | "bottom";
export type Layout = { enabled: boolean; pane: Pane; dock: Dock; width: number; height: number };
export const pairings: { tool: number; title: string; pane: Pane }[] = [
  { tool: 8, title: "批量设计", pane: "card" },
  { tool: 11, title: "机制编排", pane: "rules" },
  { tool: 2, title: "规则书", pane: "setup" },
  { tool: 7, title: "板块与版图", pane: "kit" },
  { tool: 10, title: "虚拟桌面", pane: "play" },
];
export function initialLayout(tool: number): Layout {
  const pane = pairings.find(p => p.tool === tool)?.pane ??
    (tool === 4 ? "card" : tool === 3 ? "setup" : "rules");
  return { enabled: false, pane, dock: "right", width: 348, height: 288 };
}
export function sizeFor(size: number, bottom: boolean) {
  return bottom ? Math.max(204, Math.min(540, Math.round(size)))
    : Math.max(292, Math.min(600, Math.round(size)));
}
// Personal files are a whitelist. Never export tab IDs, selections, or draft data.
export function layoutFile(l: Layout) {
  const { enabled, pane, dock, width, height } = l;
  return JSON.stringify({ format: "otgs.layout", version: 1, enabled, pane, dock, width, height });
}
export function readLayout(raw: string): Layout | undefined {
  if (raw.length > 4096) return;
  try {
    const l = JSON.parse(raw);
    if (l?.format !== "otgs.layout" || l.version !== 1 || typeof l.enabled !== "boolean" ||
        !panes.some(p => p.id === l.pane) || !["left","right","bottom"].includes(l.dock) ||
        !Number.isFinite(l.width) || !Number.isFinite(l.height)) return;
    return { enabled: l.enabled, pane: l.pane, dock: l.dock,
      width: sizeFor(l.width,false), height: sizeFor(l.height,true) };
  } catch { return }
}

export function matchingTabs<T extends { id: string }>(ids: unknown, docs: readonly T[]) {
  if (!Array.isArray(ids)) return [];
  const available = new Map(docs.map(d => [d.id, d]));
  const result: T[] = [];
  for (const id of ids.slice(0, 32)) {
    const d = available.get(id);
    if (d) {
      result.push(d);
      available.delete(id);
    }
  }
  return result;
}
export function recentTabs(ids: string[], active?: string) {
  const keep = ids.slice(-32);
  if (active && ids.includes(active) && !keep.includes(active)) keep[0] = active;
  return keep;
}
