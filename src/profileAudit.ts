import type { Draft } from "./model.ts";
import { bankLeft, cardCount, requirement } from "./setup.ts";
import { concerns, pileName, scenario, survey, type Policy } from "./engine.ts";

// A virtual selection keeps the active table, replay and undo history intact.
export function inspectProfiles(d: Draft) {
  const setup = d.setup;
  if (!setup) return [];
  const cards = d.items.filter((v) => v.kind === "card");
  return setup.profiles.map((p, index) => {
    const view = { ...d, setup: { ...setup, selected: index } };
    const game = d.sequence ? scenario(view, d.sequence) : undefined;
    const warnings = game ? concerns(game) : [];
    const left = bankLeft(p);
    if (left < 0)
      warnings.unshift(
        "固定金币还差 " + -left + " 枚。增加总量或减少每人发放数。",
      );
    const hand = game?.hand;
    const available = hand
      ? cards.reduce(
          (n, c) => n + (pileName(c) === hand.pile ? cardCount(c, p) : 0),
          0,
        )
      : 0;
    return {
      index,
      name: p.name || "方案 " + (index + 1),
      players: p.players,
      left,
      warnings,
      game,
      total: cards.reduce((n, c) => n + cardCount(c, p), 0),
      hand: hand && {
        pile: hand.pile,
        available,
        need: hand.start * p.players,
      },
      supplies: setup.supplies.map((s) => ({
        name: s.name,
        need: requirement(s, p),
      })),
    };
  });
}

export type AuditRow = ReturnType<typeof inspectProfiles>[number];
export type AuditResult = ReturnType<ReturnType<typeof survey>["summary"]>;
export async function compareProfiles(
  rows: AuditRow[],
  seed: number,
  count: number,
  policy: Policy,
  progress: (n: number) => void,
  cancelled: () => boolean,
) {
  const results = new Map<number, AuditResult>();
  let last = performance.now(),
    n = 0;
  for (const row of rows) {
    if (!row.game || row.warnings.length) continue;
    const batch = survey(row.game, seed, count, policy, "spread");
    for (let i = 0; i < count; i++) {
      if (cancelled()) return;
      batch.run(i);
      n++;
      if (performance.now() - last > 10) {
        progress(n);
        await new Promise((resolve) => setTimeout(resolve, 12));
        last = performance.now();
      }
    }
    results.set(row.index, batch.summary());
  }
  if (cancelled()) return;
  progress(n);
  return results;
}

// Session-only. Never write simulation metadata into a user's project.
export type Baseline={seed:number; count:number; policy:Policy; rows:Map<number,{name:string;players:number;rate:number;failed:number}>};
export const baselines=new WeakMap<Draft,Baseline>();
export function breakdown(row: AuditRow, result: AuditResult) {
  const forced = result.forced.reduce((n, x) => n + x, 0);
  const visits = result.visits.reduce((n, x) => n + x, 0);
  const peak = result.forced.indexOf(Math.max(...result.forced));
  const rate = visits ? ((100 * forced) / visits).toFixed(1) + "%" : "未行动";
  return {
    rate,
    percent:visits ? 100*forced/visits : NaN,
    optional:result.forced.reduce((n,x,i)=>n+(row.game!.phases[i].required?0:x),0),
    blocks:result.obstacles.map(b=>({...b,phaseName:row.game!.phases[b.phase].name,move:row.game!.phases[b.phase].moves[b.action].name})),
    detail: "无可用行动 " + rate + "（" + forced + "/" + visits + " 次）",
    step: forced
      ? "最常卡在「" +
        row.game!.phases[peak].name +
        "」，共 " +
        result.forced[peak] +
        " 次。检查这个阶段需要的资源和手牌。"
      : "每次轮到行动时都有可选项。",
    end:
      "平均 " +
      result.rounds.toFixed(1) +
      " 轮 · 强制阶段卡住 " +
      result.stalled +
      " 局 · 待裁定 " +
      result.pending +
      " 局",
    scores:
      "各座位平均分 " +
      result.players.map((p) => p.score.toFixed(1)).join(" / "),
  };
}
export function describeResult(
  row: AuditRow,
  result: AuditResult,
  count: number,
) {
  const v = breakdown(row, result);
  return [
    row.name + "（" + row.players + " 人）",
    "共同失败 " + result.failed + "/" + count + " 局",
    v.detail,
    v.step,
    "可选阶段无行动 "+v.optional+" 次",
    ...v.blocks.slice(0,5).map(b=>b.phaseName+" / "+b.move+" · "+b.reason+" "+b.count+" 次"),
    v.end,
    v.scores,
  ].join(" · ");
}
