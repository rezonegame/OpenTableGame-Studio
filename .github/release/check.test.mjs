import test from "node:test";
import assert from "node:assert/strict";
import {generateKeyPairSync} from "node:crypto";
import {execFileSync} from "node:child_process";
import {mkdtempSync,mkdirSync,writeFileSync,readFileSync,rmSync,copyFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {join,resolve} from "node:path";
import {scan,targets,payload} from "./guard.mjs";
const [native,portable]=targets;
const app=s=>Buffer.from("<!doctype html><script>"+s+"</script>");
const pe=Buffer.alloc(160);
pe.write("MZ");pe.writeUInt32LE(80,60);pe.write("PE",80);
for(const [reason,str] of [
  ["source map","//# sourceMappingURL=app.map"],
  ["private key","-----BEGIN PRIVATE KEY-----"],
  ["credential","ghp_"+"X".repeat(36)],
  ["embedded secret",'api_key="'+"x".repeat(25)+'"'],
  ["host path","C:\\Users\\tester\\.cargo\\src"],
  ["internal assets","STUDIO_INTERNAL_ONLY"],
  ["debug info","/secret.pdb"],
  ["internal assets","/tests/smoke.py"],
]) test("block "+reason,()=>{
  assert.throws(()=>scan(app(str),portable),new RegExp(reason));
  assert.throws(()=>scan(Buffer.concat([pe,Buffer.from(str,"utf16le")]),native),new RegExp(reason));
});
test("reject embedded internal notes",()=>{
  const encoded=Buffer.from("STUDIO_INTERNAL_ONLY").toString("base64");
  assert.throws(()=>scan(app("data:application/json;base64,"+encoded),portable),/internal assets/);
});
test("sign only approved files; reject modification on either platform",t=>{
  const cwd=mkdtempSync(join(tmpdir(),"studio-check-"));
  t.after(()=>rmSync(cwd,{recursive:true,force:true}));
  const put=(p,b)=>writeFileSync(join(cwd,p),b);
  for(const n of ["src-tauri","payload"])mkdirSync(join(cwd,n));
  const {publicKey,privateKey}=generateKeyPairSync("ed25519");
  put("src-tauri/update.pub",publicKey.export({format:"der",type:"spki"}).subarray(-32).toString("hex"));
  put("package.json",JSON.stringify({version:"0.0.1"}));
  put("RELEASE.md","0.0.1 test");
  put("payload/"+native,pe);put("payload/"+portable,app("test"));
  const env={...process.env,STUDIO_CHANNEL:"stable",STUDIO_BUILD:"1",GITHUB_SHA:"a".repeat(40),
    STUDIO_RELEASE_KEY:privateKey.export({format:"der",type:"pkcs8"}).toString("base64")};
  const node=(f,...args)=>execFileSync(process.execPath,[resolve(f),...args],{cwd,env,stdio:"pipe"});
  node("scripts/sign.mjs");
  const tool=".github/release/manifest.mjs";
  node(tool,"sign");
  delete env.STUDIO_RELEASE_KEY;
  node(tool,"verify");
  const dir=join(cwd,"publish");
  copyFileSync(join(cwd,"payload",native),join(dir,"Studio-Windows-x64.exe"));
  copyFileSync(join(cwd,"payload",portable),join(dir,portable));
  node(tool,"verify",dir);
  for(const n of [portable,"Studio-Windows-x64.exe","Studio-release.json","Studio-release.sig","windows-x86_64.otgs","windows-x86_64.signed"]){
    const original=readFileSync(join(dir,n));
    const changed=Buffer.from(original);
    changed[0]^=1;
    writeFileSync(join(dir,n),changed);
    assert.throws(()=>node(tool,"verify",dir));
    writeFileSync(join(dir,n),original);
  }
  put("payload/private-notes.md","internal");
  assert.throws(()=>payload(join(cwd,"payload")),/unexpected release files/);
});
