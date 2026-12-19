import {readFileSync} from "node:fs";
import assert from "node:assert/strict";
const text = path => readFileSync(path,"utf8");
const json = path => JSON.parse(text(path));
const {name,version} = json("package.json");
const lock = json("package-lock.json");
assert.match(version,/^\d+\.\d+\.\d+(?:-(?:alpha|beta|rc)\.\d+)?$/);
assert.equal(lock.version,version);
assert.equal(lock.packages[""].version,version);
assert.equal(json("src-tauri/tauri.conf.json").version,version);
for(const file of ["src-tauri/Cargo.toml","src-tauri/Cargo.lock"]){
  assert.ok(text(file).replaceAll("\r","").includes('name = "'+name+'"\nversion = "'+version+'"'),file);
}
assert.equal(text("RELEASE.md").trim().split(/\s+/)[0],version);
if(process.env.STUDIO_CHANNEL==="stable")assert.ok(!version.includes("-"),"Candidate cannot publish as stable");
console.log("Verified Studio "+version);
