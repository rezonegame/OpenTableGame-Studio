import test from "node:test";
import assert from "node:assert/strict";
import { create, imported } from "../src/model.ts";
import { methods, insert } from "../src/methods.ts";
import { bridge, analyze } from "../src/flow.ts";
import { inputs, simulate } from "../src/sim.ts";
test("Prompt sets create independent groups and survive JSON", () => {
  const d = create(9);
  const a = insert(d, methods[0]),
    b = insert(d, methods[0]);
  assert.notEqual(a[0].area, b[0].area);
  assert.equal(a.at(-1).issue, "待验证");
  assert.equal(imported(JSON.stringify(d)).links.length, 6);
  a[0].issue = "oops";
  assert.throws(() => imported(JSON.stringify(d)));
});
test("Repeating costs, surplus, joint events and seed replay", () => {
  const d = bridge(),
    data = inputs(analyze(d).rows, d.trial);
  const a = simulate(data, 5, 42);
  assert.deepEqual(simulate(data, 5, 42), a);
  assert.ok(Math.abs(a.trace[0].rate - 0.25) < 0.04);
  assert.equal(a.trace[1].rate, 1);
  for (const r of data) r.chance = 0;
  const b = simulate(data, 5, 42);
  assert.deepEqual(
    b.trace.map((r) => r.mean),
    [0, 1, 1, 2, 2],
  );
  assert.equal(b.miss, 0.6);
  for (const r of data) {
    r.chance = 100;
    r.extra = 5;
  }
  assert.equal(simulate(data, 5, 42).trace[4].mean, 5);
  assert.throws(() => simulate([null], 1, 1));
});
