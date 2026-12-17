import { manifest, type Draft } from "./model.ts";
import { plan } from "./atlas.ts";
import { tokenPlan, describe } from "./setup.ts";
export const categories = {
  made: "卡牌",
  tileMade: "板块与版图",
  tokenMade: "纸质标记",
};
export type Category = keyof typeof categories;
export type Run = {
  id: string;
  at: number;
  kind: Category;
  price: number;
  players?: number;
  config: string;
  rows: {
    id: string;
    title: string;
    key: string;
    n: number;
    printed: number;
  }[];
  done?: number;
  archive?: boolean;
};
export function snapshot(d: Draft, kind: Category, only: boolean): Run {
  const lines =
    kind === "made"
      ? manifest(d).map((r) => ({
          id: r.p.id,
          title: r.p.title,
          key: r.key,
          n: r.total,
          missing: r.n,
        }))
      : kind === "tokenMade"
        ? tokenPlan(d).map((r) => ({
            id: r.s.id,
            title: r.s.name,
            key: r.key,
            n: r.print,
            missing: r.pending,
          }))
        : plan(d).rows.map((r) => ({
            id: r.id,
            title:
              "t" in r
                ? r.t.title
                : r.shape === "hex"
                  ? "六角版图"
                  : r.shape === "free"
                    ? "自由版图"
                    : "方形版图",
            key: r.key,
            n: r.total,
            missing: r.pending,
          }));
  return {
    id: crypto.randomUUID(),
    at: Date.now(),
    kind,
    price: d.price,
    players: d.setup?.profiles[d.setup.selected].players,
    config: d.setup ? describe(d.setup) : "",
    rows: lines
      .map(({ missing, ...r }) => ({ ...r, printed: only ? missing : r.n }))
      .filter((r) => r.printed),
  };
}
export function pendingRun(d: Draft, k: Category) {
  return d.runs?.find((r) => r.kind === k && !r.archive && !r.done);
}
function newerRows(d: Draft, r: Run) {
  const order = d.runs ?? [],
    index = order.indexOf(r),
    ids = new Set<string>();
  order.forEach((v, i) => {
    if (
      v.kind === r.kind &&
      v.done &&
      !v.archive &&
      (v.at > r.at || (v.at === r.at && i < index))
    )
      for (const row of v.rows) ids.add(row.id);
  });
  return ids;
}
export function outdated(d: Draft, r: Run) {
  const ids = newerRows(d, r);
  return r.rows.some((row) => ids.has(row.id));
}
export function adopt(d: Draft, r: Run) {
  const state = (d[r.kind] ??= {});
  for (const v of r.rows) state[v.id] = { key: v.key, n: v.n };
}
export function complete(d: Draft, r: Run) {
  if (r.done || r.archive) return;
  const newer = newerRows(d, r);
  const state = (d[r.kind] ??= {});
  for (const row of r.rows) {
    if (newer.has(row.id)) continue;
    const prior = state[row.id];
    const n = prior?.key === row.key ? prior.n : 0;
    state[row.id] = {
      key: row.key,
      n: Math.min(Math.max(n, row.n), n + row.printed),
    };
  }
  r.done = Date.now();
}
export function label(r: Run) {
  return (
    categories[r.kind] +
    " · " +
    new Date(r.at).toLocaleString() +
    " · " +
    r.rows.reduce((s, v) => s + v.printed, 0) +
    " 件 · 价格 " +
    r.price
  );
}
export function confirmLatest(d: Draft, k: Category) {
  const r = pendingRun(d, k);
  if (!r) return false;
  if (
    confirm(
      "确认实际制作的是此导出批次？\n" +
        label(r) +
        (outdated(d, r)
          ? "\n已有较新批次的配件只登记历史，其余按本批次确认。"
          : "\n确认后按导出时的内容计算补打。"),
    )
  )
    complete(d, r);
  return true;
}
export function validRuns(rs?: Run[]) {
  return (
    rs === undefined ||
    (Array.isArray(rs) &&
      rs.every(
        (r) =>
          r &&
          typeof r.kind === "string" &&
          Object.hasOwn(categories, r.kind) &&
          (r.players === undefined ||
            (Number.isInteger(r.players) &&
              r.players >= 1 &&
              r.players <= 99)) &&
          typeof r.id === "string" &&
          Number.isFinite(r.at) &&
          Number.isFinite(r.price) &&
          typeof r.config === "string" &&
          (!r.done || Number.isFinite(r.done)) &&
          Array.isArray(r.rows) &&
          r.rows.every(
            (v) =>
              v &&
              typeof v.id === "string" &&
              !(v.id in Object.prototype) &&
              typeof v.key === "string" &&
              typeof v.title === "string" &&
              Number.isInteger(v.n) &&
              Number.isInteger(v.printed) &&
              v.printed > 0 &&
              v.printed <= v.n,
          ),
      ))
  );
}
