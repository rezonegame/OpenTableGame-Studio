export const tools = [
  "构思画板",
  "卡牌设计",
  "规则书",
  "设计实验室",
  "制作清单",
  "试玩记录",
] as const;
export type Piece = {
  id: string;
  title: string;
  text: string;
  n: number;
  x: number;
  y: number;
  kind: "note" | "card";
  price: number | null;
};
export type Draft = {
  id: string;
  version: 1;
  title: string;
  date: number;
  tool: number;
  coins: number;
  price: number;
  items: Piece[];
  links: string[][];
  rules: string;
  playDraft?: string;
  plays: { date: number; text: string; price: number }[];
  made: Record<string, { key: string; n: number }>;
};
export function piece(
  title: string,
  kind: Piece["kind"] = "note",
  x = 100,
  y = 100,
  text = "",
): Piece {
  return {
    id: crypto.randomUUID(),
    title,
    text,
    n: 1,
    x,
    y,
    kind,
    price: null,
  };
}
export function create(tool = 0, demo = false): Draft {
  const items = demo
    ? [
        piece("林场", "note", 80, 70, "每回合获得 2 份木材"),
        piece(
          "木材商人",
          "card",
          390,
          140,
          "支付 {价格} 枚金币，获得 1 份木材。",
        ),
        piece("港口", "card", 100, 360, "交付 4 份木材，获得 1 张订单。"),
      ]
    : [piece(tool === 1 ? "新卡牌" : "新想法", tool === 1 ? "card" : "note")];
  return {
    id: crypto.randomUUID(),
    version: 1,
    title: demo ? "雾港集市" : "未命名 · " + tools[tool],
    date: Date.now(),
    tool,
    coins: 6,
    price: 2,
    items,
    links: demo
      ? [
          [items[0].id, items[1].id],
          [items[1].id, items[2].id],
        ]
      : [],
    rules: demo
      ? "# 雾港集市\n\n每人起始 6 枚金币。\n\n## 交易\n\n支付 {价格} 枚金币，获得 1 份木材。交付 4 份木材即可完成一张订单。"
      : "",
    plays: [],
    made: {},
  };
}
export const resolved = (d: Draft, p?: Piece) =>
  (p ? p.text : d.rules).replaceAll("{价格}", String(p?.price ?? d.price));
export function manifest(d: Draft) {
  return d.items
    .filter((p) => p.kind === "card")
    .map((p) => {
      const key = JSON.stringify([p.title, resolved(d, p)]),
        old = d.made[p.id];
      return { p, key, n: old?.key === key ? Math.max(0, p.n - old.n) : p.n };
    });
}
export function imported(data: string): Draft {
  const d = JSON.parse(data),
    num = (v: any) => Number.isSafeInteger(v) && v > 0 && v <= 9999;
  if (
    !d ||
    (d.playDraft !== undefined && typeof d.playDraft !== "string") ||
    d.version !== 1 ||
    typeof d.title !== "string" ||
    typeof d.rules !== "string" ||
    !num(d.price) ||
    !num(d.coins) ||
    !Number.isInteger(d.tool) ||
    !tools[d.tool] ||
    !Array.isArray(d.items) ||
    !Array.isArray(d.links) ||
    !Array.isArray(d.plays) ||
    !d.plays.every(
      (p: any) =>
        p &&
        typeof p.text === "string" &&
        typeof p.date === "number" &&
        num(p.price),
    )
  )
    throw Error("无法读取此文档");
  const ids = new Set();
  for (const p of d.items) {
    if (
      !p ||
      typeof p.id !== "string" ||
      ids.has(p.id) ||
      !["card", "note"].includes(p.kind) ||
      typeof p.title !== "string" ||
      typeof p.text !== "string" ||
      !num(p.n) ||
      p.n > 99 ||
      !Number.isFinite(p.x) ||
      !Number.isFinite(p.y) ||
      !(p.price === null || num(p.price))
    )
      throw Error("无效配件");
    ids.add(p.id);
  }
  if (
    !d.links.every(
      (l: any) =>
        Array.isArray(l) && l.length === 2 && l.every((id: any) => ids.has(id)),
    )
  )
    throw Error("无效连线");
  return { ...d, id: crypto.randomUUID(), date: Date.now(), made: {} };
}
