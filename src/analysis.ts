import type { Draft } from "./model.ts";
export function dice(sides: number, count: number, threshold: number) {
  if (
    !Number.isInteger(sides) ||
    sides < 2 ||
    sides > 100 ||
    !Number.isInteger(count) ||
    count < 1 ||
    count > 20
  )
    throw Error("骰子参数超出范围");
  let dist = [1];
  for (let i = 0; i < count; i++) {
    const out = Array(dist.length + sides).fill(0);
    for (let j = 0; j < dist.length; j++)
      for (let k = 1; k <= sides; k++) out[j + k] += dist[j] / sides;
    dist = out;
  }
  return {
    dist,
    chance: dist.slice(Math.max(0, threshold)).reduce((a, b) => a + b, 0),
    mean: (count * (sides + 1)) / 2,
  };
}
export function hand(deck: number, target: number, n: number, hits: number) {
  if (
    ![deck, target, n, hits].every((v) => Number.isInteger(v) && v >= 0) ||
    target > deck ||
    n > deck ||
    n > 200 ||
    !deck
  )
    return undefined;
  let p = [1];
  for (let i = 0; i < n; i++) {
    const next = Array(i + 2).fill(0);
    for (let k = 0; k <= i; k++)
      if (p[k] > 0) {
        const hit = (target - k) / (deck - i);
        next[k + 1] += p[k] * hit;
        next[k] += p[k] * (1 - hit);
      }
    p = next;
  }
  return p.slice(hits).reduce((a, b) => a + b, 0);
}
export function routes(d: Draft, start: string, end: string) {
  const graph = new Map(d.items.map((p) => [p.id, [] as string[]]));
  for (const [a, b] of d.links) graph.get(a)?.push(b);
  const q = [start],
    steps = new Map([[start, 0]]);
  let cycle = false;
  for (const u of q)
    for (const v of graph.get(u) ?? []) {
      if (v === start) cycle = true;
      if (steps.has(v)) continue;
      steps.set(v, steps.get(u)! + 1);
      q.push(v);
    }
  return {
    distance: steps.get(end),
    cycle,
    dead: q.filter((v) => !graph.get(v)?.length && v !== end),
    unreachable: d.items.length - q.length,
  };
}
