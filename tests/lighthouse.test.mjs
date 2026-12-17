import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { imported, resolved, manifest } from "../src/model.ts";
import { snapshot, complete } from "../src/production.ts";
import { selectProfile } from "../src/setup.ts";
import { deck, ruleIssue } from "../src/design.ts";
import { bundle, unpack, prepare } from "../src/project.ts";
import { preview, csv, targets } from "../src/batch.ts";
const game = () => imported(readFileSync("examples/lighthouse.json", "utf8"));
test("Profile swaps retain seats and single-table counts", () => {
  const d = game();
  selectProfile(d, 0);
  assert.equal(d.table, undefined);
  d.table = { players: 2, objects: [], w: 500, h: 700 };
  selectProfile(d, 1);
  assert.equal(d.table.players, 4);
  assert.match(resolved(d), /玩家 4/);
  d.setup.mode = "multi";
  assert.deepEqual(
    deck(d).map((r) => r.total),
    [4, 2, 2],
  );
  d.rules += " [[数量:" + d.items.at(-1).id + "]]";
  assert.match(resolved(d), /2 张引航/);
  d.table.players = 2;
  assert.ok(ruleIssue(d));
  selectProfile(d, 0);
  assert.equal(d.table.w, 500);
});
test("Later confirmation of old export preserves newer print state", () => {
  const d = game(),
    old = snapshot(d, "made", false);
  d.price = 3;
  const next = snapshot(d, "made", false);
  d.runs = [next, old];
  complete(d, next);
  complete(d, old);
  assert.ok(old.done);
  assert.equal(
    manifest(d).reduce((a, r) => a + r.n, 0),
    0,
  );
  const pack = bundle("竞渡", [d]);
  assert.deepEqual(unpack(pack)[0].made, {});
  const restored = unpack(pack, true)[0];
  assert.deepEqual(restored.made, d.made);
  assert.ok(!restored.runs[0].archive);
});
test("Pack unopened dependencies on copies, preserving local overrides and cycles", () => {
  const a = game(),
    b = game();
  a.project = b.project = { id: "one", name: "one" };
  a.price = 4;
  b.bindings = [{ source: a.id, name: "价格", last: 2 }];
  assert.equal(JSON.parse(bundle("one", [b, a])).docs[0].price, 4);
  assert.equal(b.price, 2);
  b.price = 8;
  assert.equal(prepare([a, b]).docs[1].price, 8);
  a.bindings = [{ source: b.id, name: "价格", last: 4 }];
  assert.equal(prepare([a, b]).notes.length, 2);
});
test("Two experiment types coexist with unchanged production records", () => {
  const d = game();
  d.trial = { rounds: 2, entries: [] };
  d.analysisState = {
    active: 1,
    sides: 6,
    count: 2,
    threshold: 7,
    n: 2,
    hits: 1,
    cost: 1,
    gain: 2,
    chosen: [d.items.at(-1).id],
    src: "",
    dst: "",
  };
  const v = imported(JSON.stringify(d));
  assert.equal(v.analysisState.n, 2);
  assert.equal(v.trial.rounds, 2);
  assert.ok(preview(d, csv(targets(d))).every((r) => !r.changed));
  d.analysisState.count = 9000;
  assert.throws(() => imported(JSON.stringify(d)));
});
test("Partial newer print protects only overlapping rows", () => {
  const d = game(),
    full = snapshot(d, "made", false);
  d.price = 3;
  const partial = snapshot(d, "made", false);
  partial.rows = partial.rows.filter((v) => v.title === "补给");
  d.runs = [partial, full];
  complete(d, partial);
  complete(d, full);
  assert.equal(
    manifest(d).reduce((sum, row) => sum + row.n, 0),
    0,
  );
});
