/**
 * 导出「公开仓库」目录：把要发布到 GitHub 的内容整理成一个干净的目录。
 *
 * 仓库根目录的形状 = 便携版「程序」目录的形状，这样 U 盘上的 更新.cmd 直接 clone 就能用：
 *   app/dist  前端构建产物（提交进仓库，更新时直接取）
 *   server    本地服务端
 *   scripts   运行时脚本（更新、文件工具、旧数据导入）
 *   docs      文档
 *   根目录    启动.cmd / 更新.cmd / 导入旧数据.cmd / 更新配置.json / README / LICENSE
 *
 * 同时带上开发源码与脚本，方便别人继续改：app/src、server 源码、测试脚本、打包脚本。
 *
 * 明确不导出：资料库、成品包 OpenCard-便携版、runtime（Node 运行时）、node_modules、实测截图。
 *
 * 用法：node 导出公开仓库.mjs [导出目录]
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const scriptDir = path.dirname(fileURLToPath(import.meta.url))
const { copyTree, emptyDirectory, removeTree } = await import(pathToFileURL(path.join(scriptDir, 'scripts', 'fs-util.mjs')).href)

const webRoot = scriptDir
const workbenchRoot = path.resolve(webRoot, '..')
const exportRoot = process.argv[2] || path.join(workbenchRoot, '发布仓库', 'opencard-portable')

/** 绝不进入仓库的东西。 */
const FORBIDDEN = ['node_modules', 'runtime', '资料库', 'OpenCard-便携版', '.opencard', '截图']

function skip(names) {
  return source => !names.some(name => path.basename(source) === name)
}

function copyInto(relativeSource, relativeTarget, options = {}) {
  const source = path.join(webRoot, relativeSource)
  if (!fs.existsSync(source)) return
  copyTree(source, path.join(exportRoot, relativeTarget), { filter: options.filter })
}

function copyFileInto(relativeSource, relativeTarget) {
  const source = path.join(webRoot, relativeSource)
  if (!fs.existsSync(source)) return
  fs.mkdirSync(path.dirname(path.join(exportRoot, relativeTarget)), { recursive: true })
  fs.copyFileSync(source, path.join(exportRoot, relativeTarget))
}

// 清空导出目录，但保留已有的 .git（导出目录往往就是仓库本身，别把 git 历史连根拔掉）
fs.mkdirSync(exportRoot, { recursive: true })
for (const entry of fs.readdirSync(exportRoot)) {
  if (entry === '.git') continue
  removeTree(path.join(exportRoot, entry))
}
fs.mkdirSync(exportRoot, { recursive: true })

// 程序部分：更新脚本从仓库根取的就是这些
copyInto('app', 'app', { filter: skip(['node_modules', '.vite']) })
copyInto('server', 'server')
copyInto('scripts', 'scripts')
copyInto('docs', 'docs')

copyInto('便携版模板', '便携版模板')
copyInto('.github', '.github')
// 产品根目录的固定文件
for (const name of ['启动.cmd', '更新.cmd', '导入旧数据.cmd', '更新配置.json', 'run.sh', 'run.cmd']) {
  copyFileInto(path.join('便携版模板', name), name)
}

// 开发源码与脚本
copyInto('测试', '测试', { filter: skip(['截图']) })
for (const name of ['打包便携版.mjs', '跨平台打包.mjs', '.gitattributes', 'build.ps1', '导出公开仓库.mjs', 'LICENSE', 'NOTICE.md', 'README.md']) {
  copyFileInto(name, name)
}

// 仓库自己的 .gitignore
const gitignore = [
  'node_modules/',
  '*.log',
  '.DS_Store',
  'Thumbs.db',
  '',
  '# 打包产物与个人数据：都不进仓库',
  'OpenCard-便携版/',
  '发布仓库/',
  '资料库/',
  '**/资料库/',
  '**/备份/',
  '',
  '# 实测截图（体积大，报告里只引用文件名）',
  '测试/截图/',
  '',
  '# 前端构建缓存',
  'app/dist/.vite/',
  '',
].join('\n')
fs.writeFileSync(path.join(exportRoot, '.gitignore'), gitignore, 'utf8')

// 自检：导出目录里不许出现禁止项
const offenders = []
const walk = current => {
  for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
    const full = path.join(current, entry.name)
    if (FORBIDDEN.includes(entry.name)) offenders.push(path.relative(exportRoot, full))
    if (entry.isDirectory()) walk(full)
  }
}
walk(exportRoot)
if (offenders.length) throw new Error('导出目录里出现了不该有的东西：' + offenders.join('、'))

let files = 0
let bytes = 0
const count = current => {
  for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
    const full = path.join(current, entry.name)
    if (entry.isDirectory()) count(full)
    else { files += 1; bytes += fs.statSync(full).size }
  }
}
count(exportRoot)
console.log('导出目录：' + exportRoot)
console.log('文件数：' + files + '，体积：' + (bytes / 1048576).toFixed(2) + ' MB')
