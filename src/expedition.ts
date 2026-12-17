import { create, piece } from "./model.ts";
import { resource, move, phase, type Effect } from "./engine.ts";
import { supply } from "./setup.ts";
import { blank, tile } from "./atlas.ts";
export function expedition() {
  const d = create(11);
  d.title = "雪线远征";
  const set = d.setup!;
  set.profiles[0].name = "双人竞速";
  set.profiles[1].name = "四人远征";
  const food = resource("补给", 12),
    camp = resource("帐篷", 1),
    height = resource("海拔", 0, 1),
    coin = resource("金币");
  food.shared = true;
  food.limit = 18;
  camp.limit = 3;
  coin.coins = true;
  const e = (id: string, delta: number, min = 0): Effect => ({
    id,
    delta,
    min,
  });
  const weather = phase("天气"),
    pack = phase("整备"),
    climb = phase("登山");
  weather.once = true;
  weather.moves = [
    { ...move("勘察天气", [e(food.id, -1)]), draw: "天气", amount: 1 },
  ];
  pack.moves = [
    move("采购帐篷", [{ ...e(coin.id, -1), price: true }, e(camp.id, 1)]),
    move("运输补给", [e(food.id, 3), e(coin.id, 1)]),
  ];
  climb.moves = [
    {
      ...move("冲顶", [e(food.id, -2), e(camp.id, -1), e(height.id, 3)]),
      draw: "路标",
      amount: 1,
    },
    move("沿山脊前进", [e(food.id, -1), e(height.id, 1)]),
    move("扎营", [e(camp.id, 1)]),
  ];
  d.sequence = {
    rounds: 5,
    goal: 9,
    rotate: true,
    resources: [coin, food, camp, height],
    phases: [weather, pack, climb],
  };
  const cards = [
    ["晴空", "日照穿过云海。", "天气", 3],
    ["风雪", "山脊被白雾覆盖。", "天气", 2],
    ["冰川", "记录一道冰裂缝。", "路标", 6],
    ["石塔", "记录一处石塔。", "路标", 6],
    ["松林", "记录一片松林。", "路标", 8],
  ] as const;
  d.items = cards.map(([title, text, pile, n], i) => ({
    ...piece(
      title,
      "card",
      60 + (i % 3) * 255,
      310 + Math.floor(i / 3) * 200,
      text,
    ),
    pile,
    n,
  }));
  for (const [i, v] of d.sequence.phases.entries()) {
    const note = piece(
      v.name,
      "note",
      60 + i * 255,
      68,
      v.moves.map((m) => m.name).join(" / "),
    );
    note.category = "阶段";
    if (i) d.links.push([d.items.at(-1)!.id, note.id]);
    d.items.push(note);
  }
  set.supplies.push(
    { ...supply("补给"), per: 0, extra: 18, print: true },
    { ...supply("帐篷"), per: 3, print: true },
  );
  for (const p of set.profiles)
    if (p.players === 2)
      for (const v of d.items.filter((p) => p.pile === "路标"))
        p.cards[v.id] = v.n / 2;
  d.atlas = blank();
  d.atlas.grids = { square: { rows: 1, cols: 12, size: 15 } };
  d.atlas.square = Array.from({ length: 12 }, (_, i) => {
    const t = tile("square");
    t.n = 0;
    t.title = String(i);
    d.atlas!.tiles.push(t);
    return t.id;
  });
  d.rules =
    "# 雪线远征\n\n将每位玩家的自备棋子放在海拔 0 处。准备 12 份公共补给，另外 6 份放在供应区。玩家 1 先行。天气和路标分别洗混，翻开后公开记录旅程，无额外效果。\n\n## 牌堆\n\n天气 · [[牌库:天气]]\n\n路标 · [[牌库:路标]]\n\n[[流程]]";
  return d;
}
