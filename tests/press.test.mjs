import test from "node:test";
import assert from "node:assert/strict";
import {
  defaults,
  baseBack,
  backFace,
  sheetGrid,
  slot,
  pageCount,
} from "../src/press.ts";
import { create, manifest, imported } from "../src/model.ts";
import { layer, initialLayout, grid } from "../src/layout.ts";
test("Old single-sided documents retain page capacity and reprint keys", () => {
  const d = create(1),
    p = d.items[0];
  const [r] = manifest(d);
  d.made[p.id] = { key: r.key, n: 1 };
  d.back = baseBack();
  d.press = defaults();
  assert.equal(manifest(d)[0].n, 0);
  assert.equal(sheetGrid(63, 88).per, grid(63, 88).per);
  d.press.flip = "long";
  const [newRow] = manifest(d);
  assert.equal(newRow.n, 1);
  d.made[p.id].key = newRow.key;
  d.press.flip = "short";
  d.press.marks = true;
  d.press.bleed = 3;
  assert.equal(manifest(d)[0].n, 0);
  d.back.layers[0].color = "#123456";
  assert.equal(manifest(d)[0].n, 1);
});
test("Custom backs follow trim, shared changes affect only inherited backs", () => {
  const d = create(1),
    p = d.items[0];
  d.press = { ...defaults(), flip: "long" };
  d.back = baseBack();
  p.back = baseBack();
  p.layout = { ...initialLayout(), width: 57.5 };
  const key = manifest(d)[0].key;
  d.back.layers[1].hidden = true;
  assert.equal(manifest(d)[0].key, key);
  assert.equal(backFace(d, p).width, 57.5);
  assert.equal(imported(JSON.stringify(d)).items[0].layout.width, 57.5);
});
test("A4 folding and bleed constraints for partial and mixed print runs", () => {
  const settings = { ...defaults(), bleed: 3, marks: true };
  const g = sheetGrid(63, 88, settings);
  assert.equal(g.per, 4);
  for (let i = 0; i < 10; i++) {
    const a = slot(g, i),
      b = slot(g, i, "long"),
      c = slot(g, i, "short");
    assert.equal(a.x + b.x + 63, 210);
    assert.equal(a.y + c.y + 88, 297);
    assert.equal(a.x, c.x);
    assert.equal(a.y, b.y);
  }
  assert.throws(() => sheetGrid(190, 277, settings));
  const p = create(1).items[0];
  const rows = [
    { p, total: 2, n: 0 },
    { p, total: 2, n: 1 },
    { p: { ...p, layout: { width: 130, height: 90 } }, total: 3, n: 0 },
  ];
  assert.equal(pageCount(rows, settings), 3);
  assert.equal(pageCount(rows, settings, true), 1);
});
test("Reject malformed geometry and invalid press options on import", () => {
  const d = create(1);
  d.back = baseBack();
  for (const points of [
    [],
    [
      [0, 0],
      [10, 10],
      [101, 88],
    ],
    [
      [0, 0],
      [10, 1],
      ["4", 2],
    ],
  ]) {
    d.back.layers = [{ ...layer("poly"), points }];
    assert.throws(() => imported(JSON.stringify(d)));
  }
  delete d.back;
  for (const part of [
    { flip: "bad" },
    { bleed: 6 },
    { bleed: -1 },
    { marks: 1 },
  ]) {
    d.press = { ...defaults(), ...part };
    assert.throws(() => imported(JSON.stringify(d)));
  }
});
