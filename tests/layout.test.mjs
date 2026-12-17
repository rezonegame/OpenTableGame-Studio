import test from "node:test";
import assert from "node:assert/strict";
import { create, imported, manifest } from "../src/model.ts";
import { align, grid, initialLayout, expand } from "../src/layout.ts";
import { blank, tile, plan, confirmPlan } from "../src/atlas.ts";
test("Layout variables, visibility and reprint propagation", () => {
  const d = create(1),
    p = d.items[0];
  p.layout = initialLayout();
  p.text = "购买 {价格}";
  assert.equal(expand(d, p).layers[2].text, "购买 2");
  d.made[p.id] = { key: manifest(d)[0].key, n: 1 };
  d.price++;
  assert.equal(manifest(d)[0].n, 1);
  const a = (d.atlas = blank()),
    t = tile("hex");
  t.layout = initialLayout();
  a.tiles.push(t);
  a.hex[0] = t.id;
  confirmPlan(d);
  t.layout.layers[0].hidden = true;
  assert.deepEqual(
    plan(d).rows.map((x) => x.pending),
    [1, 1],
  );
  const doc = imported(JSON.stringify(d));
  assert.equal(doc.atlas.tiles[0].layout.layers.length, 3);
  p.layout.layers[0].w = 200;
  assert.throws(() => imported(JSON.stringify(d)));
  p.layout = initialLayout();
  d.media = { asset: "https://example.org" };
  assert.throws(() => imported(JSON.stringify(d)));
});
test("Snapping, custom A4 sheets and trim margins", () => {
  assert.equal(align(18, 60, true), 20);
  assert.equal(align(18, 60, false), 18);
  assert.equal(align(102, 30, false), 70);
  for (const [w, h, per] of [
    [63, 88, 9],
    [25, 25, 77],
    [190, 277, 1],
    [45, 60, 16],
  ]) {
    const g = grid(w, h);
    assert.equal(g.per, per);
    assert.ok(g.x >= 10 && g.y >= 10);
  }
});
