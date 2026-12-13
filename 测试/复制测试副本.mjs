/**
 * 复制一份成品当测试副本（真实浏览器实测用），不碰用户自己的成品包。
 *
 * 用法：node 复制测试副本.mjs [成品目录] [副本目录] [选项]
 *
 * 选项：
 *   --clean-library   把资料库清成空骨架（只留说明文件与空目录），当作「全新资料库」
 *   --no-demo         不放示例项目（默认会放 DemoCards）
 *   --remove-library  整个资料库目录都不留（测「资料库缺失」的情况）
 *
 * 示例项目来自本机临时目录 %LOCALAPPDATA%\Temp\opencard-web-demo\DemoCards；没有就不放。
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const scriptDir = path.dirname(fileURLToPath(import.meta.url))
const { copyTree, removeTree } = await import(pathToFileURL(path.join(scriptDir, '..', 'scripts', 'fs-util.mjs')).href)

const productRoot = process.argv[2] || path.resolve(scriptDir, '..', '..', 'OpenCard-便携版')
const target = process.argv[3] || path.join(process.env.LOCALAPPDATA || os.tmpdir(), 'Temp', 'U盘模拟', 'OpenCard-便携版')
const cleanLibrary = process.argv.includes('--clean-library');
const noDemo = process.argv.includes('--no-demo');
const removeLibrary = process.argv.includes('--remove-library');
const demo = path.join(process.env.LOCALAPPDATA || os.tmpdir(), 'Temp', 'opencard-web-demo', 'DemoCards')

if (fs.existsSync(target)) removeTree(target);
copyTree(productRoot, target);

const library = path.join(target, '资料库');
if (cleanLibrary || removeLibrary) {
  // 清成空骨架：只留说明文件与空的 .opencard 子目录
  const data = path.join(library, '.opencard');
  if (fs.existsSync(data)) removeTree(data);
  for (const name of ['备份', '我的项目']) {
    const item = path.join(library, name);
    if (fs.existsSync(item)) removeTree(item);
  }
  fs.mkdirSync(data, { recursive: true });
  for (const sub of ['cache/network', 'cache/snapshots', 'cache/staged', 'locales', 'packages', 'templates']) {
    fs.mkdirSync(path.join(data, sub), { recursive: true });
  }
}
if (!noDemo && !removeLibrary && fs.existsSync(demo)) {
  const projectRoot = path.join(library, '我的项目');
  fs.mkdirSync(projectRoot, { recursive: true });
  copyTree(demo, path.join(projectRoot, 'DemoCards'));
}
if (removeLibrary) {
  if (fs.existsSync(library)) removeTree(library);
}

console.log('副本：' + target);
console.log('资料库：' + (fs.existsSync(library) ? '存在' : '不存在（资料库缺失场景）'));
console.log('示例项目卡片：' + fs.existsSync(path.join(library, '我的项目', 'DemoCards', 'cards', 'Card 1.ocdocument')));
