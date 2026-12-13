/**
 * 生成本地「远程仓库」夹具，用来验证更新脚本：**完全不联网**。
 *
 * 夹具的形状 = 公开仓库的形状（更新脚本从仓库根取 app/dist、server、docs、scripts 与根目录固定文件），
 * 但不带 runtime（85 MB 的 Node 运行时跟更新无关），并在 app/dist 里放一个标记文件用来验证「真的换了版本」。
 *
 * 用法：node 生成更新夹具.mjs [成品目录]
 */
import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { fileURLToPath, pathToFileURL } from 'node:url'

const scriptDir = path.dirname(fileURLToPath(import.meta.url))
const { copyTree } = await import(pathToFileURL(path.join(scriptDir, '..', 'scripts', 'fs-util.mjs')).href)

const productRoot = process.argv[2] || path.resolve(scriptDir, '..', '..', 'OpenCard-便携版')
const programRoot = path.join(productRoot, '程序')
const fixture = path.join(process.env.LOCALAPPDATA || process.env.TEMP, 'Temp', 'opencard-update-fixture')

fs.rmSync(fixture, { recursive: true, force: true })
fs.mkdirSync(fixture, { recursive: true })
for (const entry of ['app', 'server', 'scripts', 'docs']) {
  const source = path.join(programRoot, entry)
  if (!fs.existsSync(source)) continue
  copyTree(source, path.join(fixture, entry))
}
for (const entry of ['启动.cmd', '更新.cmd', '导入旧数据.cmd', 'README.md', 'LICENSE', 'NOTICE.md']) {
  const source = path.join(programRoot, entry)
  if (!fs.existsSync(source)) continue
  fs.copyFileSync(source, path.join(fixture, entry))
}
fs.writeFileSync(path.join(fixture, 'app', 'dist', '更新标记.txt'), '这是远程仓库里的新版本标记\n', 'utf8')

const git = (args, cwd) => execFileSync('git', args, { cwd, encoding: 'utf8', windowsHide: true })
git(['init', '-b', 'main'], fixture)
git(['config', 'user.email', 'fixture@example.invalid'], fixture)
git(['config', 'user.name', 'Fixture'], fixture)
git(['add', '-A'], fixture)
git(['commit', '-m', 'fixture: 便携版程序产物'], fixture)
console.log('fixture repo =', fixture)
console.log('head =', git(['rev-parse', '--short', 'HEAD'], fixture).trim())
