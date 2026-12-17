import test from "node:test";
import assert from "node:assert/strict";
import { workshop, forest, analyze } from "../src/flow.ts";
import {
  advance,
  available,
  stateFor,
  prune,
  validNetwork,
} from "../src/network.ts";
import { imported } from "../src/model.ts";
test("Fixed step order, cooldown, deterministic replay and goals", () => {
  const d = workshop(),
    rows = analyze(d).rows;
  let s = stateFor(rows, 42);
  const first = advance(rows, d.routes, s);
  assert.deepEqual(s.stock, [0, 0, 0]);
  assert.deepEqual(first.stock, [2, 0, 0]);
  assert.equal(first.seed, 42);
  assert.equal(first.events[0].lack, 1);
  const second = advance(rows, d.routes, first);
  assert.deepEqual(second, advance(rows, d.routes, first));
  assert.deepEqual(second.stock, [2, 2, 0]);
  assert.equal(second.events[0].roll, 26);
  const third = advance(rows, d.routes, second);
  assert.equal(third.stock[2], 3);
  assert.equal(advance(rows, d.routes, third).stock[2], 6);
  assert.equal(d.items[0].flow.amount, 0);
});
test("Zero chance, fallback production, insufficient fixed costs and limited stock", () => {
  const d = workshop(),
    rows = analyze(d).rows;
  const [a, b] = d.routes;
  a.chance = 0;
  const s = advance(rows, d.routes, stateFor(rows, 1));
  assert.deepEqual(advance(rows, d.routes, s).stock, [2, 1, 0]);
  a.miss = 0;
  assert.deepEqual(advance(rows, d.routes, s).stock, [4, 0, 0]);
  a.chance = 100;
  const other = { ...a, cost: 3, to: b.to, gain: 9 };
  assert.deepEqual(advance(rows, [a, other], s).stock, [2, 2, 0]);
  assert.deepEqual(advance(rows, [other, a], s).stock, [1, 0, 9]);
  rows[0].expense = 8;
  const v = advance(rows, [a, b], s);
  assert.equal(v.stock[0], 0);
  assert.equal(v.shortage[0], 4);
});
test("Flow cycles settle once without recursive transfers", () => {
  const d = workshop(),
    rows = analyze(d).rows;
  const [a, b] = d.routes;
  const c = { ...b, from: b.to, to: a.from };
  const s = stateFor(rows, 42);
  s.stock = [1, 1, 1];
  assert.deepEqual(advance(rows, [a, b, c], s).stock, [4, 2, 3]);
});
test("Import preserves prior boards and rejects disconnected, ambiguous or invalid routes and ink", () => {
  const copy = (d) => imported(JSON.stringify(d));
  assert.ok(copy(forest()).items.length);
  const d = workshop();
  d.ink = [
    {
      color: "#1d7162",
      size: 4,
      points: [
        [-40, 5],
        [2, 3],
      ],
    },
  ];
  assert.deepEqual(copy(d).routes, d.routes);
  assert.equal(available(d).length, 0);
  for (const bad of [
    { to: "missing" },
    { from: d.items[3].id },
    { name: 2 },
    { chance: 105 },
    { threshold: -1 },
    { cost: 0 },
    { miss: 1.5 },
  ]) {
    assert.throws(() => copy({ ...d, routes: [{ ...d.routes[0], ...bad }] }));
  }
  assert.throws(() => copy({ ...d, routes: [...d.routes, d.routes[0]] }));
  assert.throws(() => copy({ ...d, links: [] }));
  assert.throws(() =>
    copy({
      ...d,
      ink: [
        {
          ...d.ink[0],
          points: [
            [1, 2],
            [3, "x"],
          ],
        },
      ],
    }),
  );
  prune(d, d.items[1].id);
  assert.equal(available(d).length, 2);
  assert.ok(validNetwork(d));
});
