/**
 * 公开仓库更新链路实测：从真实 GitHub 仓库拉取，替换程序里的 app/dist 与 server。
 *
 * 用法：node 公开仓库更新实测.mjs [仓库地址] [成品目录]
 *
 * 关键约束：
 *   - 只在临时目录里做，绝不碰用户的成品包与资料库；
 *   - 更新前先在副本的程序里放一个「假版本」标记，更新后标记必须消失（证明真的换了版本）；
 *   - 资料库里的文件内容与修改时间必须原样不变，并且多出一份自动备份。
 */
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { fileURLToPath, pathToFileURL } from 'node:url'

const scriptDir = path.dirname(fileURLToPath(import.meta.url))
const { copyTree, removeTree } = await import(pathToFileURL(path.join(scriptDir, '..', 'scripts', 'fs-util.mjs')).href)

const repoUrl = process.argv[2] || 'https://github.com/rezonegame/opencard-portable.git'
const productRoot = process.argv[3] || path.resolve(scriptDir, '..', '..', 'OpenCard-便携版')
const base = path.join(process.env.LOCALAPPDATA || os.tmpdir(), 'Temp', 'opencard-update-live')
const results = []

function ok(name, detail) { results.push({ name, pass: true, detail }); console.log('[更新实测] ✔ ' + name + (detail ? ' :: ' + detail : '')) }
function bad(name, detail) { results.push({ name, pass: false, detail }); console.log('[更新实测] ✘ ' + name + ' :: ' + detail) }
function hashOf(file) { return createHash('sha256').update(fs.readFileSync(file)).digest('hex') }

// ---------- 1. 克隆真实仓库 ----------
removeTree(base)
fs.mkdirSync(base, { recursive: true })
const cloneDir = path.join(base, 'repo-clone')
let cloneOutput = ''
try {
  cloneOutput = execFileSync('git', ['clone', '--depth', '1', '--branch', 'main', repoUrl, cloneDir], { encoding: 'utf8', windowsHide: true, timeout: 600000 })
  ok('从公开仓库 clone 成功', repoUrl);
} catch (error) {
  bad('从公开仓库 clone 成功', (error && error.message ? error.message : String(error)).slice(0, 300));
  console.log('合计 ' + results.length + ' 项，通过 ' + results.filter(item => item.pass).length + ' 项');
  process.exit(1);
}
const clonedDist = path.join(cloneDir, 'app', 'dist', 'index.html');
const clonedServer = path.join(cloneDir, 'server', 'server.mjs');
if (fs.existsSync(clonedDist) && fs.existsSync(clonedServer)) ok('仓库里有 app/dist 与 server', '正是更新脚本要取的两样');
else bad('仓库里有 app/dist 与 server', '缺 app/dist/index.html 或 server/server.mjs');

// ---------- 2. 复制一份成品当副本 ----------
const copyRoot = path.join(base, 'product-copy');
copyTree(productRoot, copyRoot);
const programRoot = path.join(copyRoot, '程序');
ok('已复制成品副本', copyRoot);

// ---------- 3. 在副本里埋标记 ----------
const fakeIndex = path.join(programRoot, 'app', 'dist', 'index.html');
const originalIndex = fs.readFileSync(fakeIndex);
fs.writeFileSync(fakeIndex, '<!-- 旧版本标记：更新后应该消失 -->\n' + originalIndex.toString('utf8'), 'utf8');
const fakeHash = hashOf(fakeIndex);
const libraryDir = path.join(copyRoot, '资料库');
fs.mkdirSync(libraryDir, { recursive: true });
const userFile = path.join(libraryDir, '我的项目说明.txt');
fs.writeFileSync(userFile, '更新也不能动我的资料\n', 'utf8');
const fixed = new Date('2026-02-03T04:05:06Z');
fs.utimesSync(userFile, fixed, fixed);
const userHash = hashOf(userFile);
const userMtime = fs.statSync(userFile).mtimeMs;
const configPath = path.join(programRoot, '更新配置.json');
const configBefore = fs.readFileSync(configPath, 'utf8');
ok('副本已埋标记', '程序里的 index.html 被改成旧版本；资料库里的文件固定了时间');

// ---------- 4. 跑更新 ----------
const nodeExe = path.join(programRoot, 'runtime', 'node.exe');
let updateOutput = ''
try {
  updateOutput = execFileSync(nodeExe, [path.join('scripts', 'update.mjs')], { cwd: programRoot, encoding: 'utf8', windowsHide: true, timeout: 600000 });
} catch (error) {
  updateOutput = (error && error.stdout ? error.stdout : '') + (error && error.message ? error.message : String(error));
  bad('更新脚本执行', updateOutput.slice(-400));
}
console.log('---- 更新脚本输出 ----');
console.log(updateOutput.trim());
console.log('----------------------');
if (updateOutput.includes('更新完成')) ok('更新脚本执行', '脚本报告「更新完成」');
else bad('更新脚本执行', '没有看到「更新完成」');

// ---------- 5. 核对结果 ----------
const afterHash = fs.existsSync(fakeIndex) ? hashOf(fakeIndex) : '';
if (afterHash && afterHash !== fakeHash && afterHash === hashOf(clonedDist)) ok('程序里的前端产物被换成了仓库版本', 'index.html 与仓库 clone 出来的一致');
else bad('程序里的前端产物被换成了仓库版本', 'hash=' + afterHash);
const serverCopy = path.join(programRoot, 'server', 'server.mjs');
if (fs.existsSync(serverCopy) && hashOf(serverCopy) === hashOf(clonedServer)) ok('程序里的服务端被换成了仓库版本', 'server/server.mjs 与仓库一致');
else bad('程序里的服务端被换成了仓库版本', 'server.mjs 不一致');
if (!fs.existsSync(path.join(programRoot, 'app', 'src'))) ok('程序里没有被塞进源码', 'app/ 只有 dist');
else bad('程序里没有被塞进源码', '出现了 app/src');

const userExists = fs.existsSync(userFile);
const userSame = userExists && hashOf(userFile) === userHash && fs.statSync(userFile).mtimeMs === userMtime;
if (userSame) ok('资料库文件原样保留', '内容与修改时间都没变');
else bad('资料库文件原样保留', '存在=' + userExists + ' hash一致=' + (userExists && hashOf(userFile) === userHash) + ' mtime一致=' + (userExists && fs.statSync(userFile).mtimeMs === userMtime));

const backupRoot = path.join(libraryDir, '备份');
const backups = fs.existsSync(backupRoot) ? fs.readdirSync(backupRoot) : [];
const backupHit = backups.some(name => fs.existsSync(path.join(backupRoot, name, '我的项目说明.txt')));
if (backupHit) ok('更新前自动备份了资料库', backups.join('、'));
else bad('更新前自动备份了资料库', '备份目录里没有副本：' + backups.join('、'));

const configAfter = fs.readFileSync(configPath, 'utf8');
if (configAfter === configBefore) ok('本机更新配置没被仓库改写', 'remote 保持原样');
else bad('本机更新配置没被仓库改写', configAfter.replace(/\s+/g, ' ').slice(0, 200));

if (!fs.existsSync(path.join(programRoot, '.更新临时'))) ok('临时克隆目录已清理', '程序目录里没有 .更新临时');
else bad('临时克隆目录已清理', '.更新临时 还在');
if (!fs.existsSync(path.join(programRoot, '.更新回滚'))) ok('回滚点已清理', '程序目录里没有 .更新回滚');
else bad('回滚点已清理', '.更新回滚 还在');

const failed = results.filter(item => !item.pass);
console.log('合计 ' + results.length + ' 项，通过 ' + (results.length - failed.length) + ' 项，失败 ' + failed.length + ' 项');
console.log('副本目录：' + copyRoot);
if (failed.length) process.exit(1);
