import { dependencies } from "./design.ts";
import { imported, type Draft } from "./model.ts";
import type { Entry } from "./asset.ts";
export type Project = { id: string; name: string };
export function collect(
  all: Draft[],
  roots: Draft[],
  auto = true,
  members: Draft[] = [],
) {
  const available = new Map(all.map((d) => [d.id, d]));
  const known = new Set(members.flatMap((d) => [d.id, d.project?.source]));
  const docs = new Map<string, Draft>();
  const missing = new Set<string>();
  for (const d of roots) if (!known.has(d.id)) docs.set(d.id, d);
  for (const d of docs.values())
    for (const key of dependencies(d)) {
      if (!key || known.has(key) || docs.has(key)) continue;
      const v = available.get(key);
      if (auto && v) docs.set(key, v);
      else missing.add(key);
    }
  return { docs: [...docs.values()], missing: missing.size };
}
export function copyGroup(
  source: Draft[],
  project: Project,
  existing: Draft[] = [],
  migration = false,
) {
  const ids = new Map<string, string>();
  for (const d of existing) {
    ids.set(d.id, d.id);
    if (d.project?.source) ids.set(d.project.source, d.id);
  }
  const copies = source.map((d) => {
    if (typeof d.id !== "string" || !d.id || ids.has(d.id))
      throw Error("无效或重复的文档标识");
    const next = imported(JSON.stringify(d));
    next.project = migration ? { ...project } : { ...project, source: d.id };
    ids.set(d.id, next.id);
    return next;
  });
  for (const d of copies)
    for (const b of d.bindings ?? []) {
      if (!ids.has(b.source)) ids.set(b.source, crypto.randomUUID());
      b.source = ids.get(b.source)!;
    }
  for (const d of copies)
    for (const p of d.items)
      if (p.reference) {
        const key = p.reference.doc;
        if (!ids.has(key)) ids.set(key, crypto.randomUUID());
        p.reference.doc = ids.get(key)!;
      }
  return copies;
}
export function bundle(name: string, source: Draft[]) {
  const images = new Map<string, number>();
  const docs = source.map(({ media, project, ...doc }) => {
    const mediaRefs = Object.entries(media ?? {}).map(([id, url]) => {
      if (!images.has(url)) images.set(url, images.size);
      return [id, images.get(url)];
    });
    return { ...doc, mediaRefs };
  });
  return JSON.stringify(
    { format: "otgs.project/1", name, docs, images: [...images.keys()] },
    (key, value) => (key === "stockId" ? undefined : value),
    2,
  );
}
export function unpack(raw: string) {
  const pack = JSON.parse(raw);
  const invalid = Error("项目包格式错误或素材缺失");
  if (
    pack?.format !== "otgs.project/1" ||
    typeof pack.name !== "string" ||
    !pack.name.trim() ||
    !Array.isArray(pack.docs) ||
    !pack.docs.length ||
    !Array.isArray(pack.images)
  )
    throw invalid;
  const used = new Set<number>();
  const docs = pack.docs.map((d: Draft & { mediaRefs: [string, number][] }) => {
    if (!Array.isArray(d?.mediaRefs)) throw invalid;
    const { mediaRefs, ...doc } = d;
    const media: Record<string, string> = Object.create(null);
    for (const pair of mediaRefs) {
      if (!Array.isArray(pair) || pair.length !== 2) throw invalid;
      const [id, n] = pair;
      if (
        typeof id !== "string" ||
        Object.hasOwn(media, id) ||
        !Number.isSafeInteger(n) ||
        n < 0 ||
        n >= pack.images.length
      )
        throw invalid;
      media[id] = pack.images[n];
      used.add(n);
    }
    return { ...doc, media };
  });
  if (used.size !== pack.images.length) throw invalid;
  return copyGroup(
    docs,
    { id: crypto.randomUUID(), name: pack.name.trim() },
    [],
    true,
  );
}
export function catalog(docs: Draft[]) {
  const entries = new Map<string, Entry>();
  for (const d of docs) {
    for (const [id, url] of Object.entries(d.media ?? {}))
      if (!entries.has(url))
        entries.set(url, { name: d.title, media: { [id]: url } });
    for (const template of d.templates ?? []) {
      const media: Entry["media"] = {};
      for (const l of template.layout.layers)
        if (l.kind === "image") media[l.text] = d.media![l.text];
      const key = JSON.stringify([template.name, template.layout, media]);
      entries.set(key, { name: template.name, template, media });
    }
  }
  return [...entries.values()];
}
