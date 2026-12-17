import test from "node:test";
import assert from "node:assert/strict";
import { create, imported, manifest, resolved } from "../src/model.ts";
import {
  initial,
  supplies,
  tokenPlan,
  problem,
  bankLeft,
  supply,
} from "../src/setup.ts";
test("单局、整盒、多桌分别计数，自备数量只扣一次，专属卡不遗漏", () => {
  const d = create(0, true);
  const c = (d.setup = initial(6));
  const [a, b] = c.profiles;
  const gold = c.supplies[0];
  gold.own = 40;
  const id = d.items[1].id;
  a.cards[id] = 8;
  b.cards[id] = 0;
  for (const [mode, total, short, cards] of [
    ["single", 32, 0, 8],
    ["box", 44, 4, 8],
    ["multi", 108, 68, 16],
  ]) {
    c.mode = mode;
    const [s] = supplies(c);
    assert.deepEqual(
      [s.need, s.gap, s.print, manifest(d)[0].total],
      [total, short, 0, cards],
    );
  }
  gold.print = true;
  assert.equal(tokenPlan(d)[0].pending, 68);
  gold.other = 5;
  gold.borrow = 3;
  assert.equal(tokenPlan(d)[0].pending, 60);
  c.supplies.push({ ...supply("金币"), extra: 1 });
  assert.equal(supplies(c)[1].need, 11);
});
test("固定总量不重复计算起始金币，禁止不足开局和空桌", () => {
  const c = initial(6);
  c.selected = 1;
  const p = c.profiles[1];
  p.fixed = true;
  p.bank = 40;
  assert.equal(bankLeft(p), 16);
  assert.equal(supplies(c)[0].need, 40);
  p.bank = 20;
  assert.match(problem(c), /还差 4/);
  c.mode = "single";
  c.selected = 0;
  assert.equal(problem(c), "");
  c.mode = "multi";
  c.profiles.forEach((p) => (p.tables = 0));
  assert.match(problem(c), /至少安排/);
});
test("补打使用确认版本，导入副本清空基准，旧文档仍可用", () => {
  const d = create(0, true);
  assert.equal(imported(JSON.stringify(d)).setup, undefined);
  d.setup = initial(6);
  const c = d.setup;
  c.supplies[0].print = true;
  const first = tokenPlan(d)[0];
  d.tokenMade = { gold: { key: first.key, n: first.print } };
  assert.equal(tokenPlan(d)[0].pending, 0);
  c.selected = 1;
  assert.equal(tokenPlan(d)[0].pending, 12);
  c.profiles[1].coins = 8;
  assert.match(resolved(d), /每人起始 8/);
  assert.equal(tokenPlan(imported(JSON.stringify(d)))[0].pending, 52);
  c.profiles[1].tables = -1;
  assert.throws(() => imported(JSON.stringify(d)));
});
