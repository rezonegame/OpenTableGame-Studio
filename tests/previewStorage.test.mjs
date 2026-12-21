import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { storageScope, previewVersion } from "../src/storage.ts";

test("Preview never reads or modifies production draft, space, inventory or history values", () => {
  assert.equal(previewVersion, "");
  const original = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  const data = Object.assign(Object.create({
    setItem(k, v) { this[k] = String(v); },
    getItem(k) { return this[k] ?? null; },
    removeItem(k) { delete this[k]; },
  }), { "otgs.v1:id": "original", "otgs.space": "custom", "studio.stock": "old" });
  Object.defineProperty(globalThis, "localStorage", { value: data, configurable: true });
  try {
    const production = storageScope(""), preview = storageScope("1.1.0-dev.1");
    assert.deepEqual(preview.keys(), []);
    for (const [k, v] of Object.entries(data)) {
      assert.equal(preview.getItem(k), null);
      preview.setItem(k, "new");
      assert.equal(production.getItem(k), v);
      assert.equal(preview.getItem(k), "new");
      assert.deepEqual(preview.keys(), [k]);
      preview.removeItem(k);
      assert.equal(production.getItem(k), v);
    }
    for (const key of ["otgs.history", "otgs.large", "otgs.write.otgs.v1:id"]) {
      assert.notEqual(preview.name(key), production.name(key));
      assert.equal(production.name(key), key);
    }
    Object.defineProperty(globalThis, "localStorage", { configurable: true, get() { throw Error("blocked"); } });
    const blocked = storageScope("1.1.0-dev.1");
    assert.throws(() => blocked.keys(), /blocked/);
  } finally {
    if (original) Object.defineProperty(globalThis, "localStorage", original);
    else delete globalThis.localStorage;
  }
});

test("Browser storage clients always use scoped access", () => {
  const root = new URL("../src/", import.meta.url);
  for (const file of readdirSync(root)) {
    if (!/\.(ts|vue)$/.test(file) || file === "storage.ts") continue;
    const source = readFileSync(new URL(file, root), "utf8");
    if (/\blocalStorage\./.test(source))
      assert.match(source, /import\s*\{[^}]*\blocalStorage\b[^}]*\}\s*from\s*["']\.\/storage(?:\.ts)?["']/, file);
    assert.doesNotMatch(source, /\b(?:window|globalThis)\.localStorage\b|indexedDB\.open\((?!localStorage\.name\()/, file);
  }
});
