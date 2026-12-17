import type { Draft } from "./model.ts";
import type { analyze } from "./flow.ts";
type Rows = ReturnType<typeof analyze>["rows"];
export type Trial = NonNullable<Draft["trial"]>;

// Probability of at least k successes in n independent trials.
// Build the distribution by convolution, including p=0 and p=1.
export function atLeast(n: number, p: number, k: number) {
  if (k <= 0) return 1;
  if (k > n) return 0;
  const dist = new Float64Array(n + 1);
  dist[0] = 1;
  for (let i = 1; i <= n; i++) {
    for (let j = i; j >= 1; j--) dist[j] = dist[j] * (1 - p) + dist[j - 1] * p;
    dist[0] *= 1 - p;
  }
  return Math.min(
    1,
    dist.subarray(k).reduce((s, v) => s + v, 0),
  );
}
export function estimate(rows: Rows, t: Trial) {
  const byId = new Map(rows.map((r) => [r.p.id, r]));
  let joint = 1;
  if (!t.entries.length) return null;
  for (const e of t.entries) {
    const r = byId.get(e.pool),
      target = r?.goals.find((p) => p.id === e.goal);
    if (!r?.valid || !target || r.net < 0) return null;
    const gap = target.flow!.amount! - r.start - r.net * t.rounds;
    if (gap > 0)
      joint *= e.extra
        ? atLeast(t.rounds, e.chance / 100, Math.ceil(gap / e.extra))
        : 0;
  }
  return joint;
}
