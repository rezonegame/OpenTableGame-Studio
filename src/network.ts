import type { Draft } from "./model.ts";
import type { analyze } from "./flow.ts";
export type Route = {
  from: string;
  to: string;
  cost: number;
  gain: number;
  threshold: number;
  chance: number;
  miss: number;
  name: string;
};
export type Stroke = {
  color: string;
  size: number;
  points: [number, number][];
};
export const inks = ["#1d7162", "#bb502e", "#6555ae", "#314066"];
export const maxStrokes = 1500,
  maxPoints = 4096;
const integer = (n: number, min = 0, max = 9999) =>
  Number.isInteger(n) && n >= min && n <= max;
export function connected(a: string, b: string) {
  return JSON.stringify(a < b ? [a, b] : [b, a]);
}
export function validNetwork(d: Draft) {
  if (d.debugSeed !== undefined && !integer(d.debugSeed, 1)) return false;
  if (
    d.ink !== undefined &&
    (!Array.isArray(d.ink) ||
      d.ink.length > maxStrokes ||
      !d.ink.every(
        (s) =>
          s &&
          inks.includes(s.color) &&
          integer(s.size, 1, 12) &&
          Array.isArray(s.points) &&
          s.points.length >= 2 &&
          s.points.length <= maxPoints &&
          s.points.every(
            (q) =>
              Array.isArray(q) &&
              q.length === 2 &&
              q.every((n) => Number.isFinite(n) && Math.abs(n) <= 1e8),
          ),
      ))
  )
    return false;
  if (d.routes === undefined) return true;
  if (!Array.isArray(d.routes)) return false;
  const pools = new Set(
    d.items.filter((p) => p.flow?.role === "pool").map((p) => p.id),
  );
  const edges = new Set(d.links.map(([a, b]) => connected(a, b)));
  return d.routes.every(
    (r) =>
      r &&
      r.from !== r.to &&
      pools.has(r.from) &&
      pools.has(r.to) &&
      edges.delete(connected(r.from, r.to)) &&
      typeof r.name === "string" &&
      r.name.length <= 40 &&
      integer(r.cost, 1) &&
      integer(r.gain, 1) &&
      integer(r.threshold) &&
      integer(r.chance, 0, 100) &&
      integer(r.miss),
  );
}
export function prune(d: Draft, id: string) {
  if (d.routes) d.routes = d.routes.filter((r) => r.from !== id && r.to !== id);
}
export function route(from: string, to: string): Route {
  return {
    from,
    to,
    name: "",
    cost: 1,
    gain: 1,
    threshold: 0,
    chance: 100,
    miss: 0,
  };
}
export function available(d: Draft) {
  const pools = new Map(
    d.items.filter((p) => p.flow?.role === "pool").map((p) => [p.id, p]),
  );
  const used = new Set(d.routes?.map((r) => connected(r.from, r.to)));
  return d.links.flatMap(([a, b]) => {
    const s = pools.get(a),
      t = pools.get(b),
      k = connected(a, b);
    if (!s || !t || s === t || used.has(k)) return [];
    used.add(k);
    return [{ s, t }];
  });
}
type Rows = ReturnType<typeof analyze>["rows"];
export function stateFor(rows: Rows, seed: number) {
  return { round: 0, seed, stock: rows.map((r) => r.start) };
}
export function advance(
  rows: Rows,
  routes: Route[],
  previous: ReturnType<typeof stateFor>,
) {
  if (rows.some((r) => !r.valid)) throw Error("请先修正库存的机制设置");
  const ids = new Map(rows.map((r, i) => [r.p.id, i]));
  let seed = previous.seed;
  const available = rows.map((r, i) => previous.stock[i] + r.income);
  const shortage = rows.map((r, i) => Math.max(0, r.expense - available[i]));
  const stock = rows.map((r, i) => Math.max(0, available[i] - r.expense));
  const added = rows.map(() => 0);
  const events = routes.map((r) => {
    const a = ids.get(r.from),
      b = ids.get(r.to);
    if (a === undefined || b === undefined || a === b)
      throw Error("请检查转移连线");
    const need = Math.max(r.threshold, r.cost);
    if (stock[a] < need)
      return {
        roll: 0,
        spent: 0,
        gain: 0,
        status: "未触发",
        lack: need - stock[a],
      };
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const roll = 1 + Math.floor((seed * 100) / 4294967296),
      ok = roll <= r.chance;
    const gain = ok ? r.gain : r.miss,
      spent = gain ? r.cost : 0;
    stock[a] -= spent;
    added[b] += gain;
    return {
      roll,
      spent,
      gain,
      status: ok ? "成功" : gain ? "备用产出" : "未命中",
      lack: 0,
    };
  });
  return {
    seed,
    round: previous.round + 1,
    stock: stock.map((v, i) => v + added[i]),
    events,
    shortage,
    added,
  };
}
