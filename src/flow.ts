import { amountOf } from "./variables.ts";
import { create, piece, roles, type Draft, type Piece } from "./model.ts";

export function forest(linked = false) {
  const d = create();
  d.title = "林场建房";
  const a = piece("林场", "note", 42, 52, "每轮开始，从供应堆领取木材。"),
    b = piece(
      "木材",
      "note",
      344,
      52,
      "把木材放在这里。未用完的木材保留到下一轮。",
    ),
    c = piece("建房", "note", 344, 276, "交回所需木材，翻面标记房屋已建成。");
  if (linked) d.variables = [{ name: "产量", value: 2 }];
  a.flow = {
    role: "income",
    amount: 2,
    ...(linked ? { binding: "产量" } : {}),
  };
  b.flow = { role: "pool", amount: 0 };
  c.flow = { role: "goal", amount: 4 };
  d.items = [a, b, c];
  d.links = [
    [a.id, b.id],
    [b.id, c.id],
  ];
  return d;
}

export function direction(a: Piece, b: Piece) {
  if (
    !a.flow ||
    !b.flow ||
    (a.flow.role === "pool") === (b.flow.role === "pool")
  )
    return 0;
  return a.flow.role === "income" ||
    b.flow.role === "drain" ||
    b.flow.role === "goal"
    ? 1
    : -1;
}
type Pool = {
  p: Piece;
  inputs: Piece[];
  spends: Piece[];
  goals: Piece[];
  valid: boolean;
};
export function analyze(d: Draft) {
  const items = d.items.map((p) =>
    p.flow?.binding ? { ...p, flow: { ...p.flow, amount: amountOf(d, p) } } : p,
  );
  const pools = new Map<string, Pool>(),
    neighbors = new Map<string, Set<Pool>>();
  const problems: { p: Piece; message: string }[] = [];
  for (const p of items)
    if (p.flow?.role === "pool")
      pools.set(p.id, {
        p,
        inputs: [],
        spends: [],
        goals: [],
        valid: p.flow.amount !== null,
      });
  function attach(id: string, pool?: Pool) {
    if (!pool) return;
    if (!neighbors.has(id)) neighbors.set(id, new Set());
    neighbors.get(id)!.add(pool);
  }
  for (const [a, b] of d.links) {
    attach(a, pools.get(b));
    attach(b, pools.get(a));
  }
  const captions = new Map<string, string>();
  for (const p of items) {
    if (!p.flow) continue;
    const { role, amount } = p.flow;
    if (amount === null)
      problems.push({
        p,
        message:
          p.flow.binding && !p.flow.override
            ? "检查公式，数量须在 0 到 9999 之间"
            : "请填写" + roles[role],
      });
    if (role === "pool") {
      captions.set(p.id, "初始库存 " + (amount ?? "？"));
      continue;
    }
    const group = neighbors.get(p.id);
    if (group?.size !== 1) {
      problems.push({
        p,
        message: group ? "连接了多个库存，请拆分" : "请连接一个库存",
      });
      group?.forEach((row) => (row.valid = false));
      continue;
    }
    const row = [...group][0];
    if (amount === null) row.valid = false;
    row[
      role === "income" ? "inputs" : role === "drain" ? "spends" : "goals"
    ].push(p);
    captions.set(
      p.id,
      roles[role] + " " + (amount ?? "？") + " 份" + (row.p.title || "资源"),
    );
  }
  function sum(ps: Piece[]) {
    return ps.reduce((s, p) => s + (p.flow!.amount ?? 0), 0);
  }
  const rows = [...pools.values()].map((row) => {
    const income = sum(row.inputs),
      expense = sum(row.spends),
      net = income - expense,
      start = row.p.flow!.amount ?? 0;
    return {
      ...row,
      income,
      expense,
      net,
      start,
      targets: row.goals.map((p) => {
        const gap = (p.flow!.amount ?? 0) - start;
        return {
          p,
          turn: !row.valid
            ? null
            : gap <= 0
              ? 0
              : net > 0
                ? Math.ceil(gap / net)
                : Infinity,
        };
      }),
    };
  });
  return { rows, problems, captions };
}

export function prototypeCards(d: Draft, notes: Piece[]) {
  const { captions, problems } = analyze(d);
  const broken = new Set(problems.map((e) => e.p.id));
  const top = d.items.reduce((m, p) => Math.max(m, p.y + 212), 0);
  return notes.map((p, i) => {
    if (p.kind !== "note" || broken.has(p.id))
      throw Error("请先检查「" + p.title + "」的机制设置");
    const card = piece(
      p.title,
      "card",
      40 + 250 * (i % 3),
      top + 180 * Math.floor(i / 3),
      [captions.get(p.id), p.text].filter(Boolean).join("\n"),
    );
    card.sourceId = p.id;
    card.baseline = { title: card.title, text: card.text };
    card.price = p.price;
    return card;
  });
}

export function bridge() {
  const d = create();
  d.title = "河谷造桥";
  d.items = [];
  d.trial = { rounds: 1, entries: [] };
  for (const [i, material] of ["木材", "石料"].entries()) {
    const x = 40 + i * 300;
    const a = piece(
      i ? "采石场" : "伐木场",
      "note",
      x,
      60,
      "每轮独立掷一枚硬币，正面额外获得一份。",
    );
    const b = piece(material, "note", x, 274, "保留到下一轮。");
    const c = piece(
      i ? "桥墩" : "桥面",
      "note",
      x,
      488,
      "两项同时备齐时完成桥梁。",
    );
    a.flow = { role: "income", amount: 1 };
    b.flow = { role: "pool", amount: 0 };
    c.flow = { role: "goal", amount: 2 };
    for (const p of [a, b, c]) {
      p.area = material + "供应";
      p.layer = p === c ? "工程" : "生产";
    }
    d.items.push(a, b, c);
    d.links.push([a.id, b.id], [b.id, c.id]);
    d.trial.entries.push({ pool: b.id, goal: c.id, chance: 50, extra: 1 });
  }
  d.rules =
    "# 河谷造桥\n\n各资源每轮固定获得 1 份，再分别抛硬币，正面多得 1 份。木材、石料各满 2 份即可造桥。第一轮掷出两个正面的概率为 25%，最迟第二轮造桥。";
  return d;
}

export function workshop() {
  const d = create();
  d.title = "陶器工坊";
  const clay = piece("陶土", "note", 385, 55, "满 3 份可开窑，消耗 2 份。");
  const pot = piece(
    "陶器",
    "note",
    385,
    330,
    "开窑成功得到 2 件，失败得到 1 件。",
  );
  const coins = piece(
    "钱袋",
    "note",
    40,
    330,
    "卖出 1 件陶器，获得 3 枚金币。",
  );
  const field = piece("采土场", "note", 40, 55, "每轮提供 {采土量} 份陶土。");
  const goal = piece("扩建", "note", 40, 590, "存够 6 枚金币。");
  d.variables = [{ name: "采土量", value: 2 }];
  field.flow = { role: "income", amount: 2, binding: "采土量" };
  clay.flow = { role: "pool", amount: 0 };
  pot.flow = { role: "pool", amount: 0 };
  coins.flow = { role: "pool", amount: 0 };
  goal.flow = { role: "goal", amount: 6 };
  d.items = [clay, pot, coins, field, goal];
  d.links = [
    [field.id, clay.id],
    [clay.id, pot.id],
    [pot.id, coins.id],
    [coins.id, goal.id],
  ];
  d.routes = [
    {
      from: clay.id,
      to: pot.id,
      cost: 2,
      gain: 2,
      threshold: 3,
      chance: 65,
      miss: 1,
      name: "开窑",
    },
    {
      from: pot.id,
      to: coins.id,
      cost: 1,
      gain: 3,
      threshold: 1,
      chance: 100,
      miss: 0,
      name: "出售",
    },
  ];
  d.rules =
    "# 陶器工坊\n\n每轮采集 {采土量} 份陶土。按开窑、出售的顺序各尝试一次。陶土不少于 3 份时支付 2 份，掷 1–100，点数不超过 65 得 2 件陶器，否则得 1 件。每轮最多卖 1 件旧陶器换 3 枚金币。新产出下轮才可使用。攒够 6 枚金币即可扩建。";
  return d;
}
