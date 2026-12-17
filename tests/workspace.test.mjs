import { test } from "node:test";
import assert from "node:assert/strict";
import {
  preferences,
  retain,
  reference,
  changed,
  validRef,
} from "../src/workspace.ts";
test("Presets survive reload and invalid settings recover", () => {
  const p = {
    active: [0, 3],
    saved: [{ name: "测试", ids: [3] }],
    compact: true,
  };
  assert.deepEqual(preferences(JSON.stringify(p)), p);
  assert.equal(
    preferences(
      JSON.stringify({ ...p, active: Array.from({ length: 11 }, (_, i) => i) }),
    ).active.length,
    12,
  );
  for (const active of [[], [-1], [12]])
    assert.equal(
      preferences(JSON.stringify({ ...p, active })).active.length,
      12,
    );
  assert.equal(preferences("{").active.length, 12);
});
test("History retains pins outside age and size budgets", () => {
  const row = { at: 1, data: "{}", label: "", locked: false };
  const pin = { ...row, locked: true };
  const many = [...Array(25).fill(row), pin];
  const kept = retain(many, row);
  assert.equal(kept.length, 17);
  assert.equal(kept.at(-1), pin);
  assert.equal(retain(many, { ...row, data: "x".repeat(12000001) }).length, 2);
});
test("References keep snapshots through changes and missing items", () => {
  const d = {
    id: "a",
    title: "规则",
    rules: "测试",
    items: [{ id: "x", title: "林场", text: "产出" }],
  };
  const r = reference(d, "x");
  assert.ok(validRef(r));
  assert.ok(!validRef({ ...r, text: 3 }));
  assert.equal(reference(d, "").text, d.rules);
  d.items[0].text = "支付";
  assert.ok(changed(r, reference(d, "x")));
  d.items = [];
  assert.equal(reference(d, "x"), undefined);
  assert.equal(r.text, "产出");
});
