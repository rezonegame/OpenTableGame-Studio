import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  core,
  parsePack,
  empty,
  install,
  catalog,
  find,
  template,
  readShelf,
} from "../src/resources.ts";
const pack = parsePack(
  readFileSync(
    new URL("../examples/table-check.resources.json", import.meta.url),
    "utf8",
  ),
);
test("Offline catalog, search, star filtering and independent method copies", () => {
  assert.equal(parsePack(JSON.stringify(core)).entries.length, 38);
  const s = install(empty(), pack);
  const [e] = find(catalog(s), "节奏 等待", "诊断", pack.id);
  assert.equal(e.name, "回合空档观察");
  const m = template(e);
  m.prompts[0] = "已修改";
  assert.notEqual(e.prompts[0], m.prompts[0]);
  s.stars = [e.key];
  assert.equal(find(catalog(s), "", "", "", s.stars).length, 1);
  s.disabled = [pack.id];
  assert.equal(
    find(catalog(readShelf(JSON.stringify(s))), "", "", "", s.stars).length,
    0,
  );
});
test("Pack upgrades preserve settings and reject duplicate IDs, invalid data, downgrades and core overwrites", () => {
  const s = install(empty(), pack);
  const upgrade = install(s, { ...pack, version: 2 });
  assert.equal(upgrade.packs.length, 1);
  assert.throws(() => install(upgrade, pack));
  assert.throws(() => install(s, core));
  assert.throws(() => install(s, pack));
  for (const patch of [
    { version: 0 },
    { id: "../" },
    { format: "other" },
    { entries: [...pack.entries, pack.entries[0]] },
    { entries: [{ ...pack.entries[0], prompts: [{}] }] },
  ]) {
    assert.throws(() => parsePack(JSON.stringify({ ...pack, ...patch })));
  }
});
