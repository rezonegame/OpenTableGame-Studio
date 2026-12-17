import test from "node:test";
import assert from "node:assert/strict";
import { create, imported } from "../src/model.ts";
import { collect, copyGroup, bundle, unpack, catalog } from "../src/project.ts";
import { useAsset } from "../src/asset.ts";
import { layer } from "../src/layout.ts";
import { reference } from "../src/workspace.ts";
const project = { id: "local", name: "Game" };
test("Reference cycles, previously copied sources and missing source previews", () => {
  const a = create(),
    b = create();
  a.items[0].reference = reference(b, "");
  b.items[0].reference = reference(a, "");
  const source = [a, b];
  assert.deepEqual(collect(source, [a]).docs, source);
  assert.equal(collect(source, [a], false).missing, 1);
  const [x, y] = copyGroup(source, project);
  assert.equal(x.items[0].reference.doc, y.id);
  assert.equal(y.items[0].reference.doc, x.id);
  assert.equal(a.items[0].reference.doc, b.id);
  assert.equal(copyGroup([a], project, [y])[0].items[0].reference.doc, y.id);
  const orphan = unpack(bundle("demo", [a]))[0];
  assert.notEqual(orphan.items[0].reference.doc, b.id);
  assert.equal(orphan.items[0].reference.title, b.title);
  assert.equal(imported(JSON.stringify(x)).project, undefined);
});
test("Asset deduplication, portable template copies, malformed bundles", () => {
  const a = create(),
    b = create();
  const url = "data:image/png;base64,YQ==";
  a.media = { img: url };
  b.media = { other: url };
  a.templates = [
    {
      name: "test",
      layout: { width: 63, height: 88, layers: [layer("image", "img")] },
    },
  ];
  const entries = catalog([a, b]);
  assert.equal(entries.length, 2);
  useAsset(b, entries[1]);
  assert.equal(b.templates[0].layout.layers[0].text, "other");
  assert.equal(a.templates[0].layout.layers[0].text, "img");
  const raw = bundle("demo", [a, b]),
    data = JSON.parse(raw);
  assert.equal(data.images.length, 1);
  const [x, y] = unpack(raw);
  assert.equal(x.project.id, y.project.id);
  assert.equal(x.media.img, y.media.other);
  assert.notEqual(unpack(raw)[0].project.id, x.project.id);
  data.docs[1].id = a.id;
  assert.throws(() => unpack(JSON.stringify(data)));
  data.docs[1].id = b.id;
  data.docs[0].mediaRefs[0][1] = 99;
  assert.throws(() => unpack(JSON.stringify(data)));
});
