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
test("1.9.2 discovers the stable release, ignores rollbacks and rejects prereleases",()=>{
  const stable=endpoints("stable");
  const data={...release, tag_name:stable.tag, prerelease:false,
    body:"## 更新说明\n\n2.0.0 · 正式版",
    assets:[{...release.assets[0],browser_download_url:stable.download}]};
  assert.equal(readRelease(data,"stable",41,"1.9.2").version,"2.0.0");
  assert.equal(readRelease(data,"stable",42,"2.0.0"),null);
  assert.throws(()=>readRelease({...data,prerelease:true},"stable",41,"1.9.2"));
  assert.throws(()=>readRelease({...data,body:"2.0.0-rc.1 · 候选"},"stable",41,"1.9.2"));
});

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

test("Preserve RC labels, order candidates numerically and never offer a downgrade",()=>{
  const read=(value,installed,build=0)=>readRelease({...release,body:"## 更新说明\n"+value+" · notes"},channel,build,installed);
  const rc="1.0.0-rc.1";
  assert.equal(read(rc,"0.9.9",41).version,rc);
  assert.equal(read(rc,rc),null);
  assert.equal(read("1.0.0-rc.10","1.0.0-rc.2").version,"1.0.0-rc.10");
  assert.equal(read("1.0.0",rc).version,"1.0.0");
  assert.equal(read(rc,"1.0.0",41),null);
  assert.equal(read("0.9.9",rc,1),null);
  for(const invalid of ["1.0.0-rc","1.0.0-rc.01","1.0.0-test.1","unknown"])assert.throws(()=>read(invalid,rc,10));
});
