import { reactive } from "vue";
import { editorContext } from "./editorContext.ts";
import type { Draft, Piece } from "./model.ts";
import { pileName } from "./engine.ts";

// Keep search and proof preferences in the open draft's view, never in its file/history.
export function proofView(d: Draft) {
  const ctx=editorContext(d);
  let view = ctx.proofCard;
  if (!view) {
    view = reactive({ query: "", reverse: false });
    ctx.proofCard=view;
  }
  return view;
}

export const pageSize = 80;
const normalize = (value: string) => value.normalize("NFKC").toLowerCase();

// Unfiltered browsing uses the row order directly without indexing the whole deck.
export function searchCards(rows: readonly { p: Piece }[], query: string) {
  const q = normalize(query.trim());
  if (!q) return;
  if (/^#\d+$/.test(q)) {
    const i = Number(q.slice(1)) - 1;
    return i >= 0 && i < rows.length ? [i] : [];
  }
  const terms = q.split(/\s+/);
  const result: number[] = [];
  for (let i = 0; i < rows.length; i++) {
    const p = rows[i].p;
    const text = normalize((p.title || "未命名") + " " + pileName(p));
    if (terms.every(term => text.includes(term))) result.push(i);
  }
  return result;
}

// The page can be explored without changing the pinned proof or the main selection.
// Until a result is chosen, arrows enter the visible page from either end.
export function cardWindow(total: number, hits: number[] | undefined, current: number, requested?: number) {
  const count = hits?.length ?? total;
  const position = hits ? hits.indexOf(current) : current;
  const pages = Math.max(1, Math.ceil(count / pageSize));
  const page = Math.min(pages, Math.max(1, requested ?? (Math.floor(position / pageSize) + 1)));
  const start = (page - 1) * pageSize;
  const end = Math.min(count, start + pageSize);
  const shown = position >= start && position < end;
  const at = (i: number) => i < 0 || i >= count ? undefined : (hits ? hits[i] : i);
  const choices = hits ? hits.slice(start, end) : Array.from({length: end-start}, (_, i) => start+i);
  return {
    count, pages, page, position, start, end, shown, choices,
    prev: at(shown ? position-1 : end-1),
    next: at(shown ? position+1 : start),
  };
}
