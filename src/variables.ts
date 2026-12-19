import type { Draft, Piece, Flow } from "./model.ts";
import { currentSetup, startCoins } from "./setup.ts";
export type Variable = { name: string; value: number };
export type Baseline = { title: string; text: string };
export function validBase(b?: Baseline) {
  return (
    b === undefined ||
    (!!b && typeof b.title === "string" && typeof b.text === "string")
  );
}
const reserved = ["名称", "内容", "价格", "起始金币", "人数"];
export function validName(name: string) {
  return (
    typeof name === "string" &&
    /^[\p{L}_][\p{L}\d_]{0,19}$/u.test(name) &&
    !reserved.includes(name)
  );
}
export function validVariables(v?: Variable[]) {
  return (
    v === undefined ||
    (Array.isArray(v) &&
      v.length <= 100 &&
      v.every(
        (x) =>
          x &&
          validName(x.name) &&
          Number.isInteger(x.value) &&
          x.value >= 0 &&
          x.value <= 9999,
      ) &&
      new Set(v.map((x) => x.name)).size === v.length)
  );
}
const pattern =
  /^([\p{L}_][\p{L}\d_]{0,19})(?:\s*[*×]\s*(\d{1,4}))?(?:\s*([+-])\s*(\d{1,4}))?$/u;
export function validFlow(f: Flow, d: Draft) {
  if (f.binding === undefined) return f.override === undefined;
  if (
    typeof f.binding !== "string" ||
    f.binding.length > 64 ||
    (f.override !== undefined && typeof f.override !== "boolean")
  )
    return false;
  const name = pattern.exec(f.binding)?.[1];
  return (
    !!name &&
    (["人数", "起始金币", "价格"].includes(name) ||
      !!d.variables?.some((v) => v.name === name))
  );
}
export function evaluate(d: Draft, formula: string, price?: number | null) {
  const m = pattern.exec(formula.trim());
  if (!m) return;
  const v =
    m[1] === "价格"
      ? (price ?? d.price)
      : m[1] === "人数"
        ? currentSetup(d)?.players
        : m[1] === "起始金币"
          ? startCoins(d)
          : d.variables?.find((x) => x.name === m[1])?.value;
  if (v == null) return;
  return v * Number(m[2] ?? 1) + (m[3] === "-" ? -1 : 1) * Number(m[4] ?? 0);
}
export function render(d: Draft, text: string, price?: number | null) {
  return text.replace(/\{([^{}]{1,64})\}/gu, (raw, k) =>
    String(evaluate(d, k, price) ?? raw),
  );
}
export function amountOf(d: Draft, p: Piece) {
  const f = p.flow;
  if (!f?.binding || f.override) return f?.amount ?? null;
  const n = evaluate(d, f.binding);
  return n !== undefined && n >= 0 && n <= 9999 ? n : null;
}
export function diffCopy(
  t: Baseline & { baseline?: Baseline },
  next: Baseline,
) {
  const keys = ["title", "text"] as const;
  return keys
    .map((key) => ({
      key,
      value: next[key],
      edited: t[key] !== t.baseline?.[key],
    }))
    .filter((v) => t[v.key] !== v.value);
}
export function syncCopy(
  t: Baseline & { baseline?: Baseline },
  next: Baseline,
) {
  for (const f of diffCopy(t, next)) if (!f.edited) t[f.key] = f.value;
  t.baseline = { title: next.title, text: next.text };
}

// Keep the last printable value for older readers and unavailable profiles.
export type CountLink = { formula: string; override?: boolean };
export function countResult(d: Draft, formula: string) {
  if (!formula || formula.length > 64) return;
  const n = evaluate(d, formula);
  return n !== undefined && n >= 1 && n <= 99 ? n : undefined;
}
export function validCount(p: Piece, d: Draft) {
  const c = p.countLink;
  if (c === undefined) return true;
  if (!c || p.kind !== "card" || typeof c.formula !== "string" ||
      (c.override !== undefined && typeof c.override !== "boolean")) return false;
  const name = pattern.exec(c.formula)?.[1];
  return c.formula.length <= 64 && !!name && (
    ["价格","人数","起始金币"].includes(name) || !!d.variables?.some(v=>v.name===name)
  );
}
export function refreshCounts(d: Draft) {
  for (const p of d.items) {
    if (!p.countLink || p.countLink.override) continue;
    const n = countResult(d,p.countLink.formula);
    if (n !== undefined && p.n !== n) p.n = n;
  }
}
export function editCount(p: Piece, n: number) {
  if (p.countLink) p.countLink.override = true;
  p.n = n;
}
