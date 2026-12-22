import test from "node:test";
import assert from "node:assert/strict";
import { reactive } from "vue";
import { create, imported, manifestRow, resolved, validateDraft } from "../src/model.ts";
import { initialLayout, layer, expand } from "../src/layout.ts";
import { backFace } from "../src/press.ts";
import { bind } from "../src/batch.ts";
import { bundle, unpack } from "../src/project.ts";
import {
  collectCard, insertCard, cardChanges, applyCardUpdate, detachCard, validCardAsset,
} from "../src/cardAsset.ts";

const imageA = "data:image/png;base64,YWJj";
const imageB = "data:image/webp;base64,ZGVm";
const imageC = "data:image/jpeg;base64,Z2hp";
const automatic = rows => rows.filter(row => row.changed && !row.edited).map(row => row.key);
const local = d => validateDraft(JSON.parse(JSON.stringify(d)), true);

function fixture() {
  const d = create(1);
  d.title = "雪线远征";
  d.price = 3;
  d.variables = [{ name: "寒潮", value: 4 }];
  d.media = { icon: imageA, snow: imageB, unused: imageC };
  d.press = { flip: "long", bleed: 2, marks: true };
  const p = d.items[0];
  Object.assign(p, {
    title: "风雪", text: "支付 {价格×2+1} 枚金币，补给 -{寒潮+1}。",
    pile: "天气", category: "事件", n: 2,
  });
  d.templates = [{ name: "天气", layout: initialLayout() }];
  bind(p, d.templates[0]);
  p.layout.layers.push(layer("image", "icon"), layer("text", "天气 {寒潮} · {价格}"));
  d.back = initialLayout();
  d.back.layers.push(layer("image", "snow"), layer("text", "代价 {价格-1}"));
  d.made[p.id] = { n: 2, key: manifestRow(d, p).key };
  return [d, p];
}

test("card snapshot resolves custom variables once, preserving price formulas and actual template overrides", () => {
  const [d, p] = fixture();
  const original = JSON.stringify(d);
  const entry = collectCard(d, p);
  const { card, media } = entry;
  assert.equal(JSON.stringify(d), original);
  assert.equal(card.version, 1);
  assert.deepEqual(card.source, { doc: d.id, item: p.id, title: d.title });
  assert.equal(card.data.price, 3);
  assert.equal(card.data.text, "支付 {价格×2+1} 枚金币，补给 -5。");
  assert.equal(card.data.layout.layers.at(-1).text, "天气 4 · {价格}");
  assert.equal(card.data.back.layers.at(-1).text, "代价 {价格-1}");
  assert.deepEqual(media, { icon: imageA, snow: imageB });
  assert.ok(validCardAsset(card, media));
  p.layout.layers.pop();
  d.back.layers.pop();
  d.media.icon = imageC;
  assert.equal(card.data.layout.layers.at(-1).text, "天气 4 · {价格}");
  assert.equal(card.data.back.layers.at(-1).text, "代价 {价格-1}");
  assert.equal(media.icon, imageA);
});

test("copy and reference independently materialize both faces, deduplicate and avoid colliding image ids", () => {
  const [d, p] = fixture();
  const entry = collectCard(d, p);
  const target = create(8);
  target.price = 9;
  target.variables = [{ name: "寒潮", value: 8 }];
  target.media = { icon: imageC, alias: imageB };
  const copy = insertCard(target, entry, false);
  const linked = insertCard(target, entry, true);
  assert.notEqual(linked.id, copy.id);
  assert.notEqual(linked.id, p.id);
  assert.equal(copy.assetLink, undefined);
  assert.equal(linked.assetLink.id, entry.card.id);
  assert.equal(linked.templateId, undefined);
  assert.equal(linked.countLink, undefined);
  assert.equal(linked.sourceId, undefined);
  assert.equal(target.media.icon, imageC);
  assert.equal(Object.keys(target.media).length, 3);
  assert.equal(target.media[linked.layout.layers.at(-2).text], imageA);
  assert.equal(linked.back.layers.at(-2).text, "alias");
  assert.equal(manifestRow(target, linked).n, 2);
  assert.deepEqual(cardChanges(target, linked, entry), []);
  copy.layout.layers[0].color = "#ff0000";
  assert.notEqual(copy.layout.layers[0].color, linked.layout.layers[0].color);
  assert.equal(resolved(target, linked), "支付 7 枚金币，补给 -5。");
  linked.price = null;
  assert.equal(resolved(target, linked), "支付 19 枚金币，补给 -5。");
  assert.equal(expand(target, linked).layers.at(-1).text, "天气 4 · 9");
  assert.equal(backFace(target, linked).layers.at(-1).text, "代价 8");
  assert.equal(linked.assetLink.base.price, 3);
  local(target);
});

test("publishing, preview and selective three-way update protect local values across versions", () => {
  const [d, p] = fixture();
  const first = collectCard(d, p);
  const target = create(8);
  const linked = insertCard(target, first, true);
  const pos = [linked.x, linked.y, linked.id];
  linked.price = 8;
  linked.pile = "遭遇";
  linked.layout.layers[0].color = "#ff0000";
  assert.notEqual(linked.assetLink.base.layout.layers[0].color, "#ff0000");
  Object.assign(p, { title: "暴雪", text: "弃掉 {价格} 张。", price: 5, n: 3 });
  p.layout.layers[0].color = "#abcdef";
  d.media.snow = imageC;
  const second = collectCard(d, p, first.card);
  assert.equal(second.card.id, first.card.id);
  assert.equal(second.card.version, 2);
  assert.equal(first.card.version, 1);
  const before = JSON.stringify(target);
  const rows = cardChanges(target, linked, second);
  assert.equal(JSON.stringify(target), before);
  assert.deepEqual(automatic(rows), ["title", "text", "n", "back"]);
  assert.deepEqual(rows.filter(r => r.edited).map(r => r.key), ["price", "pile", "layout"]);
  assert.equal(rows.find(r => r.key === "pile").changed, false);
  assert.match(rows.find(r => r.key === "layout").local, /#ff0000/);
  assert.match(rows.find(r => r.key === "layout").incoming, /#abcdef/);
  assert.match(rows.find(r => r.key === "back").incoming, /来源配图/);
  applyCardUpdate(target, linked, second, automatic(rows));
  assert.deepEqual([linked.title, linked.text, linked.n], ["暴雪", "弃掉 {价格} 张。", 3]);
  assert.equal(linked.layout.layers[0].color, "#ff0000");
  assert.equal(target.media[linked.back.layers.at(-2).text], imageC);
  assert.deepEqual([linked.price, linked.pile], [8, "遭遇"]);
  assert.deepEqual([linked.x, linked.y, linked.id], pos);
  assert.equal(linked.assetLink.version, 2);
  assert.deepEqual(automatic(cardChanges(target, linked, second)), []);
  applyCardUpdate(target, linked, second, ["layout"]);
  assert.equal(linked.layout.layers[0].color, "#abcdef");
  p.price = 6;
  const third = collectCard(d, p, second.card);
  assert.deepEqual(automatic(cardChanges(target, linked, third)), []);
  applyCardUpdate(target, linked, third, ["price"]);
  assert.equal(linked.price, 6);
  assert.equal(linked.pile, "遭遇");
  local(target);
});

test("formula counts, target template and shared price are deliberate bindings even when the numbers match", () => {
  const [d, p] = fixture();
  p.countLink = { formula: "寒潮" };
  const initial = collectCard(d, p);
  const target = create(8);
  const linked = insertCard(target, initial, true);
  assert.equal(linked.n, 4);
  target.price = 3;
  linked.price = null;
  linked.countLink = { formula: "价格+1" };
  target.templates = [{ name: "本地排版", layout: structuredClone(linked.layout) }];
  bind(linked, target.templates[0]);
  p.price = 2;
  p.countLink = { formula: "价格" };
  p.layout.layers[0].color = "#123456";
  const updated = collectCard(d, p, initial.card);
  const rows = cardChanges(target, linked, updated);
  assert.deepEqual(automatic(rows), []);
  assert.deepEqual(rows.filter(r => r.edited).map(r => r.key), ["price", "n", "layout"]);
  applyCardUpdate(target, linked, updated, []);
  assert.equal(linked.price, null);
  assert.equal(linked.n, 4);
  assert.ok(linked.templateId);
  applyCardUpdate(target, linked, updated, ["price", "n", "layout"]);
  assert.equal(linked.templateId, undefined);
  assert.equal(linked.countLink.override, true);
  assert.equal(linked.price, 2);
  assert.equal(linked.n, 3);
  assert.equal(local(target).items[0].n, 3);
});

test("review metadata and pile-only updates do not cause reprints; quantity and visible layout follow manifest rules", () => {
  const [d, p] = fixture();
  let src = collectCard(d, p);
  const target = create(8);
  const linked = insertCard(target, src, true);
  target.made[linked.id] = { n: 2, key: manifestRow(target, linked).key };
  function publish(change, keys) {
    Object.assign(p, change);
    src = collectCard(d, p, src.card);
    applyCardUpdate(target, linked, src, keys);
    return manifestRow(target, linked).n;
  }
  assert.equal(publish({ pile: "危机" }, ["pile"]), 0);
  assert.equal(publish({ title: "风暴" }, []), 0);
  assert.equal(publish({ n: 5 }, ["n"]), 3);
  assert.equal(publish({ layout: undefined }, ["layout"]), 5);
  assert.equal(linked.title, "风雪");
  assert.equal(linked.layout, undefined);
  const key = manifestRow(target, linked).key;
  detachCard(linked);
  assert.equal(linked.assetLink, undefined);
  assert.equal(manifestRow(target, linked).key, key);
  assert.throws(() => cardChanges(target, linked, src));
});

test("a linked card can reopen from v1 JSON or a project without access to the original library", () => {
  const [d, p] = fixture();
  const entry = collectCard(d, p);
  const target = create(8);
  const linked = insertCard(target, entry, true);
  const raw = JSON.stringify(target);
  for (const copy of [imported(raw), unpack(bundle("风暴扩展", [target]))[0]]) {
    const row = copy.items[0];
    assert.equal(row.assetLink.id, entry.card.id);
    assert.deepEqual(cardChanges(copy, row, entry), []);
    assert.equal(manifestRow(copy, row).key, manifestRow(target, linked).key);
    detachCard(row);
    assert.equal(resolved(copy, row), resolved(target, linked));
    local(copy);
  }
  // 1.2.1 drops images used only by an overridden baseline when exporting JSON.
  const key = linked.layout.layers.at(-2).text;
  delete linked.layout;
  delete target.media[key];
  const reopened = imported(JSON.stringify(target));
  const card = reopened.items[0];
  assert.equal(cardChanges(reopened, card, entry)[0].edited, true);
  applyCardUpdate(reopened, card, entry, ["layout"]);
  assert.equal(reopened.media[card.layout.layers.at(-2).text], imageA);
  local(reopened);
});

test("asset validation rejects missing, corrupt or unreferenced media and malformed revisions without writes", () => {
  const [d, p] = fixture();
  const good = collectCard(d, p);
  const target = create(8);
  const linked = insertCard(target, good, true);
  const before = JSON.stringify(target);
  for (const corrupt of [
    r => delete r.media.icon,
    r => r.media.snow = "https://example.invalid/image",
    r => r.media.unused = imageC,
    r => r.card.version = 0,
    r => r.card.id = "__proto__",
    r => r.card.source.doc = null,
    r => r.card.data.n = 100,
    r => r.card.data.price = null,
    r => r.card.data.layout.layers[0].kind = "code",
    r => r.card.data.back.layers[0].text = {},
    r => r.card.data.extra = "unknown",
  ]) {
    const bad = structuredClone(good);
    corrupt(bad);
    assert.equal(validCardAsset(bad.card, bad.media), false);
    assert.throws(() => insertCard(target, bad, true));
    assert.throws(() => applyCardUpdate(target, linked, bad, ["price"]));
    assert.equal(JSON.stringify(target), before);
  }
  assert.throws(() => applyCardUpdate(target, linked, good, ["title", "id"]));
  assert.throws(() => applyCardUpdate(target, linked, collectCard(d, p), ["title"]));
  assert.equal(JSON.stringify(target), before);
  const broken = JSON.parse(before);
  broken.items[0].assetLink.base.layout.layers[0].color = "bad";
  assert.throws(() => local(broken));
  broken.items[0].assetLink = null;
  assert.throws(() => local(broken));
});

test("reject downgrades and stale target objects, keep reactive edits on the active card", () => {
  const [d, p] = fixture();
  const old = collectCard(d, p);
  const target = reactive(create(8));
  const linked = insertCard(target, old, true);
  p.title = "雷雨";
  const next = collectCard(d, p, old.card);
  assert.equal(linked, target.items[0]);
  applyCardUpdate(target, linked, next, ["title"]);
  assert.equal(target.items[0].title, "雷雨");
  assert.throws(() => applyCardUpdate(target, linked, old, ["title"]));
  target.items.splice(0, 1);
  assert.throws(() => applyCardUpdate(target, linked, next, ["title"]));
});

test("a different JSON key order and duplicate local images have no visual impact", () => {
  const [d, p] = fixture();
  const first = collectCard(d, p);
  const target = create(8);
  const card = insertCard(target, first, true);
  const before = manifestRow(target, card).key;
  target.media.alias = imageA;
  const { width, height, layers } = p.layout;
  p.layout = { layers, height, width };
  const next = collectCard(d, p, first.card);
  assert.deepEqual(cardChanges(target, card, next), []);
  applyCardUpdate(target, card, next, []);
  assert.equal(manifestRow(target, card).key, before);
  assert.deepEqual(cardChanges(target, card, next), []);
});
