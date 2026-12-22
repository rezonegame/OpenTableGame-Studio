import type { Piece } from "./model.ts";

export type QuantityPlan = { delta:number; rows:{id:string; from:number; to:number}[]; skipped:number };

export function planCounts(cards: Piece[], delta:number):QuantityPlan {
  const rows = cards.filter(p => p.kind === "card" && !p.countLink &&
    (delta === 1 || delta === -1) && p.n + delta >= 1 && p.n + delta <= 99)
    .map(p => ({id:p.id,from:p.n,to:p.n+delta}));
  return {delta,rows,skipped:cards.length-rows.length};
}

export function reviewCounts(items:Piece[],plan:QuantityPlan) {
  const lookup = new Map(items.filter(p=>p.kind==="card").map(p=>[p.id,p]));
  const rows = plan.rows.map(row=>{
    const p=lookup.get(row.id);
    return {...row,p,conflict:!p || !!p.countLink || p.n!==row.from};
  });
  return {rows, conflicts:rows.filter(r=>r.conflict).length,
    from:rows.reduce((sum,r)=>sum+r.from,0), to:rows.reduce((sum,r)=>sum+r.to,0)};
}

export function applyCounts(items:Piece[],plan:QuantityPlan) {
  const check=reviewCounts(items,plan);
  if(check.conflicts || !check.rows.length)return false;
  for(const r of check.rows)r.p!.n=r.to;
  return true;
}
