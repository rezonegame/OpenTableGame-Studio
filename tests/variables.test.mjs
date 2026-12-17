import test from "node:test";
import assert from "node:assert/strict";
import { forest, prototypeCards, analyze } from "../src/flow.ts";
import { imported, resolved, manifest } from "../src/model.ts";
import {
  validVariables,
  amountOf,
  render,
  evaluate,
  diffCopy,
  syncCopy,
} from "../src/variables.ts";
import { expand } from "../src/layout.ts";
import { tile, face } from "../src/atlas.ts";
test("Single-value formulas share rendering across rulebook, cards, tiles and layers", () => {
  const d = forest(true);
  const [card] = prototypeCards(d, [d.items[0]]);
  card.text = "{产量×2+1} 与 {价格-1}";
  card.price = 6;
  d.rules = card.text;
  assert.equal(resolved(d), "5 与 1");
  assert.equal(resolved(d, card), "5 与 5");
  const t = tile("hex", card);
  assert.equal(face(d, t).text, "5 与 5");
  const layout = {
    layers: [{ kind: "text", text: "{内容} / {产量*3} / {价格}" }],
  };
  assert.equal(expand(d, t, layout).layers[0].text, "5 与 5 / 6 / 6");
  d.items.push(card);
  const before = manifest(d)[0].key;
  d.variables[0].value = 4;
  assert.notEqual(manifest(d)[0].key, before);
  assert.equal(render(d, "{未定义}"), "{未定义}");
});
test("Reject invalid names, duplicate values, scripts and broken imported bindings", () => {
  const d = forest(true);
  assert.equal(validVariables([...d.variables, ...d.variables]), false);
  for (const name of ["人数", "内容", "1号", "a.b", "价格", ""]) {
    assert.equal(validVariables([{ name, value: 1 }]), false);
  }
  for (const binding of ["foo()", "产量/0", "1+2", "未知", "产量*2**3"]) {
    assert.equal(evaluate(d, binding), undefined);
    d.items[0].flow.binding = binding;
    assert.throws(() => imported(JSON.stringify(d)));
  }
});
test("Local overrides survive roundtrip and invalid budgets block prototype generation", () => {
  const d = forest(true),
    p = d.items[0];
  p.flow.binding = "产量*2";
  assert.equal(analyze(d).rows[0].targets[0].turn, 1);
  p.flow.override = true;
  p.flow.amount = 1;
  assert.equal(analyze(imported(JSON.stringify(d))).rows[0].targets[0].turn, 4);
  delete p.flow.override;
  p.flow.binding = "产量-3";
  assert.equal(amountOf(d, p), null);
  assert.equal(analyze(d).rows[0].valid, false);
  assert.throws(() => prototypeCards(d, [p]));
});
test("Prototype refresh preserves hand edits, quantity, identity, layout and legacy copies", () => {
  const d = forest(true);
  const [card] = prototypeCards(d, [d.items[0]]);
  for (const t of [card, tile("square", card)]) {
    const id = t.id,
      layout = { layers: [] };
    Object.assign(t, { title: "特制", layout, n: 8 });
    const next = { title: "新版", text: "第二版" };
    assert.deepEqual(
      diffCopy(t, next).map((f) => f.edited),
      [true, false],
    );
    syncCopy(t, next);
    assert.equal(t.title, "特制");
    assert.equal(t.text, "第二版");
    assert.equal(t.layout, layout);
    assert.equal(t.id, id);
    assert.equal(t.n, 8);
    delete t.baseline;
    syncCopy(t, { title: "重置", text: "旧版" });
    assert.equal(t.text, "第二版");
  }
});
