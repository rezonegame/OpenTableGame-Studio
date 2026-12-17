import { create, piece } from "./model.ts";
import { resource, move, phase } from "./engine.ts";

export function beacons() {
  const d = create(11);
  d.title = "雾海灯塔";
  d.setup!.profiles[0].name = "双人值守";
  d.setup!.profiles[1].name = "四人换班";
  const light = resource("灯火", 14),
    fuel = resource("燃料", 2),
    points = resource("航迹", 0, 1);
  light.shared = true;
  light.limit = 20;
  fuel.limit = 6;
  const night = phase("入夜"),
    plan = phase("调度"),
    sail = phase("领航");
  night.once = true;
  night.required = true;
  night.moves = [move("消耗灯油", [{ id: light.id, delta: -2, min: 0 }])];
  const deck = "值守牌";
  const rows = [
    ["点灯", "支付 1 燃料，灯火 +3，航迹 +1。", 5],
    ["引航", "支付 1 燃料，航迹 +3。", 5],
    ["添油", "获得 2 燃料。", 4],
    ["救援", "灯火 +1，航迹 +2。", 2],
  ] as const;
  d.items = rows.map(([name, text, n], i) => ({
    ...piece(name, "card", 60 + i * 240, 100, text),
    pile: deck,
    n,
  }));
  const fx = (id: string, delta: number) => ({ id, delta, min: 0 });
  const effects = [
    [fx(fuel.id, -1), fx(light.id, 3), fx(points.id, 1)],
    [fx(fuel.id, -1), fx(points.id, 3)],
    [fx(fuel.id, 2)],
    [fx(light.id, 1), fx(points.id, 2)],
  ];
  plan.moves = d.items.map((p, i) => ({
    ...move(p.title, effects[i]),
    play: p.id,
    draw: deck,
  }));
  plan.moves.push(move("留守补给", [fx(fuel.id, 1)]));
  sail.moves = [
    move("近岸护送", [fx(fuel.id, -1), fx(points.id, 1)]),
    move("远航", [fx(light.id, -1), fx(fuel.id, -2), fx(points.id, 4)]),
  ];
  d.sequence = {
    rounds: 6,
    rotate: true,
    goal: 0,
    resources: [light, fuel, points],
    phases: [night, plan, sail],
    hand: { pile: deck, start: 3, limit: 3 },
    recycle: [deck],
    floors: [
      { id: light.id, min: 2, immediate: true },
      { id: light.id, min: 4, immediate: false },
    ],
  };
  d.rules =
    "# 雾海灯塔\n\n六夜内为商船领航。所有人共用一座灯塔，用标记记录个人燃料与航迹。若灯火过低，所有人共同失败。\n\n值守牌 · [[牌库:值守牌]]\n\n调度时出一张牌并补一张，也可留守补给或跳过。领航时权衡个人航迹与公共灯火。\n\n[[流程]]";
  return d;
}
