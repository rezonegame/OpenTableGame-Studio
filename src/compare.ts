import { analyze } from "./flow.ts";
import { stateFor, advance } from "./network.ts";
import type { Draft } from "./model.ts";
export type Experiment = {
  variable: string;
  a: number;
  b: number;
  goal: string;
  rounds: number;
  seed: number;
};
export function validExperiment(v?: Experiment) {
  const n = (x: number, min = 0, max = 9999) =>
    Number.isInteger(x) && x >= min && x <= max;
  return (
    v === undefined ||
    (!!v &&
      typeof v.variable === "string" &&
      typeof v.goal === "string" &&
      n(v.a) &&
      n(v.b) &&
      n(v.rounds, 1, 100) &&
      n(v.seed, 1))
  );
}
export function compare(d: Draft, v: Experiment) {
  if (!validExperiment(v) || !d.variables?.some((x) => x.name === v.variable))
    throw Error("请选择文档内的共享数值变量");
  if (v.a === v.b) throw Error("请为两组填写不同的数值");
  if (
    !d.items.some(
      (p) =>
        p.flow?.binding?.split(/[\s*×+-]/)[0] === v.variable &&
        !p.flow.override,
    )
  )
    throw Error("该变量尚未绑定到有效机制数量，或已被局部覆盖");
  const routes = d.routes ?? [];
  function prepare(value: number) {
    const rows = analyze({
      ...d,
      variables: d.variables!.map((x) =>
        x.name === v.variable ? { ...x, value } : x,
      ),
    }).rows;
    if (rows.some((r) => !r.valid))
      throw Error("数值 " + value + " 下存在无效库存或超出范围的机制数量");
    const i = rows.findIndex((r) => r.goals.some((g) => g.id === v.goal));
    const goal = rows[i]?.goals.find((g) => g.id === v.goal);
    if (!goal) throw Error("请选择已连接库存的目标");
    return {
      rows,
      i,
      cost: goal.flow!.amount!,
      title: goal.title,
      pool: rows[i].p.title,
      value,
    };
  }
  const a = prepare(v.a),
    b = prepare(v.b);
  const budget = Math.floor(
    200000 / (2 * v.rounds * (routes.length + a.rows.length)),
  );
  if (budget < 1) throw Error("规模过大，请减少回合数");
  const runs = routes.some((r) => r.chance > 0 && r.chance < 100)
    ? Math.min(200, budget)
    : 1;
  function measure(plan: ReturnType<typeof prepare>) {
    let count = 0,
      sum = 0,
      end = 0;
    const first = Array<number>(v.rounds + 1).fill(0);
    for (let j = 0; j < runs; j++) {
      const seed = (v.seed + Math.imul(j, 0x9e3779b9)) >>> 0;
      let state = stateFor(plan.rows, seed);
      let turn = state.stock[plan.i] >= plan.cost ? 0 : -1;
      for (let k = 1; k <= v.rounds; k++) {
        state = advance(plan.rows, routes, state);
        if (turn === -1 && state.stock[plan.i] >= plan.cost) turn = k;
      }
      if (turn >= 0) {
        count++;
        first[turn]++;
        sum += turn;
      }
      end += state.stock[plan.i];
    }
    return {
      value: plan.value,
      cost: plan.cost,
      count,
      first,
      mean: count ? sum / count : null,
      stock: end / runs,
      rate: count / runs,
    };
  }
  return {
    config: { ...v },
    title: a.title,
    pool: a.pool,
    runs,
    a: measure(a),
    b: measure(b),
  };
}
export function summary(r: ReturnType<typeof compare>) {
  const { config: v } = r;
  const lines = [
    "目标 " + r.title + " · 库存 " + r.pool,
    v.rounds + " 轮，每组 " + r.runs + " 局，起始种子 " + v.seed,
  ];
  for (const [i, t] of [r.a, r.b].entries()) {
    lines.push(
      (i ? "B" : "A") +
        " 组 · " +
        v.variable +
        " = " +
        t.value +
        "，目标需求 " +
        t.cost +
        "，达标 " +
        t.count +
        "/" +
        r.runs +
        "，首次达标平均回合 " +
        (t.mean?.toFixed(2) ?? "无") +
        "，期末平均库存 " +
        t.stock.toFixed(2),
    );
  }
  return lines.join("\n");
}
