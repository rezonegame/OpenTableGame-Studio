import type { Draft, Piece } from "./model.ts";
export type Stage = { hidden: string[]; muted: string[]; skip: string[] };
export function validStage(d: Draft) {
  const s = d.stage;
  return (
    s === undefined ||
    (!!s &&
      [s.hidden, s.muted, s.skip].every(
        (a) => Array.isArray(a) && a.every((n) => typeof n === "string"),
      ))
  );
}
export function visiblePieces(d: Draft) {
  const hidden = new Set(d.stage?.hidden);
  return d.items.filter((p) => !hidden.has(p.layer || ""));
}
export function printable(d: Draft) {
  const muted = new Set(d.stage?.muted),
    skip = new Set(d.stage?.skip);
  return d.items.filter(
    (p) =>
      p.kind === "note" && !muted.has(p.layer || "") && !skip.has(p.area || ""),
  );
}
export function frames(items: Piece[]) {
  const boxes = new Map<
    string,
    { name: string; x: number; y: number; right: number; bottom: number }
  >();
  for (const p of items) {
    if (!p.area) continue;
    let box = boxes.get(p.area);
    if (!box) {
      box = {
        name: p.area,
        x: Infinity,
        y: Infinity,
        right: -Infinity,
        bottom: -Infinity,
      };
      boxes.set(p.area, box);
    }
    box.x = Math.min(box.x, p.x - 18);
    box.y = Math.min(box.y, p.y - 40);
    box.right = Math.max(box.right, p.x + 238);
    box.bottom = Math.max(box.bottom, p.y + 166);
  }
  return [...boxes.values()];
}
