import test from "node:test";
import assert from "node:assert/strict";
import { analyze, forest } from "../src/flow.ts";
import { imported } from "../src/model.ts";
import { visiblePieces, printable, frames } from "../src/stage.ts";
import { atLeast, estimate } from "../src/trial.ts";
test("Layer visibility and region output are independent", () => {
  const d = forest(),
    [a, b, c] = d.items;
  a.layer = "notes";
  b.area = c.area = "supply";
  d.stage = { hidden: ["notes"], skip: ["supply"], muted: [] };
  assert.deepEqual(visiblePieces(d), [b, c]);
  assert.deepEqual(printable(d), [a]);
  assert.equal(frames(d.items)[0].bottom, c.y + 166);
  assert.equal(analyze(d).rows[0].income, 2);
  d.stage.hidden = 3;
  assert.throws(() => imported(JSON.stringify(d)));
});
test("Two independent inventories and missing goals", () => {
  assert.equal(atLeast(3, 0.5, 2), 0.5);
  assert.equal(atLeast(100, 0, 1), 0);
  assert.equal(atLeast(100, 1, 100), 1);
  const d = forest(),
    e = forest();
  d.items.push(...e.items);
  d.links.push(...e.links);
  const rows = analyze(d).rows;
  d.trial = {
    rounds: 1,
    entries: rows.map((r) => ({
      pool: r.p.id,
      goal: r.goals[0].id,
      chance: 50,
      extra: 2,
    })),
  };
  assert.equal(estimate(rows, d.trial), 0.25);
  const clone = imported(JSON.stringify(d));
  assert.equal(estimate(analyze(clone).rows, clone.trial), 0.25);
  d.trial.rounds = 2;
  assert.equal(estimate(rows, d.trial), 1);
  assert.equal(estimate(rows.slice(1), d.trial), null);
  d.trial.rounds = 101;
  assert.throws(() => imported(JSON.stringify(d)));
});
