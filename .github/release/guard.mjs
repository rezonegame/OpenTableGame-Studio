// Release checks run before upload and again on the exact bytes to be signed.
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {readFileSync, readdirSync, existsSync, lstatSync} from "node:fs";
import {join, resolve} from "node:path";
import {pathToFileURL} from "node:url";

export const sha = b => createHash("sha256").update(b).digest("hex");
export const json = f => JSON.parse(readFileSync(f,"utf8"));
export const targets = ["windows-x86_64","Studio-Portable.html"];
const rules = [
  ["source map", /sourceMappingURL\s*=|["']sourcesContent["']\s*:/i],
  ["private key", /-----BEGIN (?:[A-Z0-9 ]+ )?PRIVATE KEY-----/],
  ["credential", /\b(?:github_pat_[a-z0-9_]{40,}|gh[pousr]_[a-z0-9]{32,}|sk-(?:proj-)?[a-z0-9_-]{30,}|AKIA[A-Z0-9]{16})\b/i],
  ["embedded secret", /(?:api[_-]?key|client_secret|STUDIO_RELEASE_KEY|access_token)["']?\s*[:=]\s*["'][^"'\s]{16,}["']/i],
  ["host path", /(?:[a-z]:[\\/]+(?:users|agenttest|a|runner|builds|projects|workspace)[\\/]+|\/(?:home|Users|github\/workspace|builds)\/)/i],
  ["internal assets", /(?:STUDIO_INTERNAL_ONLY|(?:^|[\\/"'\s])(?:tests|research|private-data|engineering-only)[\\/]+[\w.-]+|(?:^|[\\/"'\s])\.env(?:\.local|\.production)?(?:$|["'\s]))/im],
  ["debug info", /(?:\.debug_(?:info|line|str)\x00|\.zdebug_info|[\\/:][\w.-]+\.pdb\b)/i],
];

export function scan(bytes, name) {
  assert(bytes.length, "empty payload");
  const errors = new Set();
  const inspect = s => {
    for (const [reason, pattern] of rules) if (pattern.test(s)) errors.add(reason);
  };
  const raw = bytes.toString("latin1");
  inspect(raw);
  if (name === targets[0]) {
    assert.equal(raw.slice(0,2),"MZ","expected Windows executable");
    assert.equal(raw.slice(bytes.readUInt32LE(60),bytes.readUInt32LE(60)+4),"PE\0\0","invalid PE header");
    inspect(bytes.toString("utf16le"));
    inspect(bytes.subarray(1).toString("utf16le"));
  } else {
    if (name.endsWith(".html")) assert(/<!doctype html/i.test(raw), "missing HTML document");
    if (name === targets[1]) {
      assert(!/<script\b[^>]*\bsrc\s*=/i.test(raw), "external script in standalone app");
      assert(/<script\b/i.test(raw), "missing runtime");
    }
    for (const data of raw.matchAll(/data:([\w.+-]+\/[\w.+-]+)(?:;[\w=-]+)*?;base64,(?=[A-Za-z0-9+/]{4})/gi)) {
      assert(/^(?:image\/(?:png|jpeg|gif|webp|svg\+xml|x-icon)|application\/(?:json|pdf))$/i.test(data[1]), "unapproved embedded media");
      const offset = data.index + data[0].length;
      const encoded = raw.slice(offset).match(/^[A-Za-z0-9+/]+={0,2}/)?.[0];
      if (encoded) inspect(Buffer.from(encoded, "base64").toString("latin1"));
    }
  }
  assert.equal(errors.size,0,name+" blocked: "+[...errors].join(", "));
}

export function exact(dir, names) {
  assert.deepEqual(readdirSync(dir).sort(),[...names].sort(),"unexpected release files");
  for (const n of names) assert(lstatSync(join(dir,n)).isFile(),"expected regular file");
}

export function payload(dir, names=targets) {
  exact(dir,names);
  for (const n of names) scan(readFileSync(join(dir,n)),n);
}

export function inputs() {
  const plan=json('.github/release/distribution.json');
  assert.equal(plan.channel,'stable');
  assert(Number.isSafeInteger(plan.build)&&plan.build>plan.prior.build);
  assert.deepEqual(Object.keys(plan.files).sort(),['Studio-Portable.html','Studio-Windows-x64.exe']);
  for(const hash of Object.values(plan.files))assert(/^[0-9a-f]{64}$/.test(hash));
  const notes=readFileSync('RELEASE.md','utf8').trim();
  assert.equal(notes.split(/\s+/)[0],plan.version);
  const body=readFileSync('docs/releases/'+plan.version+'.md','utf8');
  assert.equal(body.split('## 更新说明').at(-1).trim(),notes);
  for(const n of Object.keys(plan.files))assert(body.includes('https://github.com/rezonegame/OpenTableGame-Studio/releases/download/studio-stable/'+n));
  assert(!existsSync('src')&&!existsSync('src-tauri/src'),'application source does not belong in distribution');
  assert(readFileSync("LICENSE","utf8").includes("Apache License"));
  assert(readFileSync("NOTICE.md","utf8").includes("OpenTableGame Studio"));
  assert(readFileSync("docs/RIGHTS.md","utf8").includes("Apache License"));
  const version=json(existsSync(".github/release/distribution.json")?".github/release/distribution.json":"package.json").version;
  scan(readFileSync("docs/manual/Studio-Manual-"+version+".html"),"manual.html");
}

export function frontend(dir) {
  exactTree(dir, "");
  function exactTree(path, prefix) {
    for (const f of readdirSync(path, {withFileTypes:true})) {
      const n=prefix+f.name;
      if (f.isDirectory() && n==="assets") exactTree(join(path,f.name),"assets/");
      else {
        assert(f.isFile() && /^(?:index\.html|assets\/[\w.-]+\.(?:js|css|svg|png))$/.test(n),"unexpected web asset: "+n);
        scan(readFileSync(join(path,f.name)),n);
      }
    }
  }
  assert(existsSync(join(dir,"index.html")));
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href===import.meta.url) {
  const [mode,dir="payload"]=process.argv.slice(2);
  if(mode==="inputs") inputs();
  else if(mode==="frontend") frontend(dir);
  else if(mode==="both") payload(dir);
  else if(targets.includes(mode)) payload(dir,[mode]);
  else throw Error("Unknown release check");
  console.log("Release check OK:",mode);
}
