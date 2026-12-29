// Detached Ed25519 coverage for both apps. The original Windows updater stays compatible.
import {createPrivateKey, createPublicKey, sign, verify} from "node:crypto";
import {existsSync,readFileSync, writeFileSync} from "node:fs";
import {pathToFileURL} from "node:url";
import assert from "node:assert/strict";
import {sha,json,payload,exact,targets} from "./guard.mjs";

const manifest="Studio-release.json", signature="Studio-release.sig";
const update=["windows-x86_64.signed","windows-x86_64.otgs"];
const [native,portable]=targets;
const exe="Studio-Windows-x64.exe";
const fileNames=[exe,portable,...update];
const digest = data => ({size:data.length,sha256:sha(data)});
const encode = obj => Buffer.from(JSON.stringify(obj,null,2)+"\n");
export function check(bytes,sig,pub,files,expected) {
  assert(verify(null,bytes,pub,sig),"invalid publisher signature");
  const m=JSON.parse(bytes);
  assert.equal(m.schema,1);
  assert.equal(m.product,"OpenTableGame Studio");
  for (const [k,v] of Object.entries(expected)) assert.equal(m[k],v,k);
  assert.deepEqual(Object.keys(m.files).sort(),[...fileNames].sort());
  for (const n of fileNames) assert.deepEqual(m.files[n],digest(files[n]),"unexpected "+n);
  const signed=files[update[0]];
  const meta=signed.subarray(128);
  assert(verify(null,meta,pub,Buffer.from(signed.subarray(0,128).toString(),"hex")));
  const info=JSON.parse(meta);
  for (const k of ["version","build","channel"]) assert.equal(info[k],m[k]);
  assert.equal(info.target,native);
  assert.deepEqual(digest(files[exe]),{size:info.size,sha256:info.sha256});
  assert(files[update[1]].equals(Buffer.concat([signed,Buffer.from("\n"),files[exe]])));
}
function main() {
  const [mode,folder]=process.argv.slice(2);
  assert(["sign","verify"].includes(mode) && (!folder || mode==="verify"));
  const out=folder||"publish";
  const pub=createPublicKey({key:Buffer.from("302a300506032b6570032100"+readFileSync("src-tauri/update.pub","utf8").trim(),"hex"),type:"spki",format:"der"});
  const version=json(existsSync(".github/release/distribution.json")?".github/release/distribution.json":"package.json").version;
  const build=Number(process.env.STUDIO_BUILD);
  const channel=process.env.STUDIO_CHANNEL||"stable";
  assert(Number.isSafeInteger(build)&&build>0,"set STUDIO_BUILD");
  const expected={version,build,channel};
  if (!folder) {
    payload("payload");
    exact(out,mode==="sign"?update:[...update,manifest,signature]);
  }
  const files=Object.fromEntries(fileNames.map(n=>[n,readFileSync(
    folder?folder+"/"+n:n===exe?"payload/"+native:n===portable?"payload/"+portable:out+"/"+n)]));
  if (mode==="sign") {
    const key=createPrivateKey({key:Buffer.from(process.env.STUDIO_RELEASE_KEY.trim(),"base64"),type:"pkcs8",format:"der"});
    const revision=process.env.GITHUB_SHA;
    assert(/^[0-9a-f]{40}$/.test(revision));
    const bytes=encode({
      schema:1,product:"OpenTableGame Studio",...expected,revision,
      rights:{license:"Apache-2.0",notices:["LICENSE","NOTICE.md","docs/RIGHTS.md"],
        licenseScope:"Published source at this revision; third-party licenses apply separately."},
      files:Object.fromEntries(fileNames.map(n=>[n,digest(files[n])]))
    });
    const sig=sign(null,bytes,key);
    check(bytes,sig,pub,files,expected);
    writeFileSync(out+"/"+manifest,bytes);
    writeFileSync(out+"/"+signature,sig);
  }
  const bytes=readFileSync(out+"/"+manifest);
  if(!folder) expected.revision=process.env.GITHUB_SHA;
  check(bytes,readFileSync(out+"/"+signature),pub,files,expected);
  console.log("Verified signed inventory and Windows updater for",version,build);
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href===import.meta.url) main();
