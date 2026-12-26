import { validateDraft, type Draft } from "./model.ts";
import { validEntries } from "./asset.ts";
import { type Snapshot, preferences } from "./workspace.ts";
import { parseCalculator } from "./extensions.ts";
import { readShelf } from "./resources.ts";
import type { StockItem } from "./stock";
import type { Entry } from "./asset.ts";
import { collect } from "./project.ts";

export type Archive = {
  format: "otgs.archive/1";
  created: number;
  rows: { doc: Draft; history: Snapshot[] }[];
  personal: ReturnType<typeof personal>;
};
export function personal(
  stock: StockItem[],
  library: Entry[],
  resources: string | null,
  calculators: unknown[],
  space: string | null,
) {
  if (
    !Array.isArray(stock) ||
    !stock.every(
      (r) =>
        r &&
        typeof r.id === "string" &&
        r.id &&
        typeof r.name === "string" &&
        Number.isInteger(r.count) &&
        r.count >= 0 &&
        r.count <= 9999,
    ) ||
    new Set(stock.map((r) => r.id)).size !== stock.length
  )
    throw Error("个人配件库无效");
  if (!validEntries(library))
    throw Error("个人素材库无效");
  if (!Array.isArray(calculators)) throw Error("计算工具列表无效");
  return {
    stock,
    library,
    resources: readShelf(resources),
    calculators: calculators.map((c) => parseCalculator(JSON.stringify(c))),
    space: preferences(space),
  };
}
function check(d: Draft) {
  if (
    !d ||
    typeof d.id !== "string" ||
    !d.id ||
    typeof d.title !== "string" ||
    !Number.isFinite(d.date) ||
    !d.made ||
    (d.project !== undefined &&
      (!d.project ||
        typeof d.project.id !== "string" ||
        !d.project.id ||
        typeof d.project.name !== "string" ||
        (d.project.familySource!==undefined && typeof d.project.familySource!=="string") ||
        (d.project.source !== undefined &&
          typeof d.project.source !== "string")))
  )
    throw Error("文档或项目标识无效");
  for (const counts of [d.made, d.tileMade, d.tokenMade]) {
    if (counts === undefined) continue;
    if (
      !counts ||
      typeof counts !== "object" ||
      Array.isArray(counts) ||
      Object.values(counts).some(
        (r) =>
          !r ||
          typeof r.key !== "string" ||
          !Number.isSafeInteger(r.n) ||
          r.n < 0,
      )
    )
      throw Error("制作记录无效");
  }
  validateDraft(d, true);
}
export function parseArchive(raw: string): Archive {
  const a: Archive = JSON.parse(raw);
  if (
    a?.format !== "otgs.archive/1" ||
    !Number.isFinite(a.created) ||
    !Array.isArray(a.rows) ||
    !a.personal
  )
    throw Error("请选择整库备份文件。单份文档和项目包请使用各自的导入入口。");
  const ids = new Set<string>();
  for (const { doc, history } of a.rows) {
    check(doc);
    if (ids.has(doc.id) || !Array.isArray(history))
      throw Error("重复的文档或无效历史");
    ids.add(doc.id);
    for (const item of history) {
      if (
        !item ||
        typeof item.label !== "string" ||
        !Number.isFinite(item.at) ||
        typeof item.locked !== "boolean" ||
        typeof item.data !== "string"
      )
        throw Error("版本记录无效");
      const old = JSON.parse(item.data);
      check(old);
      if (old.id !== doc.id) throw Error("历史版本与文档不匹配");
    }
  }
  const p = a.personal;
  a.personal = personal(
    p.stock,
    p.library,
    JSON.stringify(p.resources),
    p.calculators,
    JSON.stringify(p.space),
  );
  return a;
}
export function summary(a: Archive) {
  const docs = a.rows.map((r) => r.doc);
  return {
    groups: new Set(a.rows.map((r) => r.doc.project?.id).filter(Boolean)).size,
    history: a.rows.reduce((n, r) => n + r.history.length, 0),
    missing: collect(docs, docs, false).missing,
  };
}
// Re-key all versions together, including missing sources, to isolate the copy.
export function restorePlan(
  a: Archive,
  local: Archive["personal"],
  withSpace: boolean,
  makeId: () => string = () => crypto.randomUUID(),
) {
  const docs = new Map<string, string>(),
    projects = new Map<string, string>(),
    families = new Map<string,string>(),
    stock = new Map<string, string>(),
    assets = new Map<string, string>(),
    sets = new Map<string, string>(),
    parts = new Map<string, string>(),
    behaviors = new Map<string, string>(),
    strategies = new Map<string, string>();
  function id(map: Map<string, string>, key: string) {
    if (!map.has(key)) map.set(key, makeId());
    return map.get(key)!;
  }
  // A snapshot can retain a link after the corresponding library asset was
  // removed. Do not silently bind that link to an unrelated local occupant.
  function linked(map: Map<string,string>, occupied: Set<string>, key: string, title: string) {
    if (!occupied.has(key)) return key;
    if (!map.has(key)) conflicts.push("来源缺失，已隔离同标识资产 · " + title);
    return id(map, key);
  }
  function remap(d: Draft) {
    d.id = id(docs, d.id);
    if(d.family){
      if(d.family.kind==="base")d.family.lineage??=d.family.group;
      d.family.group=id(families,d.family.group);
    }
    if (d.project) {
      if(d.project.familySource)d.project.familySource=id(families,d.project.familySource);
      d.project.id = id(projects, d.project.id);
      if (d.project.source) d.project.source = id(docs, d.project.source);
    }
    for (const b of d.bindings ?? []) b.source = id(docs, b.source);
    for (const p of d.items) {
      if (p.reference) p.reference.doc = id(docs, p.reference.doc);
      if (p.setLink) p.setLink.id = linked(sets,occupiedSets,p.setLink.id,p.title);
      if (p.assetLink) p.assetLink.id = linked(assets,occupied,p.assetLink.id,p.title);
    }
    for (const tile of d.atlas?.tiles ?? []) {
      if(tile.partLink)tile.partLink.id=linked(parts,occupiedParts,tile.partLink.id,tile.title);
    }
    for (const s of d.setup?.supplies ?? [])
      if (s.stockId) s.stockId = id(stock, s.stockId);
    return d;
  }
  const next = structuredClone(local);
  const incoming = structuredClone(a.personal);
  for (const r of incoming.stock) {
    const same = next.stock.find((v) => v.id === r.id);
    if (!same) next.stock.push(r);
    if (!same || (same.name === r.name && same.count === r.count))
      stock.set(r.id, r.id);
    else next.stock.push({ ...r, id: id(stock, r.id) });
  }
  const known = new Set(next.library.map((x) => JSON.stringify(x)));
  const conflicts: string[] = [];
  const occupied = new Set(next.library.flatMap(r=>r.card?[r.card.id]:[]));
  const occupiedSets = new Set(next.library.flatMap(r=>r.set?[r.set.id]:[]));
  const occupiedParts = new Set(next.library.flatMap(r=>r.part?[r.part.id]:[]));
  const occupiedStrategies = new Set(next.library.flatMap(r=>r.strategy?[r.strategy.id]:[]));
  const occupiedBehaviors = new Set(next.library.flatMap(r=>r.behavior?[r.behavior.id]:[]));
  const restored = new Set(a.rows.map(r=>r.doc.id));
  for (const entry of incoming.library) {
    const r = entry;
    const asset = r.card ?? r.set ?? r.part;
    const ids = r.card ? assets : r.set ? sets : parts;
    const original = asset?.id;
    // Mark a known, identical asset as present, including the deduplicated
    // case where there is no restored source document.
    if (asset && original && !restored.has(asset.source.doc) && known.has(JSON.stringify(r))) {
      ids.set(original, original);
      continue;
    }
    if (r.card) {
      // A restored source is a new document. Never let it publish to an
      // existing collection, even when the two snapshots look identical.
      const source=r.card.source;
      if (restored.has(source.doc)) source.doc=id(docs,source.doc);
      if (known.has(JSON.stringify(r))) continue;
      if (occupied.has(r.card.id)) {
        conflicts.push("卡牌已另存 · "+r.name);
        r.card.id=id(assets,r.card.id);
      }
      occupied.add(r.card.id);
    } else if (r.set) {
      const source=r.set.source;
      if (restored.has(source.doc)) source.doc=id(docs,source.doc);
      if (r.previousSet) r.previousSet.set.source.doc=source.doc;
      if (known.has(JSON.stringify(r))) continue;
      if (occupiedSets.has(r.set.id)) {
        conflicts.push("整组已另存 · "+r.name);
        r.set.id=id(sets,r.set.id);
        if (r.previousSet) r.previousSet.set.id=r.set.id;
      }
      occupiedSets.add(r.set.id);
    } else if (r.part) {
      const source=r.part.source;
      if(restored.has(source.doc))source.doc=id(docs,source.doc);
      if(r.previousPart)r.previousPart.part.source.doc=source.doc;
      if(known.has(JSON.stringify(r)))continue;
      if(occupiedParts.has(r.part.id)){
        conflicts.push("配件已另存 · "+r.name);
        r.part.id=id(parts,r.part.id);
        if(r.previousPart)r.previousPart.part.id=r.part.id;
      }
      occupiedParts.add(r.part.id);
    } else if (r.strategy) {
      const source=r.strategy.source;
      if(restored.has(source.doc))source.doc=id(docs,source.doc);
      if(known.has(JSON.stringify(r)))continue;
      if(occupiedStrategies.has(r.strategy.id)){
        conflicts.push("策略已另存 · "+r.name);
        r.strategy.id=id(strategies,r.strategy.id);
      }
      occupiedStrategies.add(r.strategy.id);
    } else if (r.behavior) {
      const source=r.behavior.source;
      if(restored.has(source.doc))source.doc=id(docs,source.doc);
      if(known.has(JSON.stringify(r)))continue;
      if(occupiedBehaviors.has(r.behavior.id)){
        conflicts.push("行为已另存 · "+r.name);
        r.behavior.id=id(behaviors,r.behavior.id);
      }
      occupiedBehaviors.add(r.behavior.id);
    } else if (known.has(JSON.stringify(r))) continue;
    if (asset && original) ids.set(original, asset.id);
    next.library.push(r);
  }
  function merge<T extends { id: string; title: string }>(
    items: T[],
    extra: T[],
  ) {
    for (const item of extra) {
      const prev = items.find((v) => v.id === item.id);
      if (!prev) items.push(item);
      else if (JSON.stringify(prev) !== JSON.stringify(item))
        conflicts.push(item.title);
    }
  }
  const existing = new Set(next.resources.packs.map((p) => p.id));
  merge(next.resources.packs, incoming.resources.packs);
  merge(next.calculators, incoming.calculators);
  next.resources.stars = [
    ...new Set([...next.resources.stars, ...incoming.resources.stars]),
  ];
  next.resources.disabled = [
    ...new Set([
      ...next.resources.disabled,
      ...incoming.resources.disabled.filter((k) => !existing.has(k)),
    ]),
  ];
  if (withSpace) next.space = incoming.space;
  const rows = a.rows.map((r) => ({
    doc: remap(structuredClone(r.doc)),
    history: r.history.map((v) => ({
      ...v,
      data: JSON.stringify(remap(JSON.parse(v.data))),
    })),
  }));
  return { rows, next, conflicts };
}
