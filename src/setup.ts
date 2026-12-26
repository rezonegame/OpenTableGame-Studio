import type { Draft, Piece } from "./model.ts";
import {cardTotal} from "./printVariants.ts";
export const modes = { single: "单次试玩", box: "完整盒装", multi: "多桌测试" };
export type OpeningHand = { pile:string; start:number; limit:number };
export type Profile = {
  // Missing inherits the shared hand of older games. Null explicitly opts out.
  hand?: OpeningHand | null;
  layout?: import("./design.ts").Table;
  name: string;
  players: number;
  tables: number;
  coins: number;
  bank: number;
  fixed: boolean;
  cards: Record<string, number>;
};
export type Supply = {
  id: string;
  name: string;
  per: number;
  extra: number;
  own: number;
  stockId?: string;
  borrow: number;
  other: number;
  print: boolean;
};
export type Setup = {
  profiles: Profile[];
  selected: number;
  mode: keyof typeof modes;
  supplies: Supply[];
};
export function supply(name = "新标记"): Supply {
  return {
    id: crypto.randomUUID(),
    name,
    per: 1,
    extra: 0,
    own: 0,
    borrow: 0,
    other: 0,
    print: false,
  };
}
export function initial(coins: number): Setup {
  const profile = (players: number, tables: number): Profile => ({
    name: players + " 人标准局",
    players,
    tables,
    coins,
    bank: 20,
    fixed: false,
    cards: {},
  });
  return {
    profiles: [profile(2, 2), profile(4, 1)],
    selected: 0,
    mode: "single",
    supplies: [{ ...supply("金币"), per: 0, id: "gold" }],
  };
}
export function currentSetup(d: Draft) {
  return d.setup?.profiles[d.setup.selected];
}
export function openingHand(d:Draft, legacy=d.sequence?.hand) {
  const hand=currentSetup(d)?.hand;
  return hand===undefined ? legacy : hand ?? undefined;
}
export function startCoins(d: Draft) {
  return currentSetup(d)?.coins ?? d.coins;
}
export function bankLeft(p: Profile) {
  return p.bank - (p.fixed ? p.players * p.coins : 0);
}
export function requirement(s: Supply, p: Profile) {
  return s.id === "gold"
    ? p.fixed
      ? p.bank
      : p.bank + p.coins * p.players
    : s.extra + p.players * s.per;
}
export function quantity(set: Setup, count: (p: Profile) => number) {
  switch (set.mode) {
    case "single":
      return count(set.profiles[set.selected]);
    case "box":
      return Math.max(...set.profiles.map(count));
    case "multi":
      return set.profiles.reduce((total, p) => total + p.tables * count(p), 0);
  }
}
export function problem(set: Setup) {
  if (set.mode === "multi" && !set.profiles.some((p) => p.tables))
    return "请至少安排一桌。";
  const selected =
    set.mode === "single"
      ? [set.profiles[set.selected]]
      : set.profiles.filter((p) => set.mode === "box" || p.tables);
  const short = selected.find((p) => bankLeft(p) < 0);
  if (short)
    return (
      short.name + " 的固定总量不足，开局还差 " + -bankLeft(short) + " 枚金币。"
    );
  return "";
}
export function cardCount(p: Piece, c: Profile) {
  return c.cards[p.id] ?? p.n;
}
export function runCount(d: Draft, p: Piece) {
  return cardTotal(d,p);
}
export function describe(set: Setup) {
  const included =
    set.mode === "single"
      ? [set.profiles[set.selected]]
      : set.profiles.filter((c) => set.mode === "box" || c.tables);
  return (
    modes[set.mode] +
    " · " +
    included
      .map(
        (c) =>
          c.name +
          "（" +
          c.players +
          "人，每人 " +
          c.coins +
          " 金币）" +
          (set.mode === "multi" ? " × " + c.tables + " 桌" : ""),
      )
      .join("、")
  );
}
export function supplies(set: Setup) {
  return set.supplies.map((s) => {
    const need = quantity(set, (p) => requirement(s, p));
    const available = s.own + s.borrow + s.other;
    const gap = Math.max(0, need - available);
    return { s, need, available, gap, print: s.print ? gap : 0 };
  });
}
export function tokenPlan(d: Draft) {
  if (!d.setup) return [];
  return supplies(d.setup).map((r) => {
    const key = JSON.stringify([18, r.s.name]);
    const old = d.tokenMade?.[r.s.id];
    return {
      ...r,
      key,
      pending: Math.max(0, r.print - (old?.key === key ? old.n : 0)),
    };
  });
}
export function validateSetup(s: Setup) {
  const valid = (v: number, min = 0, max = 9999) =>
    Number.isSafeInteger(v) && v >= min && v <= max;
  if (
    !s ||
    !Object.hasOwn(modes, s.mode) ||
    typeof s.mode !== "string" ||
    !Array.isArray(s.profiles) ||
    !valid(s.selected, 0, s.profiles.length - 1) ||
    !Array.isArray(s.supplies) ||
    s.supplies[0]?.id !== "gold"
  )
    return false;
  if (
    !s.profiles.every(
      (p) =>
        p &&
        typeof p.name === "string" &&
        (p.hand===undefined || p.hand===null ||
          (typeof p.hand.pile==="string" && !!p.hand.pile.trim() &&
            valid(p.hand.start,0,30) && valid(p.hand.limit,1,30))) &&
        valid(p.players, 1, 99) &&
        valid(p.tables, 0, 99) &&
        valid(p.coins, 1) &&
        valid(p.bank) &&
        typeof p.fixed === "boolean" &&
        p.cards &&
        typeof p.cards === "object" &&
        !Array.isArray(p.cards) &&
        Object.values(p.cards).every((n) => valid(n, 0, 99)),
    )
  )
    return false;
  const ids = new Set<string>();
  return s.supplies.every((t) => {
    if (!t || typeof t.id !== "string" || ids.has(t.id)) return false;
    ids.add(t.id);
    return (
      typeof t.name === "string" &&
      typeof t.print === "boolean" &&
      [t.per, t.extra, t.own, t.borrow, t.other].every((n) => valid(n))
    );
  });
}

// Only the selected profile uses the legacy top-level table. Inactive layouts
// travel with their profile even when profiles are copied, removed or renamed.
export function selectProfile(d: Draft, index: number) {
  const s = d.setup!;
  if (index === s.selected || !s.profiles[index]) return;
  s.profiles[s.selected].layout = d.table;
  d.table = s.profiles[index].layout;
  delete s.profiles[index].layout;
  s.selected = index;
}
