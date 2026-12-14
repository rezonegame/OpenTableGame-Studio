/**
 * 更新脚本：只更新「程序」部分，绝不碰「资料库」里的内容。
 *
 * 目录约定（便携包根目录）：
 *   程序\      程序文件（本脚本只动这里）
 *   资料库\    用户的全部个人数据（更新前后都不读写它的内容）
 *
 * 流程：
 * 1. 读 程序\更新配置.json 的 remote；为空就直接退出 —— 不联网、不改任何文件。
 * 2. 把资料库整份复制到 资料库\备份\资料库-<时间戳>\（只复制，不改动原文件）。
 * 3. 把当前程序文件复制到 程序\.更新回滚\程序-<时间戳>\，作为回退点。
 * 4. 从 remote（可以是 https 地址，也可以是本地 git 仓库目录）clone 出新程序并替换程序文件。
 * 5. 任何一步失败：用回退点还原程序，资料库自始至终不参与更新。
 */
import fs from 'node:fs'
import path from 'node:path'
import { githubProgram } from './fetch-program.mjs'
import { execFile } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'

import { copyTree, removeTree } from './fs-util.mjs'

const execFileAsync = promisify(execFile)
const programRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const packageRoot = path.resolve(programRoot, '..')
const configPath = path.join(programRoot, '更新配置.json')
const libraryRoot = path.join(packageRoot, '资料库')
const libraryBackupRoot = path.join(libraryRoot, '备份')
/** Rollback covers only program files. */
const rollbackRoot = path.join(programRoot, '.更新回滚')

/** 属于「程序」的部分：更新时会被替换。资料库不在其中。
 *
 * 远程仓库的根目录就是「程序」目录的形状：
 *   - app/dist  前端构建产物（只取 dist，app/src 是源码，不进产品）
 *   - server    本地服务端
 *   - docs      文档
 *   - scripts   运行时脚本（本脚本自己）
 *   - 根目录下的固定文件（白名单：启动/更新脚本、说明、许可声明）
 * runtime 不在其中：它就是正在跑这个脚本的 node.exe，替换不了。
 */
const PROGRAM_DIRS = [
  ['app/dist', 'app/dist'],
  ['server', 'server'],
  ['docs', 'docs'],
  ['scripts', 'scripts'],
]
const PROGRAM_ROOT_FILES = ['run.sh', 'run.cmd', '启动.cmd', '更新.cmd', '导入旧数据.cmd', 'README.md', 'LICENSE', 'NOTICE.md']

function stamp() {
  const now = new Date()
  const pad = value => String(value).padStart(2, '0')
  return `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`
}

function say(line) {
  console.log(line)
}

async function hasGit() {
  try {
    await execFileAsync('git', ['--version'], { windowsHide: true })
    return true
  } catch {
    return false
  }
}

/** 复制整份资料库到备份目录：只读源目录，原文件的内容与修改时间都不动。 */
function backupLibrary() {
  if (!fs.existsSync(libraryRoot)) {
    say('[更新] 包内没有资料库目录，跳过资料库备份。')
    return null
  }
  // Do not duplicate transient caches or follow links into external projects.
  const target = path.join(libraryBackupRoot, `资料库-${stamp()}`)
  fs.mkdirSync(libraryBackupRoot, { recursive: true })
  copyTree(libraryRoot, target, { filter: source => !source.startsWith(libraryBackupRoot) && source !== path.join(libraryRoot, '.opencard', 'cache') && !fs.lstatSync(source).isSymbolicLink() })
  say(`[更新] 资料库已备份到：${path.relative(packageRoot, target)}`)
  return target
}

/** 把当前程序文件复制到回滚目录。 */
function snapshotProgram() {
  const target = path.join(rollbackRoot, `程序-${stamp()}`)
  fs.mkdirSync(target, { recursive: true })
  for (const [relative] of PROGRAM_DIRS) {
    const source = path.join(programRoot, relative)
    if (!fs.existsSync(source)) continue
    copyTree(source, path.join(target, relative))
  }
  for (const entry of PROGRAM_ROOT_FILES) {
    const source = path.join(programRoot, entry)
    if (!fs.existsSync(source)) continue
    copyTree(source, path.join(target, entry))
  }
  return target
}

/** 用回滚目录里的副本还原程序文件。 */
function restoreProgram(snapshot) {
  if (!snapshot) return
  const restoreOne = relative => {
    const source = path.join(snapshot, relative)
    const target = path.join(programRoot, relative)
    if (!fs.existsSync(source)) return
    try {
      removeTree(target)
      fs.mkdirSync(path.dirname(target), { recursive: true })
      copyTree(source, target)
    } catch (error) {
      say('[更新] 还原 ' + relative + ' 失败：' + (error && error.message ? error.message : error))
    }
  }
  for (const [relative] of PROGRAM_DIRS) restoreOne(relative)
  for (const entry of PROGRAM_ROOT_FILES) restoreOne(entry)
  say('[更新] 已回退到更新前的程序版本。')
}

async function main() {
  let config = {}
  try {
    config = JSON.parse(fs.readFileSync(configPath, 'utf8'))
  } catch {
    say(`[更新] 读不到更新配置：${path.relative(packageRoot, configPath)}`)
    process.exitCode = 1
    return
  }
  const remote = String(config.remote ?? '').trim()
  if (!remote) {
    say('[更新] 更新配置里的 remote 是空的：本次不联网、不改动任何文件。')
    say('[更新] 想启用更新：把公开仓库地址填进 程序\更新配置.json 的 remote 字段，再运行一次本脚本。')
    say('[更新] 资料库不会被更新影响；程序文件只在你主动执行更新时才会被替换。')
    return
  }

  const cloneDir = path.join(programRoot, '.更新临时')
  removeTree(cloneDir)
  let snapshot = null
  try {
    say(`[更新] 正在从 ${remote} 拉取...（branch=${String(config.branch ?? 'main')}）`)
    const branch = String(config.branch ?? 'main')
    if (!await githubProgram(remote, branch, cloneDir, PROGRAM_DIRS.map(([dir]) => dir), PROGRAM_ROOT_FILES)) {
      if (!await hasGit()) throw Error('自定义仓库需要 Git，请安装 Git 后重试。')
      await execFileAsync('git', ['clone', '--depth', '1', '--branch', branch, '--', remote, cloneDir], {windowsHide:true, timeout:300000})
    }
    const distIndex = path.join(cloneDir, 'app', 'dist', 'index.html')
    const serverDir = path.join(cloneDir, 'server')
    if (!fs.existsSync(distIndex) || !fs.existsSync(serverDir)) {
      throw new Error('远程仓库里没有可直接使用的程序产物（需要 app/dist 与 server）。请在开发机上运行「打包便携版」后，把成品里的「程序」部分放进远程仓库。')
    }
    for (const required of ['run.sh', 'run.cmd', 'scripts/update.mjs', 'scripts/fetch-program.mjs', 'server/server.mjs']) {
      if (!fs.existsSync(path.join(cloneDir, required))) throw Error('更新源尚未提供兼容的跨平台版本，已保留本机版本。')
    }
    backupLibrary()
    snapshot = snapshotProgram()
    for (const [relative] of PROGRAM_DIRS) {
      const source = path.join(cloneDir, relative)
      if (!fs.existsSync(source)) continue
      const target = path.join(programRoot, relative)
      removeTree(target)
      copyTree(source, target)
    }
    // runtime 故意不换：更新脚本本身就是用 runtime\node.exe 跑的，
    // 正在运行的可执行文件删不掉（Windows 会锁住）。要换运行时请用开发机重新打包。
    // 根目录只覆盖白名单里的固定文件。
    // 不动「更新配置.json」：那是本机用户的设置，不能被远程仓库改掉；
    // 仓库里的开发文件（打包脚本、测试脚本、源码目录）也不该被搬进产品。
    for (const entry of PROGRAM_ROOT_FILES) {
      const source = path.join(cloneDir, entry)
      if (!fs.existsSync(source)) continue
      fs.copyFileSync(source, path.join(programRoot, entry))
    }
    if (!fs.existsSync(path.join(programRoot, 'server', 'server.mjs'))) {
      throw new Error('替换之后服务端文件不完整')
    }
    removeTree(cloneDir)
    removeTree(snapshot)
    // 回滚点用完了，连空目录一起收掉，程序目录保持干净
    try {
      fs.rmdirSync(rollbackRoot)
    } catch {
      // 里面还有别的东西就算了，不影响使用
    }
    say('[更新] 更新完成。重启本应用即可使用新版本。')
  } catch (error) {
    say(`[更新] 更新失败：${error && error.message ? error.message : error}`)
    if (snapshot) restoreProgram(snapshot)
    removeTree(cloneDir)
    process.exitCode = 1
  }
}

await main()
