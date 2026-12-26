// Manual check: node tests/rollback130.mjs (Node 24, tar, complete local Git history).
// CI uses shallow checkouts. The portable UI test optionally consumes the fixture below.
import { strict as assert } from "node:assert";
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import * as archive from "../src/archive.ts";
import * as current from "../src/model.ts";
import { initialLayout, layer } from "../src/layout.ts";
import { baseBack } from "../src/press.ts";
import { collectCard, insertCard, cardChanges, applyCardUpdate } from "../src/cardAsset.ts";

const root = resolve(import.meta.dirname, "..");
const out = resolve(root, "output", "rollback130");
const commits = {
  "RC1": "79955fda1a740347dd761b311585b9985f12a1f3",
  "1.1.5": "0dd00f0d777e1c12fa9c0678b9beebcf12847228",
  "1.2.1": "ed3c30bd716ea616bee8bf9226042aa0e0f3c737",
};

async function release(sha) {
  const dir = resolve(out, sha);
  mkdirSync(dir, { recursive: true });
  // Execute the old readers, without checking out another branch or updating dependencies.
  const input = execFileSync("git", ["archive", "--format=tar", sha, "--", "src/*.ts", "package.json"],
    { cwd: root, windowsHide: true, maxBuffer: 8 * 1024 * 1024 });
  execFileSync("tar", ["-xf", "-", "-C", dir], { input, windowsHide: true });
  const load = (file) => import(pathToFileURL(resolve(dir, "src", file)).href);
  return { model: await load("model.ts"), archive: await load("archive.ts") };
}

const dot = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";
function weather(model) {
  const d = model.create(1);
  d.title = "雪线远征";
  d.rules = "# 翻牌\n支付补给，然后移动。";
  d.press = { flip: "long", bleed: 2, marks: true };
  d.media = { snow: dot };
  const p = d.items[0];
  Object.assign(p, { title: "风雪", pile: "天气", text: "支付 {价格} 份补给", n: 4,
    price: 3, layout: initialLayout(), back: baseBack() });
  p.layout.layers.unshift(layer("image", "snow"));
  d.made[p.id] = { n: 2, key: model.manifest(d)[0].key };
  return d;
}

function backup(reader, docs, entries) {
  return JSON.stringify({
    format: "otgs.archive/1", created: 1,
    rows: docs.map(doc => ({ doc,
      history: [{ label: "印前", at: 1, locked: true, data: JSON.stringify(doc) }] })),
    personal: reader.personal([], entries, null, [], null),
  });
}

const source = weather(current);
const entry = collectCard(source, source.items[0]);
const target = current.create(1);
target.items = [];
target.title = "风暴扩展";
target.rules = "# 试印\n保留两张。";
target.press = source.press;
const linked = insertCard(target, entry, true);
linked.price = 6;
target.made[linked.id] = { n: 2, key: current.manifest(target)[0].key };
const raw = backup(archive, [source, target], [entry]);
const clone = (obj) => JSON.parse(JSON.stringify(obj));
const equivalent = (model, d, baseline) => {
  const row = model.manifest(d)[0];
  const upgraded = current.manifest(baseline)[0];
  assert.equal(d.rules, baseline.rules);
  assert.deepEqual(d.media, baseline.media);
  assert.deepEqual(clone(row.p), clone(upgraded.p));
  assert.equal(row.total,4);
  assert.equal(upgraded.total,4);
  if (model === current) {
    assert.deepEqual(clone(row), clone(upgraded));
    assert.equal(row.n,2);
    return;
  }
  // Readers before 1.9.1 know the layout, not the image content. Both
  // directions preserve the two recorded copies. Only matching keys may
  // subtract them from the print queue without the designer checking first.
  const [layout, images] = JSON.parse(upgraded.key);
  assert.deepEqual(layout, JSON.parse(row.key));
  assert.equal(images.length,1);
  assert.deepEqual(d.made[row.p.id],baseline.made[upgraded.p.id]);
  const stock=d.made[row.p.id];
  assert.equal(stock.n,2);
  assert.ok(stock.key===row.key || stock.key===upgraded.key);
  assert.equal(row.n,stock.key===row.key ? 2 : 4);
  assert.equal(upgraded.n,stock.key===upgraded.key ? 2 : 4);
};

for (const [label, sha] of Object.entries(commits)) {
  const old = await release(sha);
  const prior = weather(old.model);
  const origin = backup(old.archive, [prior], []);
  const upgraded = archive.parseArchive(origin);
  equivalent(old.model, prior, upgraded.rows[0].doc);
  assert.equal(backup(old.archive, [prior], []), origin);
  const upgradedCopy = current.imported(JSON.stringify(prior));
  assert.notEqual(upgradedCopy.id, prior.id);
  assert.deepEqual(upgradedCopy.made, {});

  const older = old.archive.parseArchive(raw);
  const reopened = old.model.validateDraft(clone(target), true);
  equivalent(old.model, reopened, target);
  assert.deepEqual(older.personal.library, [entry]);
  const restored = old.archive.restorePlan(older, old.archive.personal([], [], null, [], null), false);
  equivalent(old.model, restored.rows[1].doc, target);
  assert.notEqual(restored.rows[1].doc.id, target.id);
  // A local override made using the old editor must survive a later source update.
  older.rows[1].doc.items[0].price = 9;
  const back = archive.parseArchive(JSON.stringify(older));
  const expanded = back.rows[1].doc;
  const p = expanded.items[0];
  assert.deepEqual(p.assetLink, linked.assetLink);
  assert.equal(p.price, 9);
  const before = JSON.parse(back.rows[1].history[0].data);
  equivalent(current, before, target);
  const revised = back.rows[0].doc;
  revised.items[0].price = 5;
  revised.items[0].text = "退回 {价格} 份补给";
  const updated = collectCard(revised, revised.items[0], back.personal.library[0].card);
  const changes = cardChanges(expanded, p, updated);
  assert.equal(changes.find(c => c.key === "price").edited, true);
  applyCardUpdate(expanded, p, updated, changes.filter(c => !c.edited).map(c => c.key));
  assert.equal(p.price, 9);
  assert.equal(p.text, revised.items[0].text);
  assert.deepEqual(expanded.media, target.media);
  assert.equal(current.manifest(expanded)[0].n, 4);
  assert.equal(backup(archive, [source, target], [entry]), raw);
  console.log(label, "draft, archive, locked history, images, duplex print, rollback edit and upgrade passed");
}

for (const bad of [
  a => a.rows[0].doc.version = 2,
  a => delete a.rows[1].doc.media,
  a => a.rows[1].doc.items[0].assetLink.version = -1,
  a => a.rows[1].history[0].data = "{broken",
  a => a.personal.library[0].media = {},
  a => a.personal.library[0].card.data.n = 0,
]) {
  const a = JSON.parse(raw);
  bad(a);
  assert.throws(() => archive.parseArchive(JSON.stringify(a)));
}
assert.throws(() => archive.parseArchive(raw.slice(0, -1)));
assert.equal(backup(archive, [source, target], [entry]), raw);
writeFileSync(resolve(out, "duplex.json"), raw);
console.log("Damaged and future-format samples rejected, original fixture intact");
