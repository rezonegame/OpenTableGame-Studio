import test from "node:test";
import assert from "node:assert/strict";
import { beacons } from "../src/beacons.ts";
import { tools } from "../src/model.ts";
import { guides, glossary } from "../src/guide.ts";
import {
  inspectProfiles,
  compareProfiles,
  describeResult,
} from "../src/profileAudit.ts";

test("All tools have three next actions and a searchable glossary", () => {
  assert.equal(guides.length, tools.length);
  for (const lines of guides)
    assert.equal(lines.filter((x) => x.trim()).length, 4);
  for (const [term, description, index] of glossary) {
    assert.ok(term && description);
    assert.ok(index === -1 || tools[index]);
  }
});
const run = (rows, cancelled = () => false) =>
  compareProfiles(rows, 42, 20, "random", () => {}, cancelled);
test("Profile comparison uses each profile's actual cards, start and supply, without switching tables", async () => {
  const d = beacons();
  d.setup.selected = 1;
  d.setup.profiles[0].cards[d.items[0].id] = 0;
  d.setup.profiles[0].bank = 3;
  d.setup.profiles[0].fixed = true;
  const original = structuredClone(d);
  const rows = inspectProfiles(d);
  assert.equal(rows[0].hand.need, 6);
  assert.equal(rows[0].hand.available, 11);
  assert.equal(rows[0].left, -9);
  assert.ok(rows[0].warnings.length);
  assert.equal(rows[1].hand.need, 12);
  assert.equal(rows[1].hand.available, 16);
  assert.equal(rows[1].supplies[0].need, 44);
  const results = await run(rows);
  assert.deepEqual([...results.keys()], [1]);
  assert.equal(results.get(1).players.length, 4);
  assert.deepEqual(d, original);
});
test("Shared seeds reproduce trials, insufficient hands skip only the affected profile, cancel yields no report", async () => {
  const d = beacons();
  const rows = inspectProfiles(d);
  const result = await run(rows);
  assert.deepEqual(result, await run(rows));
  assert.equal(result.size, 2);
  assert.match(describeResult(rows[0], result.get(0), 20), /双人值守/);
  d.setup.profiles[1].players = 6;
  const invalid = inspectProfiles(d);
  assert.ok(invalid[1].warnings.some((x) => x.includes("开局手牌不足")));
  assert.equal((await run(invalid)).size, 1);
  assert.equal(await run(rows, () => true), undefined);
});
