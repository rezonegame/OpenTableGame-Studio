import test from "node:test";
import assert from "node:assert/strict";
import { analyze, forest, prototypeCards, direction } from "../src/flow.ts";
import { piece, imported, manifest } from "../src/model.ts";
test("Fixed upkeep, opening stock and duplicate links", () => {
  const d = forest(),
    [a, b, c] = d.items;
  const turn = () => analyze(d).rows[0].targets[0].turn;
  assert.equal(direction(b, a), -1);
  assert.equal(direction(b, c), 1);
  d.links.push([b.id, a.id]);
  assert.equal(turn(), 2);
  const tax = piece("维护");
  tax.flow = { role: "drain", amount: 1 };
  d.items.push(tax);
  d.links.push([b.id, tax.id]);
  assert.equal(turn(), 4);
  tax.flow.amount = 3;
  assert.equal(turn(), Infinity);
  b.flow.amount = 4;
  assert.equal(turn(), 0);
  tax.flow.amount = null;
  assert.equal(turn(), null);
});
test("Ambiguous connections invalidate both pools; free links don't count", () => {
  const d = forest(),
    [a, b] = d.items,
    extra = piece("石料");
  d.items.push(extra);
  d.links.push([a.id, extra.id]);
  assert.equal(analyze(d).rows[0].valid, true);
  extra.flow = { ...b.flow };
  assert.ok(analyze(d).rows.every((r) => !r.valid));
  assert.throws(() => prototypeCards(d, [a]));
  d.links = [];
  assert.equal(analyze(d).problems.length, 2);
});
test("Prototypes are independent and preserve origin on JSON roundtrip", () => {
  const d = forest(),
    cards = prototypeCards(d, d.items);
  assert.equal(manifest(d).length, 0);
  d.items.push(...cards);
  d.items[0].flow.amount = 5;
  const copy = imported(JSON.stringify(d));
  assert.equal(copy.items[3].sourceId, copy.items[0].id);
  assert.match(copy.items[3].text, /2 份木材/);
  assert.equal(analyze(copy).rows[0].income, 5);
  for (const flow of [
    { role: "constructor", amount: 1 },
    { role: "income", amount: -1 },
    { role: "pool", amount: 1.5 },
  ]) {
    d.items[0].flow = flow;
    assert.throws(() => imported(JSON.stringify(d)));
  }
});
