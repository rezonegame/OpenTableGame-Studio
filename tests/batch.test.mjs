import test from "node:test";
import assert from "node:assert/strict";
import { create, imported } from "../src/model.ts";
import { initialLayout } from "../src/layout.ts";
import {
  preview,
  commit,
  csv,
  targets,
  bind,
  publish,
  followers,
} from "../src/batch.ts";
test("CSV imports mixed pieces and roundtrips quotes, formula prefixes, embedded line breaks and IDs", () => {
  const d = create(8);
  const s =
    '类型,名称,内容,数量,价格\r\n卡牌,=集市,"卖出,获得""奖励""\n第二行",2,\r\n六角板块,港口,海路,0,3';
  const result = commit(d, preview(d, s));
  assert.equal(result[1].n, 0);
  assert.equal(result[0].text, '卖出,获得"奖励"\n第二行');
  const text = csv(result);
  assert.ok(text.includes("'=集市"));
  commit(d, preview(d, text));
  assert.equal(targets(d).length, 2);
  assert.equal(result[0].title, "=集市");
  commit(d, preview(d, "ID,名称\n" + result[0].id + ",新集市"));
  assert.equal(result[0].n, 2);
  assert.equal(result[0].title, "新集市");
});
test("Reject bad CSV and leave document intact", () => {
  const d = create(8);
  for (const s of [
    "名称,数量\n牌,1\n坏,0",
    '名称\n"坏',
    "名称,ID\na,x\nb,x",
    "名称,价格\na,-1",
    "名称,内容\n缺列",
    "名称,名称\na,b",
  ])
    assert.throws(() => preview(d, s));
  assert.equal(targets(d).length, 0);
});
test("Publishing preserves local layouts and dimensions while updating all other linked components", () => {
  const d = create(8),
    tpl = { name: "标准", layout: initialLayout() };
  d.templates = [tpl];
  const [a, b, c] = commit(
    d,
    preview(d, "类型,名称\n卡牌,一\n方形板块,二\n卡牌,三"),
  );
  for (const t of [a, b, c]) bind(t, tpl);
  a.layout.layers[0].color = "#aabbcc";
  c.layout.layers[0].color = "#123456";
  b.layout.width = 40;
  publish(d, tpl, a);
  assert.equal(b.layout.layers[0].color, "#aabbcc");
  assert.equal(b.layout.width, 40);
  assert.equal(c.layout.layers[0].color, "#123456");
  assert.equal(followers(d, tpl).custom.length, 1);
  bind(c, tpl);
  const copy = imported(JSON.stringify(d));
  assert.equal(followers(copy, copy.templates[0]).auto.length, 3);
});
