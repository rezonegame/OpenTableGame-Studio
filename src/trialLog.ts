import { linkedGoal, goalTest, measured } from "./study.ts";
import type { Draft } from "./model.ts";
import type { Session } from "./design.ts";
import { label, snapshot, type Run } from "./production.ts";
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
  // A batch can still have the same title, profile, price and player count
  // after its printed faces or required quantities changed.
  return [...selected.values()].filter(run=>matchesPaper(d,run));
}

export function matchesPaper(d:Draft,run:Run){
  const current=new Map(snapshot(d,run.kind,false).rows.map(row=>[row.id,row]));
  if(!run.rows.length)return false;
  for(const row of run.rows){
    const v=current.get(row.id);
    if(!v||v.key!==row.key||v.n!==row.n)return false;
    current.delete(row.id);
  }
  // A supplemental batch intentionally omits unchanged stock. Unprinted new
  // components, however, cannot be supplied by that earlier batch.
  for(const row of current.values()){
    const stock=d[run.kind]?.[row.id];
    if(!stock||stock.key!==row.key||stock.n<row.n)return false;
  }
  return true;
}

export const elapsed = (n: number) =>
  Math.floor(Math.max(0,n) / 60000) + " 分 " + Math.floor(Math.max(0,n) / 1000 % 60) + " 秒";
export const count = (s: Session, name: string) => s.events.filter(e => e.name === name).length;

export function selectedIssue(d: Draft) {
  const p = d.items.find(p => p.id === d.playIssue && p.issue);
  return p ? { issueId:p.id, issueTitle:p.title } : {};
}

export function originLabel(v:Draft["plays"][number]){
  if(v.response)return "匿名问卷";
  if(v.kind==="plan")return "待验证假设";
  if(v.kind==="quote")return "玩家原话";
  if(v.source==="session")return "场次复盘";
  if(v.source==="simulation" || (!v.source && (v.text.startsWith("## 机制推演 · ") ||
    v.text.startsWith("行动试算 · ") || v.configuration==="多方案对照")))return "模拟分析";
  if(v.source==="table" || (!v.source && v.text.startsWith("试摆 · ")))return "虚拟试摆";
  return v.sessionId?"现场观察":"试玩笔记";
}
export const observationTags=["规则疑问","等待过久","资源不足","平衡问题","精彩决策","需要调整","主动合作"];
export function activeRound(d:Draft){
  const session=d.sessions?.[0];
  return session && !session.end ? count(session,"新回合") : d.playRound??0;
}
export function saveTableMemo(d:Draft,now=Date.now()){
  const m=d.tableMemo;
  if(!m?.text.trim())return;
  d.plays.unshift({
    id:crypto.randomUUID(), ...m.snapshot,source:"table",tag:m.tag,round:m.round,date:now,
    text:"试摆 · "+m.tag+"\n"+m.text.trim(),
  });
  delete d.tableMemo;
}
export function recordNote(d: Draft, now = Date.now()) {
  if (!d.playDraft?.trim()) return;
  const latest = d.sessions?.[0];
  const s = latest && !latest.end ? latest : undefined;
  const round = activeRound(d);
  const text = (s ? s.title + (round ? " · 第 " + round + " 回合 · " : " · 开局 · ") : "") + d.playDraft.trim();
  s?.events.push({ at: now, name: text });
  d.plays.unshift({
    id:crypto.randomUUID(),source:"note",tag:d.playTag||undefined,round,
    ...(s?{issueId:s.issueId,issueTitle:s.issueTitle,sessionId:s.id,goalId:s.goalId,goalTitle:s.goalTitle}:{...selectedIssue(d),...linkedGoal(d)}),
    kind:d.playKind??(d.playDraft.startsWith("待验证 · ")?"plan":undefined),
    role:d.playKind==="quote"?d.playRole?.trim()||undefined:undefined,
    date: now, text, price: s?.price ?? d.price,
    configuration: s?.config ?? (d.setup ? describe(d.setup) : undefined),
  });
  d.playDraft = "";
  delete d.playRole;
  delete d.playKind;
}

export function archivePlay(d: Draft, now = Date.now()) {
  const s = d.sessions?.[0];
  if (!s || s.end) return;
  // A final unsent note belongs to this session, not the next one.
  if(d.playDraft?.trim() && (s.goalId||d.playKind||d.playRole?.trim()))recordNote(d,now);
  if (d.playDraft?.trim()) {
    s.events.push({ at: now, name: "收尾笔记 · " + d.playDraft.trim() });
    d.playDraft = "";
  }
  s.end = now;
  const batch = d.runs?.find(r => r.id === s.batch);
  d.plays.unshift({
    id:crypto.randomUUID(),source:"session", issueId:s.issueId, issueTitle:s.issueTitle,
    sessionId:s.id,goalId:s.goalId,goalTitle:s.goalTitle,
    configuration:s.config, date: now, price:s.price,
    text:[s.title, elapsed(now-s.start),
      ...(s.edition?["试玩版本 · "+s.edition]:[]),
      ...(s.test?[s.test.title+" · "+s.test.criterion]:[]),
      ...(s.test?.metric?[goalTest(s.test)+" · "+measured(s)]:[]),
      s.batches?.length ? s.batches.join("\n") : batch ? label(batch) : "未指定批次",
      ...(s.scores?.length ? ["得分 " + s.scores.join(" / ")] : []),
      ...s.events.map(e => elapsed(e.at-s.start) + " · " + e.name)
    ].join("\n"),
  });
}
