/**
 * 绿色可移动版的落点与保护校验脚本。
 *
 * 用法：
 *   node 便携版校验.mjs [成品目录] [工作区根目录]
 *
 * 校验四件事：
 *   1. 正常使用后：程序目录里没有个人数据，个人数据都在资料库里，包外（~/.opencard、%TEMP%）没有新写入。
 *   2. 重新打包：程序被替换，资料库文件内容与修改时间都没变，资料库备份存在。
 *   3. 执行更新（远程指向本地 git 仓库，不联网）：程序被更新，资料库不动，备份存在。
 *   4. 资料库整体移走：程序仍能干净启动并给出提示，不重建旧数据。
 */
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { execFileSync, spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { pathToFileURL, fileURLToPath } from 'node:url'

// 目录清理统一用打包脚本那套自写删除（fs.rmSync 在同步盘里会“报成功却没删掉”）
const scriptDir = path.dirname(fileURLToPath(import.meta.url))
const { copyTree: copyTreeSafe, removeTree } = await import(pathToFileURL(path.join(scriptDir, '..', 'scripts', 'fs-util.mjs')).href)

const productRoot = process.argv[2] || path.resolve(scriptDir, '..', '..', 'OpenCard-便携版')
const workbenchRoot = process.argv[3] || path.resolve(scriptDir, '..', '..')
const toolRoot = path.join(process.env.LOCALAPPDATA, 'Temp', 'opencard-portable-toolchain')
const results = []

// 包外落点：这些目录在便携版运行期间发生变化，就说明数据写到包外了。
const outsideTargets = [
  path.join(os.homedir(), '.opencard'),
  path.join(process.env.LOCALAPPDATA, 'Temp', 'opencard-web-snapshots'),
  path.join(process.env.LOCALAPPDATA, 'Temp', 'opencard-web-trash'),
]
const outsideBefore = new Map(outsideTargets.map(target => [target, snapshot(target)]))

function ok(name, detail) {
  results.push({ name, pass: true, detail })
  console.log(`[校验] ✔ ${name}${detail ? ' :: ' + detail : ''}`)
}
function bad(name, detail) {
  results.push({ name, pass: false, detail })
  console.log(`[校验] ✘ ${name}${detail ? ' :: ' + detail : ''}`)
}
function hashOf(target) {
  return createHash('sha256').update(fs.readFileSync(target)).digest('hex').slice(0, 16)
}
function mtimeOf(target) {
  return fs.statSync(target).mtimeMs
}
function copyTree(source, target) {
  copyTreeSafe(source, target)
}
function snapshot(root) {
  const rows = new Map()
  if (!fs.existsSync(root)) return rows
  const walk = current => {
    for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
      const full = path.join(current, entry.name)
      if (entry.isDirectory()) walk(full)
      else rows.set(path.relative(root, full), `${fs.statSync(full).size}|${fs.statSync(full).mtimeMs}|${hashOf(full)}`)
    }
  }
  walk(root)
  return rows
}
function diffMaps(before, after) {
  const changes = []
  for (const [key, value] of after) {
    if (!before.has(key)) changes.push(`新增 ${key}`)
    else if (before.get(key) !== value) changes.push(`改动 ${key}`)
  }
  for (const key of before.keys()) if (!after.has(key)) changes.push(`删除 ${key}`)
  return changes
}
function run(command, args, options = {}) {
  return execFileSync(command, args, { encoding: 'utf8', windowsHide: true, ...options })
}

// ---------- 1. 正常使用后的落点 ----------
function checkDataPlacement(product) {
  const programDir = path.join(product, '程序')
  const libraryDir = path.join(product, '资料库')
  const dataDir = path.join(libraryDir, '.opencard')
  const forbidden = ['settings.json', 'app-state.json', 'update-state.json', 'feedback-receipts.json', 'cache', 'locales', 'staged']
  const offenders = forbidden.filter(name => fs.existsSync(path.join(programDir, name)))
  if (offenders.length === 0) ok('程序目录里没有个人数据', `检查了 ${forbidden.length} 类数据文件`)
  else bad('程序目录里没有个人数据', `出现了：${offenders.join('、')}`)

  const dataFiles = fs.existsSync(dataDir) ? fs.readdirSync(dataDir) : []
  if (dataFiles.length > 0) ok('个人数据在资料库里', `资料库/.opencard：${dataFiles.slice(0, 6).join('、')}`)
  else bad('个人数据在资料库里', '资料库/.opencard 是空的')
}

// ---------- 2. 重新打包时资料库原样保留 ----------
function checkRepackage(product) {
  const libraryDir = path.join(product, '资料库')
  const marker = path.join(libraryDir, '我的标记文件.txt')
  fs.mkdirSync(libraryDir, { recursive: true })
  fs.writeFileSync(marker, '这是我的资料，不许被覆盖\n', 'utf8')
  const fixed = new Date('2026-01-02T03:04:05Z')
  fs.utimesSync(marker, fixed, fixed)
  const beforeHash = hashOf(marker)
  const beforeMtime = mtimeOf(marker)
  // 程序目录里放一个陈旧文件：重新打包会整体替换程序目录，它必须消失。
  const staleFile = path.join(product, '程序', '陈旧文件.txt')
  fs.writeFileSync(staleFile, '旧版本残留\n', 'utf8')

  let output = ''
  try {
    output = run(process.execPath, [path.join(workbenchRoot, 'web-app', '打包便携版.mjs')], { cwd: path.join(workbenchRoot, 'web-app') })
  } catch (error) {
    bad('重新打包', '打包脚本失败：' + (error && error.message ? error.message : error))
    return
  }
  const exists = fs.existsSync(marker)
  const sameHash = exists && hashOf(marker) === beforeHash
  const sameMtime = exists && mtimeOf(marker) === beforeMtime
  if (exists && sameHash && sameMtime) ok('重新打包后资料库文件内容与修改时间都没变', `hash=${beforeHash} mtime=${new Date(beforeMtime).toISOString()}`)
  else bad('重新打包后资料库文件内容与修改时间都没变', `存在=${exists} hash一致=${sameHash} mtime一致=${sameMtime}`)

  const backups = fs.existsSync(path.join(libraryDir, '备份')) ? fs.readdirSync(path.join(libraryDir, '备份')) : []
  const backupHit = backups.some(name => fs.existsSync(path.join(libraryDir, '备份', name, '我的标记文件.txt')))
  if (backupHit) ok('重新打包前自动备份了资料库', backups.join('、'))
  else bad('重新打包前自动备份了资料库', '备份目录里没有带标记文件的副本：' + backups.join('、'))

  if (!fs.existsSync(staleFile)) ok('重新打包替换了程序部分', '程序目录被整体替换，陈旧文件已消失')
  else bad('重新打包替换了程序部分', '程序目录里的陈旧文件还在')
  if (output.includes('资料库已备份到')) ok('打包脚本报告了资料库备份', '日志含"资料库已备份到"')
}

// ---------- 3. 执行更新（本地 git 远程，不联网） ----------
function checkUpdate(product, fixtureRepo) {
  const libraryDir = path.join(product, '资料库')
  const marker = path.join(libraryDir, '我的标记文件.txt')
  fs.mkdirSync(libraryDir, { recursive: true })
  fs.writeFileSync(marker, '更新也不能动我的资料\n', 'utf8')
  const fixed = new Date('2026-02-03T04:05:06Z')
  fs.utimesSync(marker, fixed, fixed)
  const beforeHash = hashOf(marker)
  const beforeMtime = mtimeOf(marker)
  const configPath = path.join(product, '程序', '更新配置.json')
  const original = fs.readFileSync(configPath, 'utf8')
  const config = JSON.parse(original)
  config.remote = fixtureRepo
  fs.writeFileSync(configPath, JSON.stringify(config, null, 2), 'utf8')

  // 标记放在 app/dist 里：更新脚本只从远程仓库取 app/dist、server、docs、scripts 与根目录白名单文件
  const programMarker = path.join(product, '程序', 'app', 'dist', '更新标记.txt')
  if (fs.existsSync(programMarker)) fs.rmSync(programMarker, { force: true })

  let output = ''
  try {
    output = run('cmd', ['/c', path.join(product, '程序', '更新.cmd')], { cwd: path.join(product, '程序'), timeout: 300000 })
  } catch (error) {
    bad('执行更新', '更新脚本失败：' + (error && error.message ? error.message : error))
    fs.writeFileSync(configPath, original, 'utf8')
    return
  }
  fs.writeFileSync(configPath, original, 'utf8')

  if (fs.existsSync(programMarker)) ok('更新把程序换成了远程版本', '程序/app/dist/更新标记.txt 已出现')
  else bad('更新把程序换成了远程版本', '程序/app/dist/更新标记.txt 没出现；输出：' + output.replace(/\s+/g, ' ').slice(-300))

  const exists = fs.existsSync(marker)
  const sameHash = exists && hashOf(marker) === beforeHash
  const sameMtime = exists && mtimeOf(marker) === beforeMtime
  if (exists && sameHash && sameMtime) ok('更新后资料库文件内容与修改时间都没变', `hash=${beforeHash}`)
  else bad('更新后资料库文件内容与修改时间都没变', `存在=${exists} hash一致=${sameHash} mtime一致=${sameMtime}`)

  const backups = fs.existsSync(path.join(libraryDir, '备份')) ? fs.readdirSync(path.join(libraryDir, '备份')) : []
  const backupHit = backups.some(name => fs.existsSync(path.join(libraryDir, '备份', name, '我的标记文件.txt')))
  if (backupHit) ok('更新前自动备份了资料库', backups.join('、'))
  else bad('更新前自动备份了资料库', '备份目录里没有带标记文件的副本：' + backups.join('、'))
}

// ---------- 4. 资料库移走 ----------
async function checkLibraryMovedAway(product) {
  const libraryDir = path.join(product, '资料库')
  const moved = path.join(product, '资料库.已移走')
  if (!fs.existsSync(libraryDir)) {
    bad('资料库移走后仍能启动', '资料库目录本来就不存在')
    return
  }
  fs.renameSync(libraryDir, moved)
  const launcher = path.join(product, '程序', '启动.cmd')
  // 日志写进文件：接到管道时 node 的输出是缓冲的，进程被杀就丢了。
  const logPath = path.join(product, '启动日志.txt')
  const logFd = fs.openSync(logPath, 'w')
  const child = spawn('cmd', ['/c', launcher], {
    cwd: path.join(product, '程序'),
    env: { ...process.env, PATH: 'C:\\Windows\\System32', OPENCARD_WEB_NO_BROWSER: '1', OPENCARD_WEB_PORT: '1421' },
    windowsHide: true,
    stdio: ['ignore', logFd, logFd],
  })
  // 等服务真的起来（最多 40 秒），别用固定秒数
  let status = 0
  for (let index = 0; index < 40; index += 1) {
    await new Promise(resolve => setTimeout(resolve, 1000))
    try {
      const response = await fetch('http://127.0.0.1:1421/')
      status = response.status
      if (status === 200) break
    } catch { status = 0 }
  }
  let env = null
  try {
    env = await (await fetch('http://127.0.0.1:1421/api/env')).json()
  } catch {
    env = null
  }
  child.kill()
  await new Promise(resolve => setTimeout(resolve, 1500))
  try { run('taskkill', ['/PID', String(child.pid), '/T', '/F']) } catch { /* 已退出 */ }
  // 兜底：cmd 杀掉了，但真正在跑的 node 进程未必跟着走，按目录再扫一遍
  killPortableServers('opencard-portable-check')
  await new Promise(resolve => setTimeout(resolve, 500))
  const log = fs.existsSync(logPath) ? fs.readFileSync(logPath, 'utf8') : ''
  try { fs.closeSync(logFd) } catch { /* 已关闭 */ }

  if (status === 200) ok('资料库移走后程序仍能干净启动', 'GET / 返回 200')
  else bad('资料库移走后程序仍能干净启动', `GET / 状态=${status}`)
  if (log.includes('没有找到资料库目录')) ok('资料库移走后给出提示', '启动脚本打印了提示')
  else bad('资料库移走后给出提示', '启动脚本没有提示：' + log.replace(/\s+/g, ' ').slice(0, 200))
  if (env && env.libraryMissing === true) ok('服务端标记出资料库缺失', 'libraryMissing=true')
  else bad('服务端标记出资料库缺失', JSON.stringify(env))
  if (env && String(env.appStorageRoot).includes('资料库')) ok('资料库移走后数据目录仍指向包内', env.appStorageRoot)
  else bad('资料库移走后数据目录仍指向包内', JSON.stringify(env))

  // 旧数据不能被重建出来：被移走的目录内容必须原封不动，包内也不能重新长出旧数据。
  const movedMarker = path.join(moved, '我的标记文件.txt')
  const movedIntact = fs.existsSync(movedMarker)
  const rebuilt = fs.existsSync(path.join(product, '资料库', '我的标记文件.txt'))
  if (movedIntact && !rebuilt) ok('旧数据没有被重建', '被移走的资料库内容完好，包内也没有重新长出旧数据')
  else bad('旧数据没有被重建', '被移走的目录完好=' + movedIntact + ' 包内重建出旧数据=' + rebuilt)

  const restored = path.join(product, '资料库')
  removeTree(restored)
  fs.renameSync(moved, restored)
}

console.log('=== 绿色可移动版校验 ===')
console.log('成品目录：', productRoot)
checkDataPlacement(productRoot)
checkRepackage(productRoot)
const fixture = path.join(process.env.LOCALAPPDATA, 'Temp', 'opencard-update-fixture')
// 更新与「资料库移走」两个用例各用一份全新副本，避免互相干扰。
/**
 * 把指向校验临时目录的便携版服务进程结束掉。
 * 这些进程会锁住目录里的 node.exe，导致下一次校验在「复制副本」这一步直接 EBUSY 崩掉。
 */
function killPortableServers(dirFragment) {
  // 用 -File 而不是 -Command：命令行里带管道与引号，-Command 那条路在 Windows 上会把参数吃掉。
  const ps1 = path.join(toolRoot, 'kill-portable-servers.ps1')
  const script = [
    "$ErrorActionPreference = 'SilentlyContinue'",
    "Get-CimInstance Win32_Process -Filter \"Name='node.exe'\" |",
    "  Where-Object { $_.CommandLine -like '*" + dirFragment + "*' } |",
    "  ForEach-Object { Stop-Process -Id $_.ProcessId -Force }",
  ].join('\n')
  try {
    fs.mkdirSync(toolRoot, { recursive: true })
    fs.writeFileSync(ps1, script, 'utf8')
    execFileSync('powershell', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', ps1], { stdio: 'ignore', timeout: 30000 })
  } catch { /* 没有 PowerShell 就算了 */ }
}
const scratchRoot = path.join(process.env.LOCALAPPDATA, 'Temp', 'opencard-portable-check')
// 上一次校验可能还留着没结束干净的服务，先把它们停掉，否则删不掉目录
killPortableServers('opencard-portable-check')
try {
  removeTree(scratchRoot)
} catch (error) {
  bad('清理临时校验目录', String(error && error.message ? error.message : error) + '（可能有上一次的便携版服务还在运行，先结束它再重试）')
}
fs.mkdirSync(scratchRoot, { recursive: true })
const updateCase = path.join(scratchRoot, '更新用例')
copyTree(productRoot, updateCase)
if (fs.existsSync(fixture)) checkUpdate(updateCase, fixture)
else bad('执行更新', '找不到本地更新夹具：' + fixture)
const movedCase = path.join(scratchRoot, '移走用例')
copyTree(productRoot, movedCase)
await checkLibraryMovedAway(movedCase)

// 包外零写入核对
const outsideChanges = []
for (const target of outsideTargets) {
  const changes = diffMaps(outsideBefore.get(target), snapshot(target))
  if (changes.length) outsideChanges.push(path.basename(target) + '：' + changes.join('、'))
}
if (outsideChanges.length === 0) ok('包外没有写入', '用户目录与 %TEMP% 下的相关目录都没有变化')
else bad('包外没有写入', outsideChanges.join(' | '))

const failed = results.filter(item => !item.pass)
console.log(`\n合计 ${results.length} 项，通过 ${results.length - failed.length} 项，失败 ${failed.length} 项`)
fs.writeFileSync(path.join(toolRoot, 'portable-verification.json'), JSON.stringify({ productRoot, results, finishedAt: new Date().toISOString() }, null, 2), 'utf8')
if (failed.length) process.exitCode = 1
