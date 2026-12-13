/**
 * 打包「绿色可移动版」。
 *
 * 产出：一个自包含文件夹（拷进 U 盘就能用），里面只有两个分区：
 *   程序\    程序文件（启动脚本、自带 Node、前端产物、本地服务端、脚本、文档）
 *   资料库\  用户的全部个人数据（设置、应用状态、缓存、语言文件、拖放落地文件、项目）
 *
 * 规矩：
 * - 打包脚本**只生成/替换「程序」目录**；已有的「资料库」原样保留，绝不覆盖、绝不删除、绝不清空。
 * - 替换程序之前，先把资料库整份复制到「资料库\备份\资料库-<时间戳>\」。
 * - 成品目录不进 git（仓库根 .gitignore 已排除），资料库内容也不会被复制进仓库任何位置。
 *
 * 用法：
 *   node 打包便携版.mjs            # 需要时自动下载官方 Node 运行时
 *   node 打包便携版.mjs --offline  # 不联网，必须已有本地缓存的 Node 运行时压缩包
 */
import fs from 'node:fs'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { fileURLToPath } from 'node:url'

import { readZip } from './server/lib/zip.mjs'
import { copyTree as copyTreeSafe, emptyDirectory } from './scripts/fs-util.mjs'

const here = path.dirname(fileURLToPath(import.meta.url))
const workbenchRoot = path.resolve(here, '..')
const productName = 'OpenCard-便携版'
const productRoot = path.join(workbenchRoot, productName)
const programRoot = path.join(productRoot, '程序')
const libraryRoot = path.join(productRoot, '资料库')
const libraryDataRoot = path.join(libraryRoot, '.opencard')
const libraryBackupRoot = path.join(libraryRoot, '备份')
const templateRoot = path.join(here, '便携版模板')
const offline = process.argv.includes('--offline')

/** 自带的 Node 运行时：官方发行版，来源与校验值写死在下面。 */
const NODE_VERSION = 'v24.12.0'
const NODE_PLATFORM = 'win-x64'
const NODE_ARCHIVE = `node-${NODE_VERSION}-${NODE_PLATFORM}.zip`
const NODE_URL = `https://nodejs.org/dist/${NODE_VERSION}/${NODE_ARCHIVE}`
// 官方 SHASUMS256.txt 里 node-v24.12.0-win-x64.zip 的校验值（来源：https://nodejs.org/dist/v24.12.0/SHASUMS256.txt）
const NODE_SHA256 = '9c125f61ae947b52e779095830f9cac267846a043ef7192183c84016aaad2812'
const NODE_CACHE = path.join(process.env.LOCALAPPDATA || path.join(workbenchRoot, '.cache'), 'opencard-portable-toolchain')
const NODE_FILES = new Set(['node.exe', 'LICENSE', 'README.md'])

function say(line) {
  console.log(line)
}

function stamp() {
  const now = new Date()
  const pad = value => String(value).padStart(2, '0')
  return `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`
}

function copyTree(source, target, options = {}) {
  // 用手写递归而不是 fs.cpSync：后者在中文源路径上会把进程打崩（0xC0000409）。
  copyTreeSafe(source, target, { filter: options.filter })
}

/** 把文本文件里的换行统一成 CRLF：cmd.exe 只认 CRLF。 */
function toCrLf(filePath) {
  if (!fs.existsSync(filePath)) return
  const text = fs.readFileSync(filePath, 'utf8')
  fs.writeFileSync(filePath, text.replace(/\r?\n/g, '\r\n'), 'utf8')
}

async function ensureNodeArchive() {
  fs.mkdirSync(NODE_CACHE, { recursive: true })
  const archivePath = path.join(NODE_CACHE, NODE_ARCHIVE)
  if (fs.existsSync(archivePath) && fs.statSync(archivePath).size > 0) {
    return archivePath
  }
  if (offline) {
    throw new Error(`离线模式：本地没有缓存的 Node 压缩包（${archivePath}）。请先联网跑一次打包，或把该文件放到这个位置。`)
  }
  say(`[打包] 正在下载官方 Node 运行时：${NODE_URL}`)
  const response = await fetch(NODE_URL, { redirect: 'follow' })
  if (!response.ok) throw new Error(`下载 Node 运行时失败：HTTP ${response.status}`)
  const bytes = Buffer.from(await response.arrayBuffer())
  fs.writeFileSync(archivePath, bytes)
  say(`[打包] 下载完成：${(bytes.length / 1048576).toFixed(1)} MB`)
  return archivePath
}

function verifyNodeArchive(archivePath) {
  const hash = createHash('sha256').update(fs.readFileSync(archivePath)).digest('hex')
  if (NODE_SHA256 && hash !== NODE_SHA256.toLowerCase()) {
    throw new Error(`Node 运行时校验不通过：期望 ${NODE_SHA256}，实际 ${hash}`)
  }
  say(`[打包] Node 运行时 SHA-256：${hash}`)
  return hash
}

/** 从官方 zip 里取出 node.exe 等文件。 */
function extractRuntime(archivePath, runtimeDir) {
  const entries = readZip(fs.readFileSync(archivePath))
  fs.mkdirSync(runtimeDir, { recursive: true })
  const written = []
  for (const entry of entries) {
    const segments = entry.path.replace(/\\/g, '/').split('/').filter(Boolean)
    // 只取压缩包根目录下的那几个文件（node.exe / LICENSE / README.md），
    // 免得把 node_modules 里几十个同名 LICENSE 也搬进来。
    if (segments.length !== 2) continue
    const name = segments[1]
    if (!NODE_FILES.has(name)) continue
    if (!entry.size) continue
    fs.writeFileSync(path.join(runtimeDir, name), entry.read())
    written.push(name)
  }
  if (!written.includes('node.exe')) throw new Error('Node 压缩包里没有 node.exe，压缩包可能不对')
  return written
}

/** 程序目录里不允许出现的个人数据文件（打包后自检用）。 */
const FORBIDDEN_IN_PROGRAM = ['settings.json', 'app-state.json', 'update-state.json', 'feedback-receipts.json', 'cache', 'locales', 'staged']

function assertNoPersonalDataInProgram() {
  const offenders = []
  for (const name of FORBIDDEN_IN_PROGRAM) {
    const target = path.join(programRoot, name)
    if (fs.existsSync(target)) offenders.push(name)
  }
  if (offenders.length) {
    throw new Error(`程序目录里出现了个人数据文件：${offenders.join('、')}（这些必须只存在于资料库里）`)
  }
}

/** 打包前把资料库整份备份一份（只复制，不动原文件）。 */
function backupLibrary() {
  if (!fs.existsSync(libraryRoot)) return null
  const target = path.join(libraryBackupRoot, `资料库-${stamp()}`)
  fs.mkdirSync(libraryBackupRoot, { recursive: true })
  copyTree(libraryRoot, target, { filter: source => !source.startsWith(libraryBackupRoot) })
  say(`[打包] 资料库已备份到：${path.relative(productRoot, target)}`)
  return target
}

function writeLibraryReadme() {
  fs.mkdirSync(libraryDataRoot, { recursive: true })
  fs.mkdirSync(libraryBackupRoot, { recursive: true })
  for (const dir of [path.join(libraryDataRoot, 'cache', 'snapshots'), path.join(libraryDataRoot, 'cache', 'network'), path.join(libraryDataRoot, 'cache', 'staged'), path.join(libraryDataRoot, 'locales'), path.join(libraryDataRoot, 'templates'), path.join(libraryDataRoot, 'packages')]) {
    fs.mkdirSync(dir, { recursive: true })
  }
  fs.writeFileSync(path.join(libraryRoot, '资料库说明.txt'), [
    '这是你的资料库（个人数据区）。',
    '',
    '放在这里的东西：',
    '  .opencard\    程序为本机生成的设置、应用状态、最近打开记录、用户语言文件、缓存、拖放落地文件',
    '  备份\         更新/重新打包前自动生成的资料库副本（带时间戳）',
    '  其余目录       你自己的项目、卡牌、资源等（随便建文件夹放进来）',
    '',
    '规矩：',
    '  - 更新或重新打包只替换「程序」目录，资料库里的东西原样保留。',
    '  - 资料库整个文件夹可以随时拷走、换电脑、换盘符。',
    '',
  ].join('\r\n'), 'utf8')
}

function writeProductReadme() {
  fs.writeFileSync(path.join(productRoot, 'README.md'), [
    '# OpenCard 绿色可移动版',
    '',
    '整个文件夹拷到 U 盘就能用：不安装、不写注册表、不改 PATH、不联网。',
    '',
    '## 怎么启动',
    '',
    '双击 **程序\\启动.cmd**。浏览器会自动打开 http://127.0.0.1:1420。',
    '',
    '## 目录分工',
    '',
    '| 目录 | 是什么 | 会不会被更新动到 |',
    '|---|---|---|',
    '| 程序\\ | 程序文件：启动脚本、自带 Node 运行时、前端产物、本地服务端、脚本、文档 | 会（更新时整体替换，失败自动回退） |',
    '| 资料库\\ | 你的全部个人数据：设置、应用状态、最近打开记录、用户语言文件、缓存、拖放落地文件，以及你自己的项目与卡牌 | 不会（更新前还会自动备份一份） |',
    '',
    '程序目录里不放任何个人数据；所有个人数据都写在资料库里，包外（~/.opencard、%TEMP%、注册表）也不写。',
    '',
    '## 更新',
    '',
    '双击 **程序\\更新.cmd**。远程仓库地址写在 程序\\更新配置.json 的 remote 字段；',
    '留空表示不启用更新（脚本不联网、不改任何文件）。',
    '更新只替换程序目录，资料库不动，并在更新前自动把资料库备份到 资料库\\备份\\。',
    '',
    '## 没有装 Git 的机器',
    '',
    '便携版不自带 Git。没装 Git for Windows 时，版本控制（协作空间）会提示不可用，',
    '其余功能（设计、导出、资源包、模板等）照常使用。',
    '',
  ].join('\r\n'), 'utf8')
}

function directorySize(target) {
  let total = 0
  const walk = current => {
    for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
      const full = path.join(current, entry.name)
      if (entry.isDirectory()) walk(full)
      else total += fs.statSync(full).size
    }
  }
  if (fs.existsSync(target)) walk(target)
  return total
}

async function main() {
  const distIndex = path.join(here, 'app', 'dist', 'index.html')
  if (!fs.existsSync(distIndex)) {
    throw new Error('前端还没构建：请先运行 build.ps1，再运行本脚本。')
  }
  const archivePath = await ensureNodeArchive()
  verifyNodeArchive(archivePath)

  // 资料库先备份，再动程序；资料库本身从头到尾不删不清空。
  backupLibrary()

  // 整体替换程序目录：清空内容但保留目录本身（同步盘常常锁住目录，rmdir 会 EBUSY）。
  try {
    emptyDirectory(programRoot)
  } catch (error) {
    throw new Error('没能替换程序目录：' + String(error && error.message ? error.message : error)
      + '。常见原因：便携版还在运行（先把它关掉），或文件被其它程序占用。')
  }
  fs.mkdirSync(programRoot, { recursive: true })

  // 程序文件
  copyTree(path.join(here, 'server'), path.join(programRoot, 'server'))
  copyTree(path.join(here, 'app', 'dist'), path.join(programRoot, 'app', 'dist'))
  copyTree(path.join(here, 'scripts'), path.join(programRoot, 'scripts'))
  for (const name of fs.readdirSync(templateRoot)) {
    const source = path.join(templateRoot, name)
    const stat = fs.statSync(source)
    if (stat.isDirectory()) continue
    fs.copyFileSync(source, path.join(programRoot, name))
  }
  // 许可声明随程序一起分发（Apache-2.0 要求分发时附带许可证副本）
  for (const name of ['LICENSE', 'NOTICE.md']) {
    const source = path.join(here, name)
    if (fs.existsSync(source)) fs.copyFileSync(source, path.join(programRoot, name))
  }
  const docsSource = path.join(here, 'docs')
  if (fs.existsSync(docsSource)) {
    copyTree(docsSource, path.join(programRoot, 'docs'))
  }
  const written = extractRuntime(archivePath, path.join(programRoot, 'runtime'))
  say(`[打包] 自带 Node 运行时：${written.join('、')}`)

  // cmd 脚本一律 CRLF（cmd.exe 不认 LF）
  for (const name of fs.readdirSync(programRoot)) {
    if (name.endsWith('.cmd') || name.endsWith('.bat')) toCrLf(path.join(programRoot, name))
  }

  // 资料库：没有就建一个空的；有就原样保留
  writeLibraryReadme()
  writeProductReadme()
  assertNoPersonalDataInProgram()

  const programSize = directorySize(programRoot)
  const librarySize = directorySize(libraryRoot)
  say('')
  say(`[打包] 成品目录：${productRoot}`)
  say(`[打包] 程序目录：${(programSize / 1048576).toFixed(1)} MB`)
  say(`[打包] 资料库目录：${(librarySize / 1048576).toFixed(1)} MB（用户数据，不进 git）`)
  say(`[打包] 合计：${((programSize + librarySize) / 1048576).toFixed(1)} MB`)
  say('[打包] 启动方式：双击 程序目录下的 启动.cmd')
}

await main()
