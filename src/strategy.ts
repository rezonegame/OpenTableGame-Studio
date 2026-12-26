import type { Scenario } from "./engine.ts";

// A strategy is a portable preference, never a script or a reference to draft IDs.
export type Strategy = {
  name: string;
  preset: "score" | "reserve" | "risk" | "random" | "priority";
  points: number;
  reserve: number;
  risk: number;
  bid: number;
  action?: string;
  resource?: string;
};

export function strategies(): Strategy[] {
  return [
    { name: "抢分优先", preset: "score", points: 10, reserve: 0, risk: 5, bid: 6 },
    { name: "稳健囤积", preset: "reserve", points: 4, reserve: 8, risk: 1, bid: 2 },
    { name: "冒险探索", preset: "risk", points: 6, reserve: 0, risk: 10, bid: 9 },
    { name: "随机合法", preset: "random", points: 0, reserve: 0, risk: 5, bid: 0 },
    { name: "按序执行", preset: "priority", points: 0, reserve: 0, risk: 5, bid: 0 },
  ];
}

const fields = ["name", "preset", "points", "reserve", "risk", "bid", "action", "resource"];
const presets = strategies().map(s => s.preset);
const weight = (n: number) => Number.isInteger(n) && n >= 0 && n <= 10;
const optional = (v: unknown) => v === undefined || (typeof v === "string" && v.length <= 1000);

export function validStrategy(x: unknown): x is Strategy {
  if (!x || typeof x !== "object" || Array.isArray(x)) return false;
  const s = x as Strategy;
  return Object.keys(x).every(k => fields.includes(k))
    && typeof s.name === "string" && !!s.name.trim() && s.name.length <= 64
    && presets.includes(s.preset) && weight(s.points) && weight(s.reserve)
    && weight(s.risk) && weight(s.bid) && optional(s.action) && optional(s.resource);
}

type Rules = Pick<Scenario, "phases" | "resources" | "players">;

export function strategyIssues(c: Rules, s: Strategy): string[] {
  if (!validStrategy(s)) return ["请检查策略名称、类型和 0 至 10 的整数权重。"];
  const problems: string[] = [];
  function check(kind: string, name: string, count: number) {
    if (!count) problems.push("找不到" + kind + "「" + name + "」，请重新选择或取消偏好。");
    if (count > 1) problems.push(kind + "「" + name + "」重名，请先区分名称或取消偏好。");
  }
  const action = s.action?.trim(), resource = s.resource?.trim();
  if (action) {
    let count = 0;
    for (const phase of c.phases) if (!phase.bid)
      for (const move of phase.moves) if (move.name.trim() === action) count++;
    check("行动", action, count);
  }
  if (resource)
    check("资源", resource, c.resources.filter(r => r.name.trim() === resource).length);
  return problems;
}

export type Decision = {
  step: number;
  round: number;
  phase: number;
  actor: number;
  choice: number;
  strategy: string;
  reason: string;
  options: { action: number; score: number; reason: string }[];
};

// One local stream per seat. Drawing cards or changing another seat's policy
// cannot consume this stream. Changing seat count does not shift P1's stream.
function stream(seed: number, seat: number) {
  // A whole game has at most 4096 steps. Give each seat its own block.
  let state = (Math.imul(seed, 0x9e3779b9) + seat * 4096) >>> 0;
  return () => {
    // Mix the counter instead of advancing the draw pile's LCG twice.
    state = (state + 1) >>> 0;
    let x = Math.imul(state ^ (state >>> 16), 0x85ebca6b);
    x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35);
    return ((x ^ (x >>> 16)) >>> 0) / 4294967296;
  };
}

// The chooser has no access to opponents' hands, pending bids or the draw pile.
// read() supplies just the acting player's stock and public shared resources.
export function makeChooser(
  rules: Rules,
  seats: readonly Strategy[],
  seed: number,
  indexes: ReadonlyMap<string, number>,
  triggers: ReadonlyMap<string, NonNullable<Scenario["triggers"]>>,
  read: (resource: number) => number,
  explain?: (d: Decision) => void,
) {
  if (seats.length !== rules.players) throw Error("请为每个座位选择一种策略。");
  const players = Array.from(seats, (s, seat) => {
    const issue = strategyIssues(rules, s)[0];
    if (issue) throw Error("玩家 " + (seat + 1) + " · " + issue);
    return { ...s, action: s.action?.trim(), resource: s.resource?.trim(), next: stream(seed, seat) };
  });
  // Reuse scratch space between turns. Detailed traces are opt-in.
  const deltas = Array<number>(rules.resources.length).fill(0);
  const touched: number[] = [], best: number[] = [];
  function add(i: number, delta: number) {
    if (!deltas[i] && !touched.includes(i)) touched.push(i);
    deltas[i] += delta;
  }
  return (step: number, round: number, phase: number, actor: number, allowed: readonly number[]) => {
    const s = players[actor], p = rules.phases[phase];
    const roll = s.next();
    const options: Decision["options"] | undefined = explain ? [] : undefined;
    let choice = -1, reason = "";
    if (!allowed.length) {
      reason = "没有合法行动，本次只能跳过。";
    } else if (s.preset === "random" || s.preset === "priority") {
      const random = s.preset === "random";
      choice = allowed[random ? Math.floor(roll * allowed.length) : 0];
      if (options) {
        reason = random ? "从 " + allowed.length + " 个合法选项中等概率抽取。" : "依照阶段顺序，执行首个合法选项。";
        for (const action of allowed)
          options.push({ action, score: 0, reason: random ? "等概率" : "按编排顺序" });
      }
    } else if (p.bid) {
      // The engine enumerates bids in ascending order from zero.
      const max = allowed[allowed.length - 1];
      choice = Math.round(max * s.bid / 10);
      if (options) {
        reason = "可出 0 至 " + max + "，按 " + s.bid * 10 + "% 取整出价 " + choice + "。";
        for (const action of allowed) {
          const gap = Math.abs(action - choice);
          options.push({ action, score: 0 - gap, reason: gap ? "偏离目标 " + gap : "符合目标出价" });
        }
      }
    } else {
      let top = -Infinity;
      best.length = 0;
      for (const action of allowed) {
        const m = p.moves[action];
        for (const e of m.effects) add(indexes.get(e.id)!, e.delta);
        // Unlike a blind draw, the effect of playing one's own card is known.
        if (m.play) for (const t of triggers.get(m.play) ?? []) {
          const i = indexes.get(t.id)!, start = read(i) + deltas[i];
          const cap = rules.resources[i].limit || Infinity;
          add(i, Math.max(0, Math.min(cap, start + t.delta)) - start);
        }
        let points = 0, stock = 0, exposure = m.draw ? 1 : 0;
        for (const i of touched) {
          const r = rules.resources[i], delta = deltas[i];
          points += r.weight * delta;
          if (s.resource ? s.resource === r.name.trim() : !r.weight) stock += delta;
          if (delta < 0 && read(i) + delta === 0) exposure++;
          deltas[i] = 0;
        }
        touched.length = 0;
        const preference = s.action && s.action === m.name.trim() ? 20 : 0;
        const score = points * s.points + stock * s.reserve + exposure * (s.risk - 5) + preference;
        if (score > top) {
          top = score;
          best.length = 0;
        }
        if (score === top) best.push(action);
        if (options) options.push({
          action, score,
          reason: "得分 " + points + "×" + s.points + " · 储备 " + stock + "×" + s.reserve +
            " · 风险 " + exposure + "×" + (s.risk - 5) + (preference ? " · 偏好 +20" : ""),
        });
      }
      choice = best[Math.floor(roll * best.length)];
      if (options) {
        const why = allowed.length === 1 ? "唯一合法行动" :
          best.length === 1 ? "偏好值最高" : best.length + " 项并列，按座位随机序列择一";
        reason = why + " · " + options.find(v => v.action === choice)!.reason;
      }
    }
    if (explain && options)
      explain({ step, round, phase, actor, choice, strategy: s.name, reason, options });
    return choice;
  };
}
