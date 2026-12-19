import type { Draft } from "./model.ts";
import type { Session } from "./design.ts";
import { label, type Run } from "./production.ts";
import { describe, currentSetup } from "./setup.ts";

export function matchingRuns(d: Draft) {
  const config = d.setup ? describe(d.setup) : "";
  const selected = new Map<Run["kind"], Run>();
  for (const run of d.runs ?? []) {
    if (!run.done || run.archive || run.config !== config || run.price !== d.price ||
      (run.players && run.players !== currentSetup(d)?.players)) continue;
    const prior = selected.get(run.kind);
    if (!prior || prior.at < run.at) selected.set(run.kind, run);
  }
  return [...selected.values()];
}

export const elapsed = (n: number) =>
  Math.floor(Math.max(0,n) / 60000) + " 分 " + Math.floor(Math.max(0,n) / 1000 % 60) + " 秒";
export const count = (s: Session, name: string) => s.events.filter(e => e.name === name).length;

export function selectedIssue(d: Draft) {
  const p = d.items.find(p => p.id === d.playIssue && p.issue);
  return p ? { issueId:p.id, issueTitle:p.title } : {};
}

export function recordNote(d: Draft, now = Date.now()) {
  if (!d.playDraft?.trim()) return;
  const latest = d.sessions?.[0];
  const s = latest && !latest.end ? latest : undefined;
  const round = s && count(s,"新回合");
  const text = (s ? s.title + (round ? " · 第 " + round + " 回合 · " : " · 开局 · ") : "") + d.playDraft.trim();
  s?.events.push({ at: now, name: text });
  d.plays.unshift({
    ...selectedIssue(d), date: now, text, price: s?.price ?? d.price,
    configuration: s?.config ?? (d.setup ? describe(d.setup) : undefined),
  });
  d.playDraft = "";
}

export function archivePlay(d: Draft, now = Date.now()) {
  const s = d.sessions?.[0];
  if (!s || s.end) return;
  // A final unsent note belongs to this session, not the next one.
  if (d.playDraft?.trim()) {
    s.events.push({ at: now, name: "收尾笔记 · " + d.playDraft.trim() });
    d.playDraft = "";
  }
  s.end = now;
  const batch = d.runs?.find(r => r.id === s.batch);
  d.plays.unshift({
    issueId:s.issueId, issueTitle:s.issueTitle,
    configuration:s.config, date: now, price:s.price,
    text:[s.title, elapsed(now-s.start),
      s.batches?.length ? s.batches.join("\n") : batch ? label(batch) : "未指定批次",
      ...(s.scores?.length ? ["得分 " + s.scores.join(" / ")] : []),
      ...s.events.map(e => elapsed(e.at-s.start) + " · " + e.name)
    ].join("\n"),
  });
}
