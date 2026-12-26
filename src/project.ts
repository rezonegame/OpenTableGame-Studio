import { synchronize, dependencies } from "./design.ts";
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
  // The original may have been moved off this machine after its project
  // copy was made. Existing prerequisites still satisfy later additions.
  const included = new Set(members.flatMap(d => d.family && d.project?.familySource ?
    [d.project.familySource + "." + d.family.key] : []));
  const docs = new Map<string, Draft>();
  const missing = new Set<string>();
  for (const d of roots) if (!known.has(d.id)) docs.set(d.id, d);
  const index=new Map<string,Map<string,Draft>>();
  for(const d of all)if(d.family){
    const f=d.family;
    if(!index.has(f.group))index.set(f.group,new Map());
    index.get(f.group)!.set(f.key,d);
  }
  for (const d of docs.values()){
    const refs=dependencies(d);
    const f=d.family;
    if(f&&f.kind!=="base"){
      for(const key of ["base",...f.requires,...(f.recipe?.selected??[])]){
        if(included.has(f.group+"."+key))continue;
        const dep=index.get(f.group)?.get(key);
        if(dep)refs.push(dep.id);
        else if(key!=="base"||f.kind==="expansion"||f.kind==="promo"||f.kind==="mix")missing.add(f.group+"."+key);
      }
    }
    for (const key of refs) {
      if (!key || known.has(key) || docs.has(key)) continue;
      const v = available.get(key);
      if (auto && v) docs.set(key, v);
      else missing.add(key);
    }
  }
  return { docs: [...docs.values()], missing: missing.size };
}
export function copyGroup(
  source: Draft[],
  project: Project,
  existing: Draft[] = [],
  migration = false,
  resume = false,
) {
  const ids = new Map<string, string>();
  const families=new Map<string,string>();
  for (const d of existing) {
    if (d.project && d.project.id !== project.id) continue;
    if(d.family && d.project?.familySource)families.set(d.project.familySource,d.family.group);
    ids.set(d.id, d.id);
    if (d.project?.source) ids.set(d.project.source, d.id);
  }
  const copies = source.map((d) => {
    if (typeof d.id !== "string" || !d.id || ids.has(d.id))
      throw Error("无效或重复的文档标识");
    const next = imported(JSON.stringify(d));
    if(d.family && next.family){
      if(!families.has(d.family.group))families.set(d.family.group,next.family.group);
      next.family.group=families.get(d.family.group)!;
    }
    if (resume) {
      for (const k of ["made", "tileMade", "tokenMade"] as const) {
        const rows = d[k] ?? {};
        if (
          typeof rows !== "object" ||
          Array.isArray(rows) ||
          Object.values(rows).some(
            (r) =>
              !r ||
              typeof r.key !== "string" ||
              !Number.isSafeInteger(r.n) ||
              r.n < 0,
          )
        )
          throw Error("制作基准无效");
        next[k] = JSON.parse(JSON.stringify(rows));
      }
      next.runs?.forEach((r, i) => (r.archive = d.runs![i].archive));
    }
    next.project = { id: project.id, name: project.name };
    if (!migration) next.project.source = d.id;
    if(!migration&&d.family)next.project.familySource=d.family.group;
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
export function prepare(source: Draft[]) {
  const docs: Draft[] = JSON.parse(JSON.stringify(source));
  const pending = new Set(docs),
    byId = new Map(docs.map((d) => [d.id, d])),
    notes: string[] = [];
  while (pending.size) {
    const before = pending.size;
    for (const d of pending) {
      const refs = dependencies(d);
      if (refs.some((k) => pending.has(byId.get(k)!))) continue;
      if (refs.some((k) => !byId.has(k)))
        notes.push(d.title + " · 缺少来源，保留预览");
      const changed = synchronize(d, docs);
      if (changed.length) notes.push(d.title + " · 更新 " + changed.join("、"));
      for (const b of d.bindings ?? []) {
        const src = byId.get(b.source);
        const val = (v?: Draft) =>
          b.name === "价格"
            ? v?.price
            : v?.variables?.find((x) => x.name === b.name)?.value;
        if (val(d) !== b.last || val(src) !== b.last)
          notes.push(d.title + " · 保留本地值 " + b.name);
      }
      for (const p of d.items)
        if (
          p.reference &&
          (!p.reference.live ||
            p.reference.text !== p.text ||
            p.reference.title !== p.title ||
            (p.reference.item &&
              !byId
                .get(p.reference.doc)
                ?.items.some((i) => i.id === p.reference!.item)))
        )
          notes.push(d.title + " · 保留快照 " + p.title);
      pending.delete(d);
    }
    if (before === pending.size) break;
  }
  for (const d of pending) notes.push(d.title + " · 涉及循环引用，保留快照");
  return { docs, notes };
}
export function bundle(name: string, source: Draft[]) {
  const images = new Map<string, number>();
  const docs = prepare(source).docs.map(({ media, project, ...doc }) => {
    // Only supplies own a private inventory link. A user-defined ID such as
    // "stockId" in profile quantities or media is ordinary design content.
    for (const s of doc.setup?.supplies ?? []) delete s.stockId;
    const mediaRefs = Object.entries(media ?? {}).map(([id, url]) => {
      if (!images.has(url)) images.set(url, images.size);
      return [id, images.get(url)];
    });
    return { ...doc, mediaRefs };
  });
  return JSON.stringify(
    { format: "otgs.project/1", name, docs, images: [...images.keys()] },
    null,
    2,
  );
}
export function unpack(raw: string, resume = false) {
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
    return { ...doc, ...(Object.keys(media).length || !doc.family?{media}:{}) };
  });
  if (used.size !== pack.images.length) throw invalid;
  return copyGroup(
    docs,
    { id: crypto.randomUUID(), name: pack.name.trim() },
    [],
    true,
    resume,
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
