import type { Draft, Piece } from "./model.ts";
import { kinds, layoutValid, libraryValid, type Layout } from "./layout.ts";
import { baseBack } from "./press.ts";
import { countResult, editCount, evaluate } from "./variables.ts";

// Card data is self-contained. Stock, production history, placement and the
// original document's bindings must never become dependencies of another game.
export type CardData = {
  title: string;
  text: string;
  price: number;
  n: number;
  pile: string;
  category: string;
  layout?: Layout;
  back?: Layout;
};
export type CardAsset = {
  id: string;
  version: number;
  source: { doc: string; item: string; title: string };
  data: CardData;
};
type Media = Record<string, string>;
export type CardEntry = { name: string; media: Media; card: CardAsset };
export type CardLink = { id: string; version: number; base: CardData };
export type CardKey = keyof CardData;
export type CardChange = {
  key: CardKey;
  label: string;
  local: string;
  incoming: string;
  edited: boolean;
  changed: boolean;
};
const labels: Record<CardKey, string> = {
  title: "卡名", text: "效果", price: "价格", n: "基础张数", pile: "牌堆",
  category: "类别", layout: "正面排版", back: "背面排版",
};
const fields = Object.keys(labels) as CardKey[];
const faceKeys = ["width", "height", "layers"];
const layerKeys = ["kind", "x", "y", "w", "h", "text", "color", "size", "hidden", "points"];
const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value));
const isId = (s: unknown) =>
  typeof s === "string" && !!s.trim() && !(s in Object.prototype);
const positive = (n: number, max = Number.MAX_SAFE_INTEGER) =>
  Number.isSafeInteger(n) && n > 0 && n <= max;
const shape = (x: unknown, keys: readonly string[]) =>
  !!x && typeof x === "object" && !Array.isArray(x) &&
  Object.keys(x).every(key => keys.includes(key));

function imageKeys(data: CardData) {
  const keys = new Set<string>();
  for (const face of [data.layout, data.back])
    for (const l of face?.layers ?? [])
      if (l.kind === "image") keys.add(l.text);
  return keys;
}
function validData(v: CardData, media?: Media) {
  if (!shape(v, fields) || typeof v.title !== "string" ||
    typeof v.text !== "string" || typeof v.pile !== "string" ||
    typeof v.category !== "string" || !positive(v.price, 9999) ||
    !positive(v.n, 99)) return false;
  // Older JSON exporters prune images used only in a superseded baseline.
  // Such ids are comparison tokens only. Actual card and library images
  // must always pass the ordinary layout and media checks.
  const images: Media = media ?? Object.create(null);
  for (const face of [v.layout, v.back]) {
    if (face === undefined) continue;
    if (!shape(face, faceKeys) ||
      !Array.isArray(face.layers) || face.layers.length > 64) return false;
    for (const l of face.layers) {
      if (!shape(l, layerKeys) ||
        (l.points !== undefined && l.kind !== "poly")) return false;
      if (l.kind === "image") {
        if (!isId(l.text)) return false;
        if (!media) images[l.text] = "";
      }
    }
    if (!layoutValid(face, { media: images } as Draft)) return false;
  }
  return true;
}
export function validCardAsset(card: unknown, media: Media): card is CardAsset {
  const c = card as CardAsset;
  if (!shape(c, ["id", "version", "source", "data"]) ||
    !isId(c.id) || !positive(c.version) ||
    !shape(c.source, ["doc", "item", "title"]) ||
    !isId(c.source.doc) || !isId(c.source.item) ||
    typeof c.source.title !== "string" || !media ||
    !libraryValid({ media } as Draft) || !validData(c.data, media)) return false;
  const used = imageKeys(c.data);
  return Object.keys(media).every(id => used.has(id));
}
export function validCardLink(link: CardLink) {
  return shape(link, ["id", "version", "base"]) &&
    isId(link.id) && positive(link.version) && validData(link.base);
}

// Keep the local price expression editable, including price multipliers.
// Resolve document-specific variables once without flattening card fields.
function materialize(d: Draft, text: string) {
  return text.replace(/\{([^{}]{1,64})\}/gu, (raw, key: string) => {
    if (/^价格(?:\s*[*×+-]|$)/u.test(key.trim())) return raw;
    return String(evaluate(d, key) ?? raw);
  });
}
export function collectCard(d: Draft, p: Piece, previous?: CardAsset): CardEntry {
  if (p.kind !== "card" || !d.items.includes(p))
    throw Error("请先在当前作品中选择一张卡牌。");
  if (previous && (!isId(previous.id) || !positive(previous.version)))
    throw Error("原资产的版本标识无效。");
  if (previous && (previous.source?.doc !== d.id || previous.source?.item !== p.id))
    throw Error("请从原作品的同一张卡牌发布新版，或另存为独立资产。");
  const data: CardData = {
    title: p.title, text: materialize(d, p.text), price: p.price ?? d.price,
    n: p.countLink && !p.countLink.override ?
      countResult(d, p.countLink.formula) ?? p.n : p.n,
    pile: p.pile ?? "", category: p.category ?? "",
  };
  // A bound template's actual printed layout already lives on the card and
  // may contain local changes. Copy it, never the template's original.
  if (p.layout) data.layout = clone(p.layout);
  const back = p.back ?? d.back ?? (d.press && d.press.flip !== "single" ? baseBack() : undefined);
  if (back) data.back = clone(back);
  for (const face of [data.layout, data.back])
    for (const l of face?.layers ?? [])
      if (l.kind === "text") l.text = materialize(d, l.text);
  const media: Media = {};
  for (const key of imageKeys(data)) {
    if (!d.media || !Object.hasOwn(d.media, key)) throw Error("卡牌图片缺失，未写入资料库。");
    media[key] = d.media[key];
  }
  const card: CardAsset = {
    id: previous ? previous.id : crypto.randomUUID(),
    version: previous ? previous.version + 1 : 1,
    source: { doc: d.id, item: p.id, title: d.title },
    data,
  };
  if (!validCardAsset(card, media)) throw Error("卡牌、排版或图片无效，未写入资料库。");
  return { name: p.title.trim() || "未命名卡牌", card, media };
}

// Resolve image ids by content in a private staging area. Inspection does not
// write to either document. Publishing a different image under an old id
// cannot silently replace a picture that another local card still uses.
function stage(d: Draft, entry: CardEntry, previous?: CardData) {
  const { card, media } = entry;
  if (!validCardAsset(card, media)) throw Error("卡牌资产或配图无效。");
  const base = clone(card.data);
  const added: Media = {};
  if (Object.keys(media).length) {
    const ids = new Map(Object.entries(d.media ?? {}).map(([id, url]) => [url, id]));
    // Imported libraries may contain the same image under several keys.
    // Prefer the reviewed key to avoid a spurious layout change or reprint.
    if (previous)
      for (const id of imageKeys(previous))
        if (d.media?.[id]) ids.set(d.media[id], id);
    for (const face of [base.layout, base.back]) {
      for (const layer of face?.layers ?? []) {
        if (layer.kind !== "image") continue;
        const url = media[layer.text];
        let key = ids.get(url);
        if (!key) {
          key = crypto.randomUUID();
          ids.set(url, key);
          added[key] = url;
        }
        layer.text = key;
      }
    }
  }
  return {
    link: { id: card.id, version: card.version, base },
    commitImages() {
      if (Object.keys(added).length) Object.assign((d.media ??= {}), added);
    },
  };
}
export function insertCard(d: Draft, entry: CardEntry, linked: boolean): Piece {
  const { link, commitImages } = stage(d, entry);
  const index = d.items.length;
  const p: Piece = {
    id: crypto.randomUUID(), kind: "card",
    x: 40 + (index % 4) * 250, y: 80 + Math.floor(index / 4) * 180,
    ...clone(link.base),
  };
  if (linked) p.assetLink = link;
  commitImages();
  d.items.push(p);
  // Return the observed item when the document is a Vue reactive proxy.
  return d.items[index];
}
function compareStage(d: Draft, p: Piece, entry: CardEntry) {
  const old = p.assetLink;
  if (p.kind !== "card" || !old || !validCardLink(old) ||
    !d.items.includes(p) || old.id !== entry.card?.id)
    throw Error("请重新选择这张卡牌引用和对应的来源。");
  if (old.version > entry.card.version)
    throw Error("资料库中的来源较旧，已保留当前卡牌。");
  return { old, ...stage(d, entry, old.base) };
}

function display(key: CardKey, value: CardData[CardKey] | null) {
  if (key === "layout" || key === "back") {
    const v = value as Layout | undefined;
    if (!v) return key === "layout" ? "默认正面" : "沿用作品背面";
    const images = v.layers.filter(l => l.kind === "image").length;
    return v.width + " × " + v.height + " mm · " + v.layers.length + " 层" +
      (images ? " · " + images + " 张图" : "");
  }
  if (key === "n") return value + " 张";
  if (key === "pile" && !value) return "主牌堆";
  return String(value || "空白");
}
// Compare design values, independent of JSON property order. If dimensions
// and layer counts match, show what actually changed on the first differing layer.
const order = [...faceKeys, ...layerKeys];
const token = (v: CardData[CardKey] | null) => JSON.stringify(v, order);
function layerDifference(a?: Layout, b?: Layout) {
  if (!a || !b || a.width !== b.width || a.height !== b.height ||
    a.layers.length !== b.layers.length) return;
  for (let i = 0; i < a.layers.length; i++) {
    const x = a.layers[i], y = b.layers[i];
    const pair = (left: string, right: string) =>
      [left, right].map(s => "第 " + (i + 1) + " 层 · " + s);
    if (x.kind !== y.kind) return pair(kinds[x.kind], kinds[y.kind]);
    if (x.hidden !== y.hidden) return pair(x.hidden ? "隐藏" : "显示", y.hidden ? "隐藏" : "显示");
    if (x.text !== y.text)
      return x.kind === "image" ? pair("当前配图", "来源配图") : pair(x.text || "空白", y.text || "空白");
    if (x.color !== y.color) return pair(x.color, y.color);
    if (x.size !== y.size) return pair("字号 " + x.size, "字号 " + y.size);
    if (JSON.stringify(x.points) !== JSON.stringify(y.points)) return pair("当前轮廓", "来源轮廓");
    for (const k of ["x", "y", "w", "h"] as const) {
      const name = { x: "横向位置", y: "纵向位置", w: "宽度", h: "高度" }[k];
      if (x[k] !== y[k]) return pair(name + " " + x[k] + "%", name + " " + y[k] + "%");
    }
  }
}
export function cardChanges(d: Draft, p: Piece, entry: CardEntry): CardChange[] {
  const { old, link } = compareStage(d, p, entry);
  const rows: CardChange[] = [];
  for (const key of fields) {
    const local = key === "pile" || key === "category" ? p[key] ?? "" : p[key];
    const binding = key === "n" && p.countLink ? (p.countLink.override ? "局部覆盖 · " : "公式 · ") :
      key === "layout" && p.templateId ? "模板 · " : "";
    const before = token(old.base[key]);
    const here = token(local);
    const incoming = token(link.base[key]);
    if (!binding && here === incoming) continue;
    const detail = key === "layout" || key === "back"
      ? layerDifference(p[key], link.base[key]) : undefined;
    rows.push({
      key,
      label: labels[key],
      local: local === null ? "共享价格 · " + d.price : binding + (detail?.[0] ?? display(key, local)),
      incoming: detail?.[1] ?? display(key, link.base[key]),
      edited: !!binding || here !== before,
      changed: before !== incoming,
    });
  }
  return rows;
}
export function applyCardUpdate(d: Draft, p: Piece, entry: CardEntry, keys: readonly CardKey[]) {
  if (!Array.isArray(keys) || keys.some(k => typeof k !== "string" || !Object.hasOwn(labels, k)))
    throw Error("请选择有效的卡牌字段。");
  const { link, commitImages } = compareStage(d, p, entry);
  // The baseline tracks the last reviewed source, including declined fields.
  // Unchecked differences therefore remain local overrides on future updates.
  const data = clone(link.base);
  commitImages();
  for (const key of new Set<CardKey>(keys)) {
    switch (key) {
      case "layout":
        delete p.templateId;
        if (data.layout) p.layout = data.layout;
        else delete p.layout;
        break;
      case "back":
        if (data.back) p.back = data.back;
        else delete p.back;
        break;
      case "n": editCount(p, data.n); break;
      case "price": p.price = data.price; break;
      default: p[key] = data[key];
    }
  }
  p.assetLink = link;
}
export function detachCard(p: Piece) {
  delete p.assetLink;
}
