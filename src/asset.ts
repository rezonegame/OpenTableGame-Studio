import type { Template } from "./layout.ts";
import type { Draft } from "./model.ts";
import { clone } from "./batch.ts";
export type Entry = {
  name: string;
  media: Record<string, string>;
  template?: Template;
};
export function useAsset(d: Draft, r: Entry) {
  const ids = new Map<string, string>();
  for (const [k, url] of Object.entries(r.media)) {
    d.media ??= {};
    const id =
      Object.keys(d.media).find((id) => d.media![id] === url) ??
      crypto.randomUUID();
    d.media[id] = url;
    ids.set(k, id);
    if (!r.template) {
      d.assets ??= [];
      if (!d.assets.includes(id)) d.assets.push(id);
    }
  }
  if (r.template) {
    const t = clone(r.template);
    t.id = crypto.randomUUID();
    for (const l of t.layout.layers)
      if (l.kind === "image") l.text = ids.get(l.text)!;
    d.templates ??= [];
    d.templates.push(t);
  }
}
