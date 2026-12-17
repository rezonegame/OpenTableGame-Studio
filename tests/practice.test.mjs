import test from "node:test";
import assert from "node:assert/strict";
import { imported } from "../src/model.ts";
import { exercise, combine, markdown, notesFor } from "../src/practice.ts";
import { compare } from "../src/compare.ts";
import { forest, workshop } from "../src/flow.ts";
test("Exercise snapshots survive source edits, preserve unanswered steps and produce a linked issue", () => {
  const d = workshop();
  const m = combine(
    { name: "拍卖", prompts: ["出价"] },
    { name: "竞速", prompts: ["移动"] },
  );
  const x = exercise(m);
  m.prompts[0] = "变更";
  x.answers[0] = "用行动点出价";
  d.exercises = [x];
  const copy = imported(JSON.stringify(d));
  const start = copy.links.length;
  const notes = notesFor(copy, copy.exercises[0]);
  assert.equal(notes[0].text, x.answers[0]);
  assert.equal(notes[1].text, m.prompts[1]);
  assert.equal(copy.links.length, start + 4);
  assert.equal(notes.at(-1).issue, "待验证");
  assert.match(markdown(x), /出价/);
  assert.doesNotMatch(markdown(x), /变更/);
  d.exercises[0].answers.pop();
  assert.throws(() => imported(JSON.stringify(d)));
});
test("Paired deterministic amounts include opening, missing and exact cutoff turns", () => {
  const d = forest(true);
  const v = {
    variable: "产量",
    a: 2,
    b: 1,
    goal: d.items[2].id,
    rounds: 2,
    seed: 42,
  };
  const r = compare(d, v);
  assert.equal(r.runs, 1);
  assert.deepEqual(r.a.first, [0, 0, 1]);
  assert.equal(r.a.mean, 2);
  assert.equal(r.b.mean, null);
  assert.equal(r.b.stock, 2);
  d.items[1].flow.amount = 4;
  assert.equal(compare(d, v).a.mean, 0);
});
test("Paired runs respect transfers, reuse seeds and never mutate a draft", () => {
  const d = workshop();
  const v = {
    variable: "采土量",
    a: 2,
    b: 1,
    goal: d.items[4].id,
    rounds: 4,
    seed: 42,
  };
  const before = JSON.stringify(d);
  const r = compare(d, v);
  assert.deepEqual(r, compare(d, v));
  assert.equal(r.a.count, 200);
  assert.equal(r.b.count, 0);
  d.routes[0].miss = 0;
  const mixed = compare(d, v);
  assert.ok(mixed.a.count > 0 && mixed.a.count < mixed.runs);
  assert.equal(
    mixed.a.first.reduce((a, b) => a + b),
    mixed.a.count,
  );
  d.routes[0].miss = 1;
  assert.equal(JSON.stringify(d), before);
  for (const bad of [
    { goal: "unknown" },
    { a: 1 },
    { variable: "不存在" },
    { rounds: 101 },
    { b: -1 },
    { seed: 0 },
  ]) {
    assert.throws(() => compare(d, { ...v, ...bad }));
  }
  d.items[3].flow.override = true;
  assert.throws(() => compare(d, v));
  d.experiment = { ...v, rounds: 0 };
  assert.throws(() => imported(JSON.stringify(d)));
});
