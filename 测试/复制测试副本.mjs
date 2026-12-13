/**
 * 复制一份成品当测试副本（真实浏览器实测用），不碰用户自己的成品包。
 *
 * 用法：node 复制测试副本.mjs [成品目录] [副本目录]
 *
 * 副本的资料库里会放一份示例项目（DemoCards），方便实测「打开项目 → 打开卡牌」这条链路。
 * 示例项目来自本机临时目录 %LOCALAPPDATA%\Temp\opencard-web-demo\DemoCards；没有就不放。
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const scriptDir = path.dirname(fileURLToPath(import.meta.url))
const { copyTree, removeTree } = await import(pathToFileURL(path.join(scriptDir, '..', 'scripts', 'fs-util.mjs')).href)

const productRoot = process.argv[2] || path.resolve(scriptDir, '..', '..', 'OpenCard-便携版')
const target = process.argv[3] || path.join(process.env.LOCALAPPDATA || os.tmpdir(), 'Temp', 'U盘模拟-更新', 'OpenCard-便携版')
const demo = path.join(process.env.LOCALAPPDATA || os.tmpdir(), 'Temp', 'opencard-web-demo', 'DemoCards')

if (fs.existsSync(target)) removeTree(target)
copyTree(productRoot, target)
if (fs.existsSync(demo)) {
  const projectRoot = path.join(target, '资料库', '我的项目');
  fs.mkdirSync(projectRoot, { recursive: true });
  copyTree(demo, path.join(projectRoot, 'DemoCards'));
}
console.log('副本：' + target);
console.log('示例项目卡片：' + fs.existsSync(path.join(target, '资料库', '我的项目', 'DemoCards', 'cards', 'Card 1.ocdocument')));
