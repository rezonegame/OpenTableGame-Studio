import test from "node:test";
import assert from "node:assert/strict";
import { create, imported, manifest, resolved } from "../src/model.ts";
import { dice, hand, routes } from "../src/analysis.ts";
import { blank, part, parts, plan } from "../src/atlas.ts";
import { synchronize, tableWarnings } from "../src/design.ts";
import { collect, bundle, unpack } from "../src/project.ts";
import { snapshot, complete } from "../src/production.ts";
test("Historical print confirmation compares current design to the exported face", () => {
  const d = create(1, true),
    r = snapshot(d, "made", false);
  d.runs = [r];
  d.price = 3;
  complete(d, r);
  assert.deepEqual(
    manifest(d).map((x) => x.n),
    [1, 0],
  );
  const r2 = snapshot(d, "made", true);
  assert.equal(r2.rows.length, 1);
  complete(d, r2);
  assert.deepEqual(
    manifest(d).map((x) => x.n),
    [0, 0],
  );
  assert.equal(imported(JSON.stringify(d)).runs[0].archive, true);
});
test("All paper recipes survive import and incremental production", () => {
  const d = create(7),
    a = (d.atlas = blank());
  a.tiles = Object.keys(parts).map(part);
  const copy = imported(JSON.stringify(d));
  const r = snapshot(copy, "tileMade", false);
  complete(copy, r);
  assert.ok(plan(copy).loose.every((v) => v.pending === 0));
});
test("Exact probabilities and route reachability", () => {
  assert.ok(Math.abs(dice(6, 2, 7).chance - 21 / 36) < 1e-9);
  assert.ok(Math.abs(hand(10, 2, 2, 1) - 17 / 45) < 1e-9);
  assert.equal(hand(10, 2, 11, 1), undefined);
  const d = create(0, true),
    [a, b, c] = d.items;
  assert.equal(routes(d, a.id, c.id).distance, 2);
  d.links.push([c.id, a.id]);
  assert.equal(routes(d, a.id, c.id).cycle, true);
});
test("Project bindings relink, preserve local overrides and refresh live references", () => {
  const a = create(2, true),
    b = create(1, true);
  b.bindings = [{ name: "价格", source: a.id, last: 2 }];
  b.items[0].reference = {
    live: true,
    title: b.items[0].title,
    text: b.items[0].text,
    doc: a.id,
    item: "",
  };
  const closure = collect([a, b], [b]);
  assert.equal(closure.docs.length, 2);
  const [x, y] = unpack(bundle("demo", closure.docs));
  y.price = 5;
  synchronize(x, [x, y]);
  assert.equal(x.price, 5);
  assert.equal(x.items[0].text, resolved(y));
  x.price = 7;
  y.price = 4;
  synchronize(x, [x, y]);
  assert.equal(x.price, 7);
});
test("Slot clearance, edge warnings, linked setup and malformed imports", () => {
  const d = create(10);
  const o = {
    id: "1",
    name: "槽",
    x: 0,
    y: 0,
    w: 20,
    h: 20,
    round: false,
    role: "slot",
  };
  d.table = {
    w: 1200,
    h: 800,
    objects: [
      o,
      {
        ...o,
        id: "2",
        name: "币",
        x: 1,
        y: 1,
        w: 18,
        h: 18,
        role: "piece",
        round: true,
      },
    ],
  };
  assert.match(tableWarnings(d.table)[0], /1.0 mm/);
  d.rules = "{{桌面}}";
  assert.match(resolved(d), /币/);
  d.table.objects[1].x = 1199;
  assert.match(tableWarnings(d.table)[0], /超出/);
  d.table.w = -10;
  assert.throws(() => imported(JSON.stringify(d)));
});
import { parseCalculator, calculate } from "../src/extensions.ts";
test("Offline extensions restrict operators and references", () => {
  const cfg = {
    format: "otgs.calc/1",
    id: "a",
    title: "行动",
    inputs: [
      { label: "成本", value: 2 },
      { label: "点数", value: 5 },
    ],
    steps: [
      ["/", 1, 0],
      ["floor", 2, 2],
    ],
    unit: "次",
  };
  assert.equal(calculate(parseCalculator(JSON.stringify(cfg))), "2 次");
  cfg.steps[0][1] = 5;
  assert.throws(() => parseCalculator(JSON.stringify(cfg)));
  cfg.steps[0] = ["eval", 1, 0];
  assert.throws(() => parseCalculator(JSON.stringify(cfg)));
});

import { readFileSync } from "node:fs";
import { parsePack } from "../src/resources.ts";
test("Example packs validate", () => {
  const example = (n) =>
    readFileSync(new URL("../examples/" + n, import.meta.url), "utf8");
  assert.equal(
    parsePack(example("fieldtest.resources.json")).entries.length,
    8,
  );
  assert.equal(calculate(parseCalculator(example("tempo.calc.json"))), "16 轮");
});
