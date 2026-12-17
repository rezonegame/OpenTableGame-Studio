import { test } from "node:test";
import assert from "node:assert/strict";
import { create, manifest, imported, resolved } from "../src/model.ts";
test("补打只计印面变化、数量差额和局部覆盖", () => {
  const d = create(0, true);
  for (const { p, key } of manifest(d)) d.made[p.id] = { key, n: p.n };
  d.price = 3;
  assert.deepEqual(
    manifest(d).map((x) => x.n),
    [1, 0],
  );
  d.items[1].price = 2;
  d.items[2].n = 4;
  assert.deepEqual(
    manifest(d).map((x) => x.n),
    [0, 3],
  );
  assert.match(resolved(d), /3 枚/);
});
test("导入独立副本并检查连线", () => {
  const d = create(0, true);
  assert.notEqual(imported(JSON.stringify(d)).id, d.id);
  d.links.push(["a", "b"]);
  assert.throws(() => imported(JSON.stringify(d)));
});
