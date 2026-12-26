import { copy, design, locked, type Game } from "./family.ts";
import { checkFamily, type FamilyCheck } from "./familyCheck.ts";
import { mergeDesign, type FamilyChange } from "./familyMerge.ts";
import { validTag } from "./familyTag.ts";
import { validateDraft, type Draft } from "./model.ts";

export type SyncChoice = "keep" | "take";
export type SyncChoices = Record<string, SyncChoice>;
export type SyncRow = {
  key: string;
  group: string;
  label: string;
  before: string;
  current: string;
  incoming: string;
  conflict: boolean;
  remove: boolean;
  choice?: SyncChoice;
};
export type SyncPreview = {
  rows: SyncRow[];
  check: FamilyCheck;
  draft: Game;
  pending: number;
  taken: number;
  ready: boolean;
  stamp: string;
};

export function batchSync(rows: readonly SyncRow[], choices: SyncChoices,
  group: string | undefined, action: SyncChoice): SyncChoices {
  const next = { ...choices };
  for (const row of rows) {
    if (group !== undefined && group !== row.group) continue;
    if (action === "take" && (row.conflict || row.remove)) continue;
    next[row.key] = action;
  }
  return next;
}

function participants(base: Game, target: Game, source: Game) {
  if (base.family?.kind !== "base" || [base, target, source].some(g =>
    !g.family || !validTag(g.family, d => validateDraft(d, true)) ||
    g.family.group !== base.family.group || g.family.edition !== base.family.edition ||
    g.family.name !== base.family.name ||
    (g.family.kind === "base" ? g.id !== base.id || g.family.lock !== base.family.lock : g.id === base.id)
  )) throw Error("请从同一家族、同一基础版本中选择作品。");
  if (target.family.kind === "mix") throw Error("请打开基础稿或成员更新资产，保留已存组合。");
  if (target.id === source.id || target.family.key === source.family.key)
    throw Error("请选择本稿以外的来源。");
}

// A renamed sequence, a reordered list or a change to the active profile may
// collapse a set of changes into one atom. Never bulk-accept a lost member.
function removal(c: FamilyChange, incoming: string, current: Draft, source: Draft) {
  if (incoming === "移除") return true;
  const path: string[] = JSON.parse(c.key);
  if (path[0] === "atlas" && (path[1] === "square" || path[1] === "hex")) {
    const a = current.atlas?.[path[1]], b = source.atlas?.[path[1]];
    const k = Number(path[2]);
    return path.length === 3 ? !!a?.[k] && !b?.[k] :
      !!a?.some((id, i) => id && !b?.[i]);
  }
  if (path.length === 1 && path[0] === "setup" && current.setup) {
    const now = source.setup;
    if (!now || current.setup.supplies.some(a => !now.supplies.some(b => a.id === b.id)) ||
        current.setup.profiles.some(a => !now.profiles.some(b => a.name === b.name)) ||
        current.table && !source.table) return true;
  }
  // When individual entries cannot be matched reliably the entire list is
  // replaced. Treat nonempty replacements as potentially destructive.
  const list = ["items","links","routes","ink","variables","chapters","terms","templates","assets",
    "methods","tiles","profiles","supplies","resources","phases","moves","effects","triggers",
    "floors","recycle","hidden","muted","skip"];
  if (list.includes(path.at(-1)!) && c.before !== "无" && !c.before.startsWith("0 项") &&
      (path.length === 1 || path.length % 2 === 0 && ["sequence","stage","setup","atlas"].includes(path[0])))
    return true;
  return incoming === "空白" && c.before !== "无" && c.before !== "空白";
}

// Only the detached design crosses the family boundary. Reattach private
// metadata by stable object IDs, never by position or by a display name.
function reattach(target: Game, merged: Draft) {
  const next = copy(target);
  const errors: string[] = [];
  const items = new Map(next.items.map(p => [p.id, p]));
  for (const p of merged.items) {
    const old = items.get(p.id);
    if (old?.reference) p.reference = old.reference;
    if (old?.assetLink) p.assetLink = old.assetLink;
    if (old?.setLink) p.setLink = old.setLink;
  }
  const tiles = new Map(next.atlas?.tiles.map(t => [t.id, t]));
  for (const t of merged.atlas?.tiles ?? []) {
    const prior = tiles.get(t.id)?.partLink;
    if (prior) t.partLink = prior;
  }
  const supplies = new Map(merged.setup?.supplies.map(s => [s.id, s]));
  for (const old of next.setup?.supplies ?? []) {
    const s = supplies.get(old.id);
    if (s) {
      s.own = old.own;
      s.borrow = old.borrow;
      s.other = old.other;
      if (old.stockId !== undefined) s.stockId = old.stockId;
    } else if (old.stockId || old.own || old.borrow || old.other) {
      errors.push(old.name + " · 本稿有库存或借用记录，请保留该物资或先核对库存。");
    }
  }
  if (merged.sequence) {
    if (next.sequence?.run) merged.sequence.run = next.sequence.run;
    if (next.sequence?.branches) merged.sequence.branches = next.sequence.branches;
  } else if (next.sequence?.run || next.sequence?.branches?.length) {
    errors.push("本稿保留局内回放，请保留机制流程。");
  }
  for (const k of ["price","coins","items","links","rules","setup","sequence","arena","table",
    "chapters","terms","atlas","ink","routes","back","press","variables","methods","stage",
    "media","assets","templates"] as const) {
    if (merged[k] === undefined) delete next[k];
    else Reflect.set(next, k, merged[k]);
  }
  return { next, errors };
}

export function previewSync(base: Game, target: Game, source: Game,
  choices: SyncChoices = {}): SyncPreview {
  participants(base, target, source);
  const root = locked(base), current = design(target), incoming = design(source);
  const layers = [
    { id: "current", name: target.title, draft: current },
    { id: "source", name: source.title, draft: incoming },
  ];
  const merge = mergeDesign(root, layers);
  const conflicts = new Set(merge.conflicts.map(c => c.key));
  const rows: SyncRow[] = [], resolutions: Record<string, string> = {};
  for (const c of merge.changes) {
    const update = c.options.find(o => o.id === "source");
    const local = c.options.find(o => o.id === "current");
    const conflict = conflicts.has(c.key);
    // Target-only and identically edited fields are already correct.
    if (!update || local && !conflict) continue;
    const remove = removal(c, update.value, current, incoming);
    const requested = Object.hasOwn(choices, c.key) ? choices[c.key] : undefined;
    const choice = requested === "keep" || requested === "take" ? requested :
      conflict ? undefined : remove ? "keep" : "take";
    const { key, group, label, before } = c;
    rows.push({key,group,label,before,current:local?.value ?? before,incoming:update.value,
      conflict,remove,choice});
    // Unresolved conflicts preview the existing target, not the locked edition.
    const id = choice === "take" ? "source" : local ? "current" : "base";
    if (c.chosen !== id) resolutions[key] = id;
  }
  const merged = Object.keys(resolutions).length ? mergeDesign(root,layers,resolutions).draft : merge.draft;
  const { next, errors } = reattach(target, merged);
  const check = checkFamily(target, next);
  // Here the comparison is to the target draft, not the family baseline.
  check.warnings = check.warnings.map(msg => msg.replace("基础稿已有 · ", "本稿已有 · "));
  check.errors.push(...errors);
  const pending = rows.filter(r => !r.choice).length;
  const taken = rows.filter(r => r.choice === "take").length;
  const ready = !pending && taken > 0 && !check.errors.length;
  // Compare full inputs, not the clipped values displayed in the review list.
  const stamp = JSON.stringify([base.id, base.family.lock, target, source.id,
    source.family.key, incoming, rows.map(r => r.choice)]);
  return { rows, check, draft: next, pending, taken, ready, stamp };
}

export function applySync(base: Game, target: Game, source: Game, choices: SyncChoices,
  approved: SyncPreview): Game {
  const fresh = previewSync(base, target, source, choices);
  if (fresh.stamp !== approved.stamp) throw Error("来源、本稿或选择已变化，请重新预览。");
  if (fresh.pending) throw Error("请逐项选择保留本稿或采用来源。");
  if (fresh.check.errors.length) throw Error(fresh.check.errors[0]);
  if (!fresh.taken) throw Error("没有选择需要更新的资产。");
  return validateDraft(fresh.draft, true) as Game;
}
