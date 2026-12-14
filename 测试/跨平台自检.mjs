import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { once } from 'node:events'
import { spawn } from 'node:child_process'
import { setTimeout as sleep } from 'node:timers/promises'
import { fontDirectories } from '../server/lib/fonts.mjs'
import { openCommand } from '../server/lib/native.mjs'
import { writeZip } from '../server/lib/zip.mjs'
import { unpackProgram } from '../scripts/fetch-program.mjs'
import { removeTree } from '../scripts/fs-util.mjs'

const folder = path.resolve(process.argv[2])
const program = path.join(folder,'程序')
const platform = process.platform === 'win32' ? 'win' : process.platform
const node = path.join(program,'runtime',platform+'-'+process.arch,platform === 'win'?'node.exe':'node')
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'opencard-smoke-'))
const external = path.join(tmp,'独立项目 01')
fs.mkdirSync(external)
const port = 18000 + Math.floor(Math.random()*10000)
const base = 'http://127.0.0.1:'+port
const config = {cwd:program, env:{...process.env,OPENCARD_WEB_PORT:String(port), OPENCARD_WEB_NO_BROWSER:'1',OPENCARD_PROJECTS_DIR:external,OPENCARD_WEB_DATA_DIR:path.join(tmp,'data')}, stdio:'inherit'}
const child = platform === 'win' ? spawn(node,['server/server.mjs'],config) : spawn('sh',['./run.sh','start'],config)
const stopped = once(child,'exit')
async function call(data) {
  const result = await fetch(base+'/api/fs',{method:'POST',headers:{'Content-Type':'application/json',Origin:base},body:JSON.stringify(data)})
  assert.equal(result.status,200)
  return result.json()
}
try {
  for (let i=0;i<100;i++) {
    if (child.exitCode !== null) throw Error('Server exited before launch')
    if (await fetch(base+'/api/env').then(r=>r.ok).catch(()=>false)) break
    await sleep(100)
  }
  const info = await (await fetch(base+'/api/env')).json()
  assert.equal(info.platform,process.platform)
  assert.equal(info.projectRoot,external)
  assert.ok(info.portable)
  assert.ok((await (await fetch(base)).text()).includes('/assets/index-'))
  const target = path.join(external,'卡牌 A.ocdocument')
  const renamed = path.join(external,'测试.ocdocument')
  await call({op:'writeText',path:target,content:'正反面'})
  await call({op:'rename',oldPath:target,newPath:renamed})
  assert.equal((await call({op:'readText',path:renamed})).content,'正反面')
  assert.ok((await call({op:'roots'})).roots.length > 0)
  assert.equal((await fetch(base+'/api/env',{headers:{Origin:'https://example.org'}})).status,403)
  assert.equal(openCommand('darwin',target,true)[1][0],'-R')
  assert.equal(openCommand('linux',target)[0],'xdg-open')
  assert.ok(fontDirectories('darwin').includes('/Library/Fonts'))
  assert.ok(fontDirectories('linux').length >= 2)
  const zip = writeZip([{path:'main/server/server.mjs',data:'test'}, {path:'main/资料库/a',data:'ignored'}])
  unpackProgram(zip,tmp,['server'],[])
  assert.equal(fs.readFileSync(path.join(tmp,'server/server.mjs'),'utf8'),'test')
  assert.ok(!fs.existsSync(path.join(tmp,'资料库')))
  assert.throws(()=>unpackProgram(writeZip([{path:'main/server/../bad',data:'bad'}]),tmp,['server'],[]))
  console.log('PASS',platform,process.arch,info.version)
} finally {
  if (child.exitCode===null) child.kill()
  await stopped
  removeTree(tmp)
}
