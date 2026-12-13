/**
 * 新手引导实测：首次使用引导、空状态提示、关闭后不再打扰、资料库缺失时不出也不写。
 *
 * 用法：
 *   set NODE_PATH=%LOCALAPPDATA%\Temp\opencard-web-test\node_modules
 *   node 新手引导实测.mjs [baseUrl] [packageRoot] [--missing]
 *
 * 两种模式：
 *   默认        —— 全新资料库首次打开的引导流程、关闭后不再打扰；
 *   --missing   —— 资料库已经被移走的情况：不出引导、不写任何东西、不重建资料库。
 *
 * 前提：包是测试副本（用户自己的成品不动），服务正在跑。
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createRequire } from 'node:module'
import { fileURLToPath, pathToFileURL } from 'node:url'

// 删除文件用手写实现：Node 24 在 Windows 上对含中文路径的 fs.rmSync 会直接崩进程（0xC0000409）。
const { removeTree } = await import(pathToFileURL(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'scripts', 'fs-util.mjs')).href)

const require = createRequire(import.meta.url)
const { chromium } = require(process.env.OPENCARD_TEST_MODULE || 'playwright-core')

const baseUrl = process.argv[2] || 'http://127.0.0.1:1431'
const packageRoot = process.argv[3];
const missingMode = process.argv.includes('--missing');
const programRoot = path.join(packageRoot, '程序');
const libraryRoot = path.join(packageRoot, '资料库');
const guideFile = path.join(libraryRoot, '.opencard', 'portable-guide.json');
const shotDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '截图');

const results = [];
function ok(name, detail) { results.push({ name, pass: true }); console.log('[新手引导] ✔ ' + name + (detail ? ' :: ' + detail : '')) }
function bad(name, detail) { results.push({ name, pass: false }); console.log('[新手引导] ✘ ' + name + ' :: ' + detail) }

function snapshotDirectory(root) {
  const map = new Map();
  const walk = current => {
    if (!fs.existsSync(current)) return;
    for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
      const full = path.join(current, entry.name);
      if (entry.isDirectory()) walk(full);
      else {
        const stat = fs.statSync(full);
        map.set(path.relative(root, full), stat.size + ':' + stat.mtimeMs);
      }
    }
  };
  walk(root);
  return map;
}

function diffMaps(before, after) {
  const changes = [];
  for (const [key, value] of after) {
    if (!before.has(key)) changes.push('新增 ' + key);
    else if (before.get(key) !== value) changes.push('修改 ' + key);
  }
  for (const key of before.keys()) if (!after.has(key)) changes.push('删除 ' + key);
  return changes;
}

const programBefore = snapshotDirectory(programRoot);
const outsideTargets = [
  path.join(os.homedir(), '.opencard'),
  path.join(process.env.LOCALAPPDATA || os.tmpdir(), 'Temp', 'opencard-web-snapshots'),
];
const outsideBefore = new Map(outsideTargets.map(target => [target, snapshotDirectory(target)]));

// 全新资料库：把上一次的引导状态清掉（只清这个状态文件，不动其它）
if (fs.existsSync(guideFile)) removeTree(guideFile);

const browser = await chromium.launch({ channel: 'chrome', headless: true });
const context = await browser.newContext({ viewport: { width: 1600, height: 950 }, locale: 'zh-CN' });
const page = await context.newPage();
const consoleErrors = [];
const pageErrors = [];
const external = [];
page.on('console', message => { if (message.type() === 'error') consoleErrors.push(message.text()) });
page.on('pageerror', error => pageErrors.push(String(error)));
const failedResponses = [];
page.on('response', async response => {
  if (response.status() >= 400) {
    let body = '';
    try { body = (await response.text()).slice(0, 200) } catch {}
    failedResponses.push(response.status() + ' ' + response.request().method() + ' ' + response.url() + ' :: ' + body);
  }
});
page.on('request', request => {
  const url = request.url();
  if (!url.startsWith('http://127.0.0.1') && !url.startsWith('data:') && !url.startsWith('blob:')) external.push(url);
});

await page.goto(baseUrl + '/', { waitUntil: 'domcontentloaded', timeout: 60000 });
await page.waitForTimeout(6000);

// 关掉上游自带的教程弹窗（只在应用区里找，别把引导卡片的「知道了」点掉）
for (const name of ['暂时跳过', '结束引导', '知道了']) {
  const button = page.locator('#app').getByRole('button', { name }).first();
  if (await button.count()) { await button.click().catch(() => {}); await page.waitForTimeout(400); }
}

const card = page.locator('[data-oc-guide="card"]');
const fab = page.locator('[data-oc-guide="fab"]');

if (missingMode) {
  const cardCount = await card.count();
  const fabCount = await fab.count();
  if (!cardCount && !fabCount) ok('资料库缺失时不出现引导', '没有卡片也没有小圆钮');
  else bad('资料库缺失时不出现引导', '卡片=' + cardCount + ' 小圆钮=' + fabCount);
  if (!fs.existsSync(libraryRoot)) ok('资料库缺失时没有被重建', '资料库目录仍然不存在');
  else bad('资料库缺失时没有被重建', '资料库被重新创建了');
  await page.screenshot({ path: path.join(shotDir, '62-portable-guide-library-missing.png') });
} else {
  if (await card.count()) {
    // 引导会等上游的教程弹窗让开屏幕才展开，这里等它（最多 30 秒）。
    for (let attempt = 0; attempt < 60; attempt += 1) {
      const opened = await card.evaluate(node => node.classList.contains('is-open')).catch(() => false);
      if (opened) break;
      await page.waitForTimeout(500);
    }
    const open = await card.evaluate(node => node.classList.contains('is-open'));
    if (open) ok('全新资料库首次打开出现上手引导', '卡片自动展开');
    else bad('全新资料库首次打开出现上手引导', '卡片没有自动展开');
  } else {
    bad('全新资料库首次打开出现上手引导', '页面上没有引导卡片');
  }
  const emptyVisible = await page.locator('[data-oc-guide="empty"]').evaluate(node => node.classList.contains('is-visible')).catch(() => false);
  if (emptyVisible) ok('空状态下给出起步提示', '欢迎页时提示语可见');
  else bad('空状态下给出起步提示', '空状态提示没有出现');
  await page.screenshot({ path: path.join(shotDir, '60-portable-first-run-guide.png') });

  const know = page.locator('[data-oc-guide="know"]');
  if (await know.count()) {
    await know.click().catch(() => {});
    await page.waitForTimeout(1200);
    const stillOpen = await card.evaluate(node => node.classList.contains('is-open')).catch(() => false);
    if (!stillOpen) ok('「知道了」可以关闭引导', '卡片收起');
    else bad('「知道了」可以关闭引导', '卡片仍然展开');
  } else {
    bad('「知道了」可以关闭引导', '找不到按钮');
  }

  if (fs.existsSync(guideFile)) {
    const state = JSON.parse(fs.readFileSync(guideFile, 'utf8'));
    if (state.seen) ok('引导状态落在资料库里', '资料库/.opencard/portable-guide.json · seen=' + state.seen);
    else bad('引导状态落在资料库里', '状态内容不对：' + JSON.stringify(state));
  } else {
    bad('引导状态落在资料库里', '没有生成 portable-guide.json');
  }

  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(6000);
  const openAgain = await card.evaluate(node => node.classList.contains('is-open')).catch(() => false);
  if (!openAgain) ok('关闭后再次启动不再打扰', '卡片保持收起，只留右下角小圆钮');
  else bad('关闭后再次启动不再打扰', '卡片又自动展开了');
  const fabVisible = await fab.isVisible().catch(() => false);
  if (fabVisible) ok('小圆钮可以再翻出指引', '右下角按钮可见');
  else bad('小圆钮可以再翻出指引', '小圆钮不可见');
  if (await fab.count()) {
    await fab.click().catch(() => {});
    await page.waitForTimeout(600);
    const reopened = await card.evaluate(node => node.classList.contains('is-open')).catch(() => false);
    if (reopened) ok('小圆钮能重新打开指引', '卡片再次展开');
    else bad('小圆钮能重新打开指引', '卡片没有展开');
    await page.screenshot({ path: path.join(shotDir, '61-portable-guide-reopen.png') });
  }
}

// 包外零写入
const programAfter = snapshotDirectory(programRoot);
const programChanges = diffMaps(programBefore, programAfter);
if (programChanges.length === 0) ok('程序目录零改动', '运行前后文件与时间戳完全一致');
else bad('程序目录零改动', programChanges.slice(0, 5).join(' | '));
let outsideBad = false;
for (const target of outsideTargets) {
  const changes = diffMaps(outsideBefore.get(target), snapshotDirectory(target));
  if (changes.length) { outsideBad = true; bad('包外没有写入', target + '：' + changes.slice(0, 5).join(' | ')); }
}
if (!outsideBad) ok('包外没有写入', '用户目录与 %TEMP% 相关目录都没有变化');

if (consoleErrors.length) bad('控制台错误', consoleErrors.slice(0, 3).join(' | ') + (failedResponses.length ? ' || 失败请求：' + failedResponses.slice(0, 3).join(' | ') : ''));
else ok('控制台错误', '0 条');
if (pageErrors.length) bad('页面错误', pageErrors.slice(0, 3).join(' | '));
else ok('页面错误', '0 条');
if (external.length) bad('外部请求', external.slice(0, 3).join(' | '));
else ok('外部请求', '0 条（全部指向 127.0.0.1）');

await browser.close();

const failed = results.filter(item => !item.pass);
console.log('合计 ' + results.length + ' 项，通过 ' + (results.length - failed.length) + ' 项，失败 ' + failed.length + ' 项');
if (failed.length) process.exit(1);
