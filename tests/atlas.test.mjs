import test from "node:test";
import assert from "node:assert/strict";
import { create, imported } from "../src/model.ts";
import { initial } from "../src/setup.ts";
import { blank, tile, plan, confirmPlan, geometry } from "../src/atlas.ts";
test("Loose counts, bindings, board changes and re-import", () => {
  const d = create(),
    a = (d.atlas = blank()),
    t = tile("square");
  t.text = "交易 {价格}";
  a.tiles.push(t);
  a.square[0] = t.id;
  d.setup = initial(6);
  d.setup.mode = "multi";
  const pending = () => plan(d).rows.map((r) => r.pending);
  assert.deepEqual(pending(), [3, 3]);
  confirmPlan(d);
  t.n = 2;
  assert.deepEqual(pending(), [3, 0]);
  confirmPlan(d);
  a.square[4] = t.id;
  assert.deepEqual(pending(), [0, 3]);
  d.price++;
  assert.deepEqual(pending(), [6, 3]);
  confirmPlan(d);
  assert.deepEqual(
    plan(imported(JSON.stringify(d))).rows.map((r) => r.pending),
    [6, 3],
  );
  a.hex[0] = t.id;
  assert.throws(() => imported(JSON.stringify(d)));
});
test("A4 printable bounds", () => {
  for (const shape of ["square", "hex"])
    for (let i = 0; i < 24; i++) {
      const { x, y, w, h, width, height } = geometry(shape, i);
      assert.ok(
        x + w <= width &&
          y + h <= height + 0.001 &&
          width <= 190 &&
          height <= 277,
      );
    }
});
