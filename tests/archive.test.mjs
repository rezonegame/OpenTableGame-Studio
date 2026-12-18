import test from "node:test";
import assert from "node:assert/strict";
import { create } from "../src/model.ts";
import { reference } from "../src/workspace.ts";
import {
  parseArchive,
  personal,
  restorePlan,
  summary,
} from "../src/archive.ts";
import { browserSuggest, endpoint } from "../src/assistant.ts";
import { initial } from "../src/setup.ts";

function sample() {
  const a = create(1, true),
    b = create(2);
  a.project = b.project = { id: "group", name: "雪线" };
  a.items[0].reference = reference(b, "");
  a.made[a.items[0].id] = { n: 2, key: "first" };
  a.setup = initial(3);
  a.setup.supplies[0].stockId = "coins";
  const history = [
    { label: "锁定版", locked: true, at: 1, data: JSON.stringify(a) },
  ];
  return {
    format: "otgs.archive/1",
    created: 100,
    rows: [
      { doc: a, history },
      { doc: b, history: [] },
    ],
    personal: personal(
      [{ id: "coins", name: "金币", count: 7 }],
      [],
      null,
      [],
      null,
    ),
  };
}
test("Archive copies isolate project, history, references, production counts and stock", () => {
  const source = sample();
  const data = parseArchive(JSON.stringify(source));
  assert.deepEqual(summary(data), { groups: 1, history: 1, missing: 0 });
  const local = personal(
    [{ id: "coins", name: "金币", count: 3 }],
    [],
    null,
    [],
    null,
  );
  const { rows, next } = restorePlan(data, local, false);
  const [a, b] = rows.map((r) => r.doc);
  const old = JSON.parse(rows[0].history[0].data);
  assert.notEqual(a.id, source.rows[0].doc.id);
  assert.equal(old.id, a.id);
  assert.equal(old.items[0].reference.doc, b.id);
  assert.equal(a.items[0].reference.doc, b.id);
  assert.equal(a.project.id, b.project.id);
  assert.notEqual(a.project.id, "group");
  assert.equal(a.made[a.items[0].id].n, 2);
  assert.equal(next.stock.length, 2);
  assert.equal(old.setup.supplies[0].stockId, next.stock[1].id);
  assert.equal(local.stock.length, 1);
  assert.equal(next.stock[0].count, 3);
  assert.equal(next.stock[1].count, 7);
});
test("Archive rejects corrupt history, duplicate IDs and invalid assets before writing", () => {
  for (const breakIt of [
    (s) => (s.rows[0].history[0].data = JSON.stringify(s.rows[1].doc)),
    (s) => s.rows.push(s.rows[0]),
    (s) =>
      s.personal.library.push({
        name: "坏图片",
        media: { bad: "file:///bad" },
      }),
    (s) => (s.personal.stock[0].count = -1),
    (s) => (s.rows[0].doc.made.bad = { n: -1, key: "" }),
  ]) {
    const s = sample();
    breakIt(s);
    assert.throws(() => parseArchive(JSON.stringify(s)));
  }
});
test("Portable assistant restricts destinations and response sizes", async (t) => {
  for (const url of [
    "http://example.com",
    "https://user@example.com",
    "https://example.com/?key=secret",
    "file:///tmp",
    "https://example.com/#x",
  ])
    assert.throws(() => endpoint(url));
  assert.equal(
    endpoint("http://localhost:8000/chat"),
    "http://localhost:8000/chat",
  );
  const req = {
    url: "https://example.org/test",
    model: "test",
    key: "temporary",
    prompt: "平衡",
  };
  const mock = t.mock.method(globalThis, "fetch", async (_, options) => {
    assert.equal(options.credentials, "omit");
    assert.equal(options.redirect, "error");
    assert.equal(options.headers.Authorization, "Bearer temporary");
    assert.equal(JSON.parse(options.body).messages[1].content, "平衡");
    return new Response(
      JSON.stringify({ choices: [{ message: { content: "建议" } }] }),
    );
  });
  assert.equal(await browserSuggest(req), "建议");
  await assert.rejects(
    browserSuggest({ ...req, prompt: "中".repeat(32001) }),
    /96 KB/,
  );
  assert.equal(mock.mock.callCount(), 1);
  mock.mock.mockImplementation(async () => new Response("x".repeat(1048577)));
  await assert.rejects(browserSuggest(req), /1 MB/);
  mock.mock.mockImplementation(async () => {
    throw new TypeError("network");
  });
  await assert.rejects(browserSuggest(req), /跨域/);
});
