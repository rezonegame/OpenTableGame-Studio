import { concerns, sampleSeed, simulate, type Inspection, type Scenario } from "./engine.ts";
import { openRoute } from "./replay.ts";
import { strategyIssues, type Strategy } from "./strategy.ts";

// count is the number of starting seeds. With rotation each seed is one
// matched group of games, NOT one independent observation per seating.
export type BalancePlan = {
  scenario: Scenario;
  strategies: Strategy[];
  seed: number;
  count: number;
  rotate?: boolean;
};
export type BalanceRow = {
  score: number;                 // mean base score, including unfinished games
  wins: number;                  // ties split one unit of credit
  win: number | null;            // credit / games with a declared winner
  low: number | null;
  high: number | null;
};
export type BalanceExample = {
  seed: number;
  order: number[];              // strategy index at each seat, both zero-based
  choices: number[];
  label: string;
};
type ActionCount = {
  phase: number;
  action: number;
  visits: number;
  legal: number;
  chosen: number;
};
export type BalanceResult = {
  games: number;
  settled: number;
  draws: number;
  failed: number;
  pending: number;
  stalled: number;
  rounds: number;               // means per game
  steps: number;
  blocked: number;              // turns without a legal action, including stalls
  passes: number;
  visits: number;
  players: BalanceRow[];        // indexed by strategy slot, never name
  seats: BalanceRow[];
  actions: ActionCount[];
  examples: BalanceExample[];
  cautions: string[];
};
export type BalanceMessage = {
  done: number;
  total: number;
  result?: BalanceResult;
  error?: string;
};

const within = (v: number, max: number) => Number.isSafeInteger(v) && v >= 1 && v <= max;

export function balanceIssues(plan: BalancePlan): string[] {
  const c = plan?.scenario;
  if (!c || !within(c.players, 99)) return ["请先检查开局方案中的玩家人数。"];
  const issues: string[] = [];
  if (!within(plan.seed, 999999)) issues.push("起始编号请填 1 至 999999 的整数。");
  if (!within(plan.count, 1000)) issues.push("取样组数请填 1 至 1000 的整数。");
  if (plan.rotate !== undefined && typeof plan.rotate !== "boolean") issues.push("请检查换座设置。");
  if (!Array.isArray(plan.strategies) || plan.strategies.length !== c.players)
    issues.push("请为每个玩家指定一份策略。");
  if (issues.length) return issues;
  try {
    issues.push(...concerns(c));
    if (issues.length) return issues;

    // Validate the same expanded bids, card counts and resource references
    // required by replay before accepting an imported or edited scenario.
    openRoute({key: JSON.stringify(c), seed: plan.seed, choices: []});
    for (let i = 0; i < c.players; i++) {
      const s = plan.strategies[i];
      const errors = strategyIssues(c, s);
      for (const msg of errors) issues.push("玩家 " + (i + 1) + " · " + msg);
    }
    const steps = c.rounds * c.phases.reduce((n, p) => n + (p.once ? 1 : c.players), 0);
    const games = plan.rotate === false ? 1 : c.players;
    const maxGroups = Math.min(1000, Math.floor(20000 / games), Math.floor(2000000 / (steps * games)));
    if (steps > 4096) issues.push("单局可能超过 4096 步，请减少轮数、阶段或人数。");
    else if (plan.count > maxGroups)
      issues.push("本次规模较大，请将取样组数降到 " + maxGroups + " 以内。");
  } catch {
    issues.push("请检查机制、牌堆和开局方案，修正后再试。");
  }
  return issues;
}

export function balanceBatch(plan: BalancePlan) {
  const issues = balanceIssues(plan);
  if (issues.length) throw Error(issues[0]);
  // The fallback can yield to UI edits. Keep the same frozen inputs as a worker.
  const {scenario: c, strategies, count, seed, rotate} = JSON.parse(JSON.stringify(plan)) as BalancePlan;
  const rotations = rotate === false ? 1 : c.players;
  const orders = Array.from({length: rotations}, (_, shift) =>
    strategies.map((_, seat) => (seat + shift) % c.players));
  const lineups = orders.map(order => order.map(index => strategies[index]));
  const players = strategies.map(() => ({points: 0, wins: 0}));
  const seats = strategies.map(() => ({points: 0, wins: 0}));
  const actions = c.phases.map((p, phase) => p.moves.map((_, action) =>
    ({phase, action, legal: 0, chosen: 0})));
  const phaseVisits = c.phases.map(() => 0);
  const inspection: Inspection = {
    legal(phase, _actor, allowed) {
      for (const i of allowed) actions[phase][i].legal++;
    },
    visit(_round, phase, _actor, choice) {
      if (choice >= 0) actions[phase][choice].chosen++;
    },
  };
  let done = 0, settled = 0, draws = 0, failed = 0, pending = 0, stalled = 0;
  let rounds = 0, steps = 0, blocked = 0, visits = 0, groupsWithWins = 0, sumSquares = 0;
  const examples: BalanceExample[] = [];
  const seen = new Set<string>();
  const first: string[] = [];
  let varied = false;

  // Main-thread fallback can yield after a game, even on a very large table.
  // Reporting part of a rotation would give a positional advantage.
  let shift = 0, eligible = 0;
  function step(): boolean {
    if (done >= count) throw Error("本轮取样已完成。");
    const n = sampleSeed(seed, done);
    const order = orders[shift];
    const game = simulate(c, n, [], lineups[shift], undefined, undefined, inspection);
    if (game.invalid || !game.done) throw Error("本局未能完整执行，请检查行动及轮数。");
    steps += game.path.length;
    rounds += game.round;
    for (let i = 0; i < phaseVisits.length; i++) {
      phaseVisits[i] += game.visits[i];
      visits += game.visits[i];
      blocked += game.forced[i];
    }
    for (let seat = 0; seat < c.players; seat++) {
      seats[seat].points += game.scores[seat];
      players[order[seat]].points += game.scores[seat];
    }
    let label: string;
    if (game.failure) {
      failed++;
      label = "全员失败";
    } else if (game.pending) {
      pending++;
      label = "待人工裁定";
    } else if (game.stalled) {
      stalled++;
      label = "必须行动受阻";
    } else {
      const winners = game.winners;
      if (!winners.length) throw Error("当前机制没有给出胜负。");
      eligible++;
      for (const w of winners) {
        seats[w - 1].wins += 1 / winners.length;
        players[order[w - 1]].wins += 1 / winners.length;
      }
      if (winners.length > 1) {
        draws++;
        label = "并列获胜";
      } else {
        label = "玩家 " + (order[winners[0] - 1] + 1) + " 独胜";
      }
    }
    const outcome = label + ":" + game.winners.join(",");
    if (!done) first[shift] = outcome;
    else if (first[shift] !== outcome) varied = true;

    // A small replayable sample, not a transcript of every hidden hand.
    const skip = game.path.includes(-1);
    if (examples.length < 12 && (!seen.has(label) || (skip && !seen.has("跳过")))) {
      examples.push({seed: n, order, choices: game.path, label: label + (skip ? " · 被迫跳过" : "")});
      seen.add(label);
      if (skip) seen.add("跳过");
    }
    if (++shift < rotations) return false;
    if (eligible) groupsWithWins++;
    settled += eligible;
    sumSquares += eligible * eligible;
    done++;
    shift = eligible = 0;
    return true;
  }
  function run() {
    while (!step()) { /* complete the matched group */ }
  }

  function summary(): BalanceResult {
    if (!done || shift) throw Error("请先完成一组取样。");
    const games = done * rotations;
    // Under independent seed groups, conditional on each settled count nᵢ,
    // each group's credit lies in [0, nᵢ]. A two-sided Hoeffding reference
    // band at α=.05 therefore uses Σ nᵢ², not the number of seats as n.
    // This is a sensitivity aid for a deterministic model, not human data.
    const radius = groupsWithWins >= 10 ? Math.sqrt(Math.log(40) * sumSquares / 2) / settled : null;
    const row = ({points, wins}: typeof players[number]): BalanceRow => {
      const win = settled ? wins / settled : null;
      return {
        score: points / games, wins, win,
        low: win === null || radius === null ? null : Math.max(0, win - radius),
        high: win === null || radius === null ? null : Math.min(1, win + radius),
      };
    };
    const cautions: string[] = [];
    if (!settled) cautions.push("没有已判胜负的局，无法比较获胜份额。");
    else {
      if (groupsWithWins < 10) cautions.push("有胜负的取样不足 10 组，暂不显示参考范围。");
      if (settled < games) cautions.push("获胜份额只计已判胜负的局，未计入的对局可能影响判断。");
      if (done > 1 && !varied) cautions.push("不同编号下各座次的胜负都相同，增加组数未必能提供新信息。");
    }
    if (c.players === 1) cautions.push("单人局请关注得分、失败和受阻情况。");
    else if (rotate === false) cautions.push("座次固定，无法区分先后手与策略的影响。");
    else if (c.players > 2) cautions.push("仅循环换座，相邻玩家的顺序未打乱。");
    return {
      games, settled, draws, failed, pending, stalled,
      rounds: rounds / games, steps: steps / games,
      blocked, passes: blocked - stalled, visits,
      players: players.map(row), seats: seats.map(row),
      actions: actions.flatMap((rows, i) => rows.map(r => ({...r, visits: phaseVisits[i]}))),
      examples: examples.map(e => ({...e, order: e.order.slice(), choices: e.choices.slice()})),
      cautions,
    };
  }
  return {run, step, summary};
}
