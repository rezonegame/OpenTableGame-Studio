import type { Draft } from "./model";
import { toolById } from "./catalog.ts";
import { roles180 } from "./familyTag.ts";

type DocumentInfo = Pick<Draft, "title" | "family" | "project" | "tool">;

// Index only the small fields visible in the launcher, never the artwork or undo history.
export function familyCaption(d: DocumentInfo) {
  const f = d.family;
  return f ? [f.edition, f.name, roles180[f.kind]].join(" · ") : "";
}
export function documentLabel(d: DocumentInfo) {
  const title = d.title || "未命名";
  return d.family ? [d.family.edition, title, d.family.name, roles180[d.family.kind]].join(" · ") : title;
}
export function matchesDocument(d: DocumentInfo, terms: string[]) {
  const tool = toolById.get(d.tool);
  const text = [documentLabel(d), d.project?.name, tool?.title, tool?.aliases].join(" ").toLowerCase();
  return terms.every(term => text.includes(term));
}
