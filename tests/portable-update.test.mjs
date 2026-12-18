import test from "node:test";
import assert from "node:assert/strict";
import { assetName, endpoints, readRelease } from "../src/portableUpdate.ts";
const channel = "nightly";
const urls = endpoints(channel);
const release = {
  tag_name: urls.tag,
  draft: false,
  name: "OpenTableGame Studio nightly · build 42",
  body: "## 更新说明\r\n\r\n0.6.10 · 新版本",
  assets: [
    { name: assetName, size: 1000, browser_download_url: urls.download },
  ],
};
test("Portable builds follow their own channel and compare build numbers", () => {
  assert.equal(readRelease(release, channel, 41, "0.6.10").build, 42);
  assert.equal(readRelease(release, channel, 42, "0.6.10"), null);
  assert.equal(readRelease(release, channel, 43, "0.6.10"), null);
  assert.throws(() => readRelease(release, "beta", 0, "0.6.1"));
  assert.throws(() => endpoints("latest"));
});
test("Standalone local builds compare numeric version components", () => {
  assert.equal(readRelease(release, channel, 0, "0.6.9").version, "0.6.10");
  assert.equal(readRelease(release, channel, 0, "0.6.10"), null);
  assert.equal(readRelease(release, channel, 0, "0.7.0"), null);
});
test("Ignore drafts, missing assets and links that leave the expected repository", () => {
  for (const patch of [
    { draft: true },
    { assets: [] },
    { name: "broken" },
    { assets: [{ ...release.assets[0], size: 0 }] },
    {
      assets: [
        {
          ...release.assets[0],
          browser_download_url: "https://example.org/test.html",
        },
      ],
    },
  ]) {
    assert.throws(() =>
      readRelease({ ...release, ...patch }, channel, 1, "0.6.1"),
    );
  }
});
