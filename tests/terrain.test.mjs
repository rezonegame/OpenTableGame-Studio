import test from "node:test";
import assert from "node:assert/strict";
import {
  blank,
  tile,
  part,
  plan,
  confirmPlan,
  resized,
  pages,
  validAtlas,
} from "../src/atlas.ts";
import { create, imported } from "../src/model.ts";
import { initial, quantity } from "../src/setup.ts";
test("Grid resize retains coordinates and reports lost cells", () => {
  const a = blank(),
    v = tile("square");
  a.tiles.push(v);
  a.square[5] = a.square[3] = v.id;
  const g = { rows: 3, cols: 2, size: 20 },
    r = resized(a, "square", g);
  assert.equal(r.lost, 1);
  assert.equal(r.cells[3], v.id);
  a.square = r.cells;
  a.grids = { square: g };
  assert.ok(validAtlas(a));
  g.cols = 0;
  assert.ok(!validAtlas(a));
});
test("A4 seams and per-player parts survive an offline file roundtrip", () => {
  const d = create(7),
    a = (d.atlas = blank()),
    panel = part("panel");
  a.tiles.push(panel, part("token"), part("terrain"));
  a.free = {
    width: 320,
    height: 240,
    objects: [{ id: panel.id, x: 10, y: 10, w: 150, h: 95 }],
  };
  d.setup = initial(5);
  const copy = imported(JSON.stringify(d));
  assert.equal(
    plan(copy).loose[0].total,
    quantity(d.setup, (p) => p.players),
  );
  confirmPlan(d);
  assert.equal(plan(d).boards[0].pending, 0);
  a.free.objects[0].x++;
  assert.ok(plan(d).boards[0].pending);
  a.free.objects[0].x = 320;
  assert.throws(() => imported(JSON.stringify(d)));
  const p = pages(320, 560);
  assert.equal(p.length, 6);
  assert.equal(p[0].w - p[1].x, 6);
  assert.equal(p[0].h - p[2].y, 6);
});
