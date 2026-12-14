// Run with Node 24 and tar. Only package new, empty output paths.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { copyTree } from './scripts/fs-util.mjs'
import { readZip, writeZip } from './server/lib/zip.mjs'

const hashes = {
  'darwin-arm64': 'a729e07b7a04780eaf657544ab0a6d6c25a64a06f835cbc4caf50d9fe4126e14',
  'darwin-x64': '584e8ea7a28ae61bd74d550c23883026b6febf7c0def35588a0ff62128875272',
  'linux-arm64': 'b6f6681e3560e4d61ffbcd6686e25640624276f4b6b28015647bbeee0fb9a5a8',
  'linux-x64': 'dde10a3a9dc4b3a942ecd0aef322dd9ed3ad869eebe7988cfba8101efd6ea937',
  'win-arm64': 'e182bd1026a6811c5ef22d8380dcc0bbb78006f752ee911f830f9b418e0da22f',
  'win-x64': '97cde0e6f2bfc44422cdb37ea507ca06f257b8bd70852ee532d44684e46561fc',
}
const version = 'v24.24.0'
const source = import.meta.dirname
const option = name => process.argv.slice(2).find(s => s.startsWith('--'+name+'='))?.split('=').slice(1).join('=')
const output = path.resolve(option('out') || path.join(source, '../发行包'))
const target = option('target') || 'all'
const platforms = Object.keys(hashes).filter(key => target === 'all' || key === target || key.startsWith(target+'-'))
if (!platforms.length) throw Error('Use --target=all|win|darwin|linux|<os>-<arch>')
const cache = path.resolve(option('cache') || path.join(os.tmpdir(), 'opencard-runtimes'))
const folder = path.join(output, 'OpenCard-' + target)
const program = path.join(folder, '程序')
const template = path.join(source, '便携版模板')
const digest = data => createHash('sha256').update(data).digest('hex')
const text = (file, value) => fs.writeFileSync(file, value.replace(/\r?\n/g, file.endsWith('.cmd') ? '\r\n' : '\n'), {mode: 0o755})
if (!fs.existsSync(path.join(source, 'app/dist/index.html'))) throw Error('Build app/dist first')
fs.mkdirSync(output, {recursive:true})
fs.mkdirSync(cache, {recursive:true})
if (fs.existsSync(folder) || fs.existsSync(folder+'.zip')) throw Error('请选择新的空输出路径 --out=...')
fs.mkdirSync(folder)
for (const entry of ['server','app/dist','scripts','docs','LICENSE','NOTICE.md','README.md']) {
  copyTree(path.join(source,entry),path.join(program,entry))
}
for (const name of fs.readdirSync(template)) {
  const sourceFile = path.join(template,name)
  if (name === '更新配置.json') fs.copyFileSync(sourceFile,path.join(program,name))
  else text(path.join(program,name),fs.readFileSync(sourceFile,'utf8'))
}
const actions = {start:'启动', update:'更新', import:'导入旧数据'}
for (const [action,label] of Object.entries(actions)) {
  if (platforms.some(key => key.startsWith('win-'))) {
    text(path.join(folder,label+'-Windows.cmd'),'@echo off\nchcp 65001 >nul\ncall "%~dp0程序\\run.cmd" '+action+'\n')
  }
  for (const [platform,ext] of [['darwin','macOS.command'],['linux','Linux.sh']]) {
    if (platforms.some(key => key.startsWith(platform+'-'))) {
      text(path.join(folder,label+'-'+ext),'#!/bin/sh\ncd "$(dirname "$0")" || exit 1\nsh "./程序/run.sh" '+action+' || { echo "OpenCard failed. Press Return."; read -r reply; exit 1; }\n')
    }
  }
}
copyTree(path.join(source,'docs/跨平台使用.md'),path.join(folder,'使用说明.md'))
fs.mkdirSync(path.join(folder,'资料库'))
fs.writeFileSync(path.join(folder,'资料库','说明.txt'),'此处存放设置和缓存。项目可保存在任意独立目录。请保留此文件夹。\n')
for (const key of platforms) {
  const windows = key.startsWith('win-')
  const base = 'node-'+version+'-'+key
  const name = base+(windows ? '.zip' : '.tar.gz')
  const file = path.join(cache,name)
  if (!fs.existsSync(file) && !process.argv.includes('--offline')) {
    const response = await fetch('https://nodejs.org/dist/'+version+'/'+name)
    if (!response.ok) throw Error(name+' '+response.status)
    const data = Buffer.from(await response.arrayBuffer())
    if (digest(data)!==hashes[key]) throw Error('Checksum failed: '+name)
    fs.writeFileSync(file,data)
  }
  const data = fs.readFileSync(file)
  if (digest(data)!==hashes[key]) throw Error('Checksum failed: '+name)
  const dest = path.join(program,'runtime',key)
  fs.mkdirSync(dest,{recursive:true})
  if (windows) {
    const zip = readZip(data)
    for (const item of ['node.exe','LICENSE']) {
      const entry = zip.find(e => e.path === base+'/'+item)
      fs.writeFileSync(path.join(dest,item),entry.read())
    }
  } else {
    for (const item of ['bin/node','LICENSE']) {
      const bytes = execFileSync('tar',['-xOzf',file,base+'/'+item],{maxBuffer:200*1024*1024})
      fs.writeFileSync(path.join(dest,path.basename(item)),bytes,{mode:item==='bin/node'?0o755:0o644})
    }
  }
  console.log('Verified '+name)
}
fs.writeFileSync(path.join(program,'runtime','version.json'), JSON.stringify({version,platforms},null,2))
if (!process.argv.includes('--folder-only')) {
  const entries = []
  function visit(dir) {
    for (const entry of fs.readdirSync(dir, {withFileTypes:true})) {
      const full = path.join(dir,entry.name)
      if (entry.isDirectory()) { visit(full); continue }
      const relative = path.relative(output,full).split(path.sep).join('/')
      const executable = /(?:\/node|\.command|\.sh)$/.test(relative)
      entries.push({path:relative, data:fs.readFileSync(full), mode:executable?0o100755:0o100644})
    }
  }
  visit(folder)
  const bytes = writeZip(entries)
  fs.writeFileSync(folder+'.zip',bytes,{flag:'wx'})
  fs.writeFileSync(folder+'.zip.sha256',digest(bytes)+'  '+path.basename(folder)+'.zip\n')
}
console.log(folder)
