import type { Draft, Piece } from "./model.ts";
import { cardCount, currentSetup, startCoins } from "./setup.ts";

export const pileName = (p: Piece) => p.pile?.trim() || "主牌堆";
export function stacks(d: Draft) {
  const c = currentSetup(d),
    result = new Map<string, { p: Piece; total: number }[]>();
  for (const p of d.items)
    if (p.kind === "card") {
      const key = pileName(p);
      if (!result.has(key)) result.set(key, []);
      result.get(key)!.push({ p, total: c ? cardCount(p, c) : p.n });
    }
  return result;
}
export type Resource = {
  id: string;
  name: string;
  start: number;
  coins: boolean;
  shared: boolean;
  weight: number;
  limit: number;
};
export type Effect = {
  id: string;
  min: number;
  delta: number;
  price?: boolean;
};
export type Move = {
  name: string;
  effects: Effect[];
  draw: string;
  amount: number;
};
export type Phase = { name: string; once: boolean; moves: Move[] };
export type Sequence = {
  rounds: number;
  rotate: boolean;
  goal: number;
  resources: Resource[];
  phases: Phase[];
  run?: { key: string; seed: number; choices: number[] };
};
export function resource(name = "新资源", start = 0, weight = 0): Resource {
  return {
    id: crypto.randomUUID(),
    name,
    start,
    coins: false,
    shared: false,
    weight,
    limit: 0,
  };
}
export function move(name = "新行动", effects: Effect[] = []): Move {
  return { name, effects, draw: "", amount: 1 };
}
export function phase(name = "新阶段"): Phase {
  return { name, once: false, moves: [] };
}
export function sequence(): Sequence {
  const cash = resource("金币"),
    goods = resource("货物"),
    points = resource("声望", 0, 1);
  cash.coins = true;
  const market = phase("行动"),
    settle = phase("交付");
  market.moves = [
    move("进货", [
      { id: cash.id, min: 0, delta: -1, price: true },
      { id: goods.id, min: 0, delta: 1 },
    ]),
    move("筹资", [{ id: cash.id, min: 0, delta: 2 }]),
  ];
  settle.moves = [
    move("交货", [
      { id: goods.id, min: 0, delta: -1 },
      { id: points.id, min: 0, delta: 2 },
    ]),
  ];
  return {
    rounds: 4,
    goal: 0,
    rotate: true,
    resources: [cash, goods, points],
    phases: [market, settle],
  };
}
const int = (x: number, max = 9999, min = 0) =>
  Number.isSafeInteger(x) && x >= min && x <= max;
const str = (v: unknown) => typeof v === "string";
const flag = (v: unknown) => typeof v === "boolean";
function list<T>(a: T[], limit: number, test: (x: T) => boolean) {
  return (
    Array.isArray(a) &&
    a.length <= limit &&
    a.every((x) => x != null && test(x))
  );
}
export function validSequence(s?: Sequence) {
  if (s === undefined) return true;
  const r = s?.run;
  return (
    !!s &&
    int(s.rounds, 99, 1) &&
    int(s.goal) &&
    flag(s.rotate) &&
    list(
      s.resources,
      32,
      (v) =>
        str(v.id) &&
        !!v.id &&
        str(v.name) &&
        int(v.start) &&
        int(v.limit) &&
        int(v.weight, 999, -999) &&
        flag(v.coins) &&
        flag(v.shared),
    ) &&
    new Set(s.resources.map((v) => v.id)).size === s.resources.length &&
    list(
      s.phases,
      32,
      (p) =>
        str(p.name) &&
        flag(p.once) &&
        list(
          p.moves,
          32,
          (m) =>
            str(m.name) &&
            str(m.draw) &&
            int(m.amount, 20, 1) &&
            list(
              m.effects,
              32,
              (e) =>
                str(e.id) &&
                int(e.min) &&
                int(e.delta, 9999, -9999) &&
                (e.price === undefined || flag(e.price)),
            ),
        ),
    ) &&
    (r === undefined ||
      (!!r &&
        str(r.key) &&
        int(r.seed, 999999, 1) &&
        list(r.choices, 4096, (n) => int(n, 31, -1))))
  );
}
export function scenario(d: Draft, s: Sequence) {
  const used = new Set(
    s.phases.flatMap((p) => p.moves.map((m) => m.draw)).filter(Boolean),
  );
  const piles = [...stacks(d)]
    .filter(([name]) => used.has(name))
    .map(([name, rows]) => ({
      name,
      cards: rows
        .filter((v) => v.total)
        .map((v) => ({ name: v.p.title, n: v.total, id: v.p.id })),
    }));
  return {
    players: currentSetup(d)?.players ?? 2,
    profile: currentSetup(d)?.name ?? "默认",
    rounds: s.rounds,
    goal: s.goal,
    rotate: s.rotate,
    resources: s.resources.map((v) => ({
      ...v,
      start: v.coins ? startCoins(d) : v.start,
    })),
    phases: s.phases.map((p) => ({
      ...p,
      moves: p.moves.map((m) => ({
        ...m,
        effects: m.effects.map((e) => ({
          ...e,
          delta: e.price ? -d.price : e.delta,
        })),
      })),
    })),
    piles,
  };
}
export type Scenario = ReturnType<typeof scenario>;
export function concerns(c: Scenario) {
  const errors = new Set<string>();
  if (!c.phases.length) errors.add("请先添加阶段");
  for (const v of c.resources) {
    if (
      !v.name.trim() ||
      c.resources.some((w) => v !== w && w.name.trim() === v.name.trim())
    )
      errors.add("资源名不能为空或重复");
    if (v.limit && v.start > v.limit) errors.add(v.name + " 开局超过上限");
  }
  for (const p of c.phases) {
    if (!p.name.trim()) errors.add("请填写阶段名");
    for (const m of p.moves) {
      if (!m.name.trim()) errors.add(p.name + " 有未命名行动");
      if (new Set(m.effects.map((e) => e.id)).size !== m.effects.length)
        errors.add(m.name + " 重复使用同一资源，请合并变化量");
      for (const e of m.effects)
        if (!c.resources.some((v) => v.id === e.id))
          errors.add(m.name + " 缺少资源");
      if (
        m.draw &&
        (c.piles
          .find((v) => v.name === m.draw)
          ?.cards.reduce((n, t) => n + t.n, 0) ?? 0) < m.amount
      )
        errors.add(m.name + " 所需牌堆不足或缺失 · " + m.draw);
    }
  }
  return [...errors];
}
export function effectText(c: Scenario, m: Move) {
  return (
    [
      ...m.effects.map(
        (e) =>
          (c.resources.find((r) => r.id === e.id)?.name ?? "缺失资源") +
          (e.min ? " ≥ " + e.min : "") +
          (e.delta ? " " + (e.delta > 0 ? "+" : "") + e.delta : ""),
      ),
      m.draw ? "抽取 " + m.draw + " × " + m.amount : "",
    ]
      .filter(Boolean)
      .join("，") || "无数值变化"
  );
}
export function instructions(c: Scenario) {
  return [
    "## 回合流程",
    c.players +
      " 人 · " +
      c.rounds +
      " 轮 · " +
      (c.rotate ? "每轮顺移起始玩家" : "起始玩家固定") +
      "。每次选择一项行动或跳过，资源不能为负或超过上限。抽牌不放回。",
    ...c.resources.map(
      (v) =>
        "- " +
        v.name +
        " · " +
        (v.shared ? "全桌共享" : "每人") +
        "初始 " +
        v.start +
        (v.limit ? "，上限 " + v.limit : "") +
        (v.weight ? "，每单位 " + v.weight + " 分" : ""),
    ),
    ...c.phases.flatMap((p, i) => [
      "### " +
        (i + 1) +
        "　" +
        p.name +
        "（" +
        (p.once ? "起始玩家执行一次" : "依次每人一次") +
        "）",
      ...p.moves.map((m) => "- " + m.name + " · " + effectText(c, m)),
    ]),
    c.goal
      ? "行动后达到 " + c.goal + " 分提前结束。总分最高者获胜，同分共享。"
      : "轮次结束后总分最高者获胜，同分共享。",
  ].join("\n\n");
}
export type Policy = "random" | "priority";
export function simulate(
  c: Scenario,
  seed: number,
  choices: number[],
  policy?: Policy,
) {
  let round = 1,
    phaseIndex = 0,
    turn = 0,
    done = false,
    random = seed;
  const slots = c.resources.map((v) =>
    Array<number>(v.shared ? 1 : c.players).fill(v.start),
  );
  const piles = c.piles.map((p) => ({
    ...p,
    counts: p.cards.map((v) => v.n),
    left: p.cards.reduce((sum, v) => sum + v.n, 0),
  }));
  const indexes = new Map(c.resources.map((v, i) => [v.id, i]));
  const actor = () => ((c.rotate ? round - 1 : 0) + turn) % c.players;
  const score = (n: number) =>
    c.resources.reduce(
      (sum, r, i) => sum + r.weight * slots[i][r.shared ? 0 : n],
      0,
    );
  const scores = () => Array.from({ length: c.players }, (_, i) => score(i));
  const log: string[] = [];
  function reason(m: Move) {
    for (const e of m.effects) {
      const i = indexes.get(e.id);
      if (i === undefined) return "资源已删除";
      const r = c.resources[i],
        v = slots[i][r.shared ? 0 : actor()];
      if (v < e.min || v + e.delta < 0)
        return r.name + " 还差 " + (Math.max(e.min, -e.delta) - v);
      if (r.limit && v + e.delta > r.limit) return r.name + " 将超过上限";
    }
    if (m.draw && (piles.find((v) => v.name === m.draw)?.left ?? 0) < m.amount)
      return m.draw + " 余牌不足";
    return "";
  }
  let invalid = false;
  const path: number[] = [],
    forced = Array(c.phases.length).fill(0) as number[];
  let strategy = Math.imul(seed, 2654435761) >>> 0;
  for (let step = 0; step < (policy ? 4096 : choices.length); step++) {
    if (done && policy) break;
    const phase = c.phases[phaseIndex];
    let choice = choices[step];
    if (policy && phase) {
      const allowed = phase.moves.flatMap((v, i) => (reason(v) ? [] : [i]));
      strategy = (Math.imul(strategy, 1664525) + 1013904223) >>> 0;
      choice =
        allowed[
          policy === "priority"
            ? 0
            : Math.floor((strategy / 4294967296) * allowed.length)
        ] ?? -1;
      if (choice === -1) forced[phaseIndex]++;
    }
    path.push(choice);
    const m = phase?.moves[choice];
    if (done || !phase || (choice !== -1 && (!m || reason(m)))) {
      invalid = true;
      break;
    }
    const player = actor(),
      cards: string[] = [];
    if (m) {
      for (const e of m.effects) {
        const i = indexes.get(e.id)!;
        slots[i][c.resources[i].shared ? 0 : player] += e.delta;
      }
      if (m.draw) {
        const pile = piles.find((v) => v.name === m.draw)!;
        for (let i = 0; i < m.amount; i++) {
          random = (Math.imul(random, 1664525) + 1013904223) >>> 0;
          let k = Math.floor((random / 4294967296) * pile.left),
            j = 0;
          while (k >= pile.counts[j]) k -= pile.counts[j++];
          pile.counts[j]--;
          pile.left--;
          cards.push(pile.cards[j].name);
        }
      }
    }
    if (!policy)
      log.push(
        "第 " +
          round +
          " 轮 · " +
          phase.name +
          " · 玩家 " +
          (player + 1) +
          " · " +
          (m ? m.name + "（" + effectText(c, m) + "）" : "跳过") +
          (cards.length ? " · " + cards.join("、") : ""),
      );
    if (c.goal && scores().some((n) => n >= c.goal)) {
      done = true;
      continue;
    }
    if (++turn >= (phase.once ? 1 : c.players)) {
      turn = 0;
      if (++phaseIndex === c.phases.length) {
        if (round === c.rounds) {
          phaseIndex--;
          done = true;
        } else {
          round++;
          phaseIndex = 0;
        }
      }
    }
  }
  const points = scores(),
    best = Math.max(...points);
  return {
    invalid,
    path,
    forced,
    done,
    slots,
    scores: points,
    winners: points.flatMap((v, i) => (v === best ? [i + 1] : [])),
    actor: actor(),
    phaseIndex,
    round,
    log,
    piles,
    blocked: c.phases[phaseIndex]?.moves.map(reason) ?? [],
  };
}

// Batch runs share the exact same legality, turn and draw logic as manual replay.
export function survey(
  c: Scenario,
  seed: number,
  count: number,
  policy: Policy,
) {
  const scores = Array<number>(c.players).fill(0),
    wins = [...scores],
    forced = Array<number>(c.phases.length).fill(0);
  let rounds = 0,
    draws = 0,
    steps = 0,
    example: { seed: number; choices: number[] } | undefined;
  function run(i: number) {
    const n = ((seed - 1 + i) % 999999) + 1,
      g = simulate(c, n, [], policy);
    if (g.invalid || !g.done)
      throw Error("单局超过 4096 步，请减少玩家数或阶段数");
    for (const [j, v] of g.scores.entries()) scores[j] += v;
    for (const w of g.winners) wins[w - 1] += 1 / g.winners.length;
    if (g.winners.length > 1) draws++;
    steps += g.path.length;
    for (const [i, v] of g.forced.entries()) forced[i] += v;
    if (!example && g.forced.some((v) => v > 0))
      // Stop immediately before the first forced pass to show its cause.
      example = { seed: n, choices: g.path.slice(0, g.path.indexOf(-1)) };
    rounds += g.round;
  }
  function summary() {
    return {
      players: scores.map((score, i) => ({
        score: score / count,
        win: wins[i] / count,
      })),
      rounds: rounds / count,
      draws,
      forced,
      steps,
      example,
    };
  }
  return { run, summary };
}
