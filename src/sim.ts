import type { analyze } from "./flow.ts";
import type { Trial } from "./trial.ts";
type Rows = ReturnType<typeof analyze>["rows"];
export function inputs(rows: Rows, t: Trial) {
  const byId = new Map(rows.map((r) => [r.p.id, r]));
  return t.entries.map((e) => {
    const r = byId.get(e.pool),
      goal = r?.goals.find((g) => g.id === e.goal);
    if (!r?.valid || r.net < 0 || !goal) return null;
    return {
      ...e,
      start: r.start,
      net: r.net,
      cost: goal.flow!.amount!,
      title: r.p.title,
      goalTitle: goal.title,
    };
  });
}
export function simulate(
  data: ReturnType<typeof inputs>,
  rounds: number,
  seed: number,
) {
  if (!data.length || data.some((x) => !x) || !data.some((x) => x?.cost))
    throw Error("请选择有效库存与目标，至少一项需求大于零");
  const resources = data.map((x) => x!);
  const runs = Math.min(
    2000,
    Math.floor(1000000 / (rounds * resources.length)),
  );
  if (runs < 100) throw Error("试算规模过大，请减少回合或资源种类");
  let state = seed;
  function random() {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  }
  const trace = Array.from({ length: rounds }, () => ({
    paid: 0,
    success: 0,
    total: 0,
  }));
  let missed = 0;
  for (let i = 0; i < runs; i++) {
    const stock = resources.map((r) => r.start);
    let count = 0;
    for (const row of trace) {
      let enough = true;
      for (const [j, r] of resources.entries()) {
        stock[j] += r.net + (random() * 100 < r.chance ? r.extra : 0);
        if (stock[j] < r.cost) enough = false;
      }
      if (enough) {
        count++;
        row.paid++;
        for (const [j, r] of resources.entries()) stock[j] -= r.cost;
      } else missed++;
      row.success += Number(count > 0);
      row.total += count;
    }
  }
  return {
    runs,
    trace: trace.map((r) => ({
      paid: r.paid / runs,
      rate: r.success / runs,
      mean: r.total / runs,
    })),
    miss: missed / runs / rounds,
  };
}
