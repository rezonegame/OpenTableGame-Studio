/**
 * 多分辨率 / 多缩放实测：逐页检查有没有溢出、重叠、文字被裁、点不准。
 *
 * 用法：
 *   set NODE_PATH=%LOCALAPPDATA%\Temp\opencard-web-test\node_modules
 *   node 多分辨率实测.mjs [baseUrl] [packageRoot]
 *
 * 覆盖：
 *   1366×768 / 1920×1080 / 2560×1440，各带 deviceScaleFactor 1、1.25、1.5；
 *   再加两个「系统缩放后的等效 CSS 视口」（1280×720@1.5 = 1920 物理像素 150%，
 *   1707×960@1.25 = 2134 物理像素 125%）。
 *
 * 每页留一张截图，检查项：控制台错误、页面错误、外部请求、横向溢出、
 * 面板重叠、文字被裁、点击目标过小。
 */
import fs from 'node:fs/promises'
import path from 'node:path'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'

const require = createRequire(import.meta.url)
const { chromium } = require(process.env.OPENCARD_TEST_MODULE || 'playwright-core')

const baseUrl = process.argv[2] || 'http://127.0.0.1:1430'
const packageRoot = process.argv[3]
const demoProject = path.join(packageRoot, '资料库', '我的项目', 'DemoCards')
const shotDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '截图', '多分辨率')

const MATRIX = [
  { name: '1366x768@1', width: 1366, height: 768, dpr: 1 },
  { name: '1920x1080@1', width: 1920, height: 1080, dpr: 1 },
  { name: '2560x1440@1', width: 2560, height: 1440, dpr: 1 },
  { name: '1366x768@1.25', width: 1366, height: 768, dpr: 1.25 },
  { name: '1920x1080@1.25', width: 1920, height: 1080, dpr: 1.25 },
  { name: '2560x1440@1.25', width: 2560, height: 1440, dpr: 1.25 },
  { name: '1366x768@1.5', width: 1366, height: 768, dpr: 1.5 },
  { name: '1920x1080@1.5', width: 1920, height: 1080, dpr: 1.5 },
  { name: '2560x1440@1.5', width: 2560, height: 1440, dpr: 1.5 },
  { name: '1280x720@1.5(1920物理@150%)', width: 1280, height: 720, dpr: 1.5 },
  { name: '1707x960@1.25(2134物理@125%)', width: 1707, height: 960, dpr: 1.25 },
];

const PAGES = [
  { key: 'welcome', label: '欢迎页' },
  { key: 'create-project', label: '新建项目' },
  { key: 'open-folder', label: '打开项目文件夹对话框' },
  { key: 'workbench', label: '工作台' },
  { key: 'designer', label: '卡牌设计器' },
  { key: 'export', label: '导出' },
  { key: 'collaboration', label: '协作' },
  { key: 'testing', label: '测试' },
  { key: 'market', label: '集市' },
  { key: 'settings', label: '设置' },
];

await fs.mkdir(shotDir, { recursive: true });

async function shot(page, name) {
  // 单张截图失败不该让整轮矩阵停掉：记一条、继续往下走。
  try {
    await page.screenshot({ path: path.join(shotDir, name), timeout: 90000, animations: 'disabled' });
  } catch (error) {
    console.log('  截图失败（不影响其它检查）：' + name + ' :: ' + String(error).slice(0, 90));
  }
}

const problems = [];
const summary = [];

function fail(where, detail) {
  problems.push(where + ' :: ' + detail);
}

/** 页面体检：溢出、重叠、裁切、点不准。 */
async function inspect(page) {
  return await page.evaluate(() => {
    const viewportWidth = window.innerWidth;
    const viewportHeight = window.innerHeight;
    const overflow = document.documentElement.scrollWidth > viewportWidth + 1;
    const visible = element => {
      const style = getComputedStyle(element);
      if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) === 0) return false;
      const rect = element.getBoundingClientRect();
      return rect.width > 0 && rect.height > 0;
    };
    // 被祖先裁掉的东西不算「跑出视口」：
    // 欢迎页的视差封面墙靠 .page-empty-state__background 的 overflow 裁住，
    // 对话框背板同理——它们天生就比视口宽，只是不该被当成溢出。
    const clippedByAncestor = (element, rect) => {
      let node = element.parentElement;
      while (node && node !== document.documentElement) {
        const style = getComputedStyle(node);
        const clips = style.overflow === 'hidden' || style.overflow === 'clip'
          || style.overflowX === 'hidden' || style.overflowY === 'hidden';
        if (clips) {
          const box = node.getBoundingClientRect();
          if (rect.right > box.right + 1 || rect.left < box.left - 1
            || rect.bottom > box.bottom + 1 || rect.top < box.top - 1) return true;
        }
        node = node.parentElement;
      }
      return false;
    };
    const outside = [];
    const clipped = [];
    const tiny = [];
    const all = Array.from(document.querySelectorAll('body *'));
    for (const element of all) {
      const style = getComputedStyle(element);
      if (style.position === 'fixed' && style.visibility === 'hidden') continue;
      const rect = element.getBoundingClientRect();
      if (!visible(element)) continue;
      if ((rect.right > viewportWidth + 2 || rect.left < -2) && !clippedByAncestor(element, rect)) {
        const tag = element.tagName.toLowerCase() + (element.className && typeof element.className === 'string' ? '.' + element.className.split(' ').filter(Boolean).slice(0, 2).join('.') : '');
        if (outside.length < 8) outside.push(tag + ' right=' + Math.round(rect.right) + ' left=' + Math.round(rect.left));
      }
      const text = (element.textContent || '').trim();
      if (text && element.children.length === 0 && element.scrollWidth > element.clientWidth + 2 && style.overflowX === 'hidden' && style.textOverflow !== 'ellipsis') {
        if (clipped.length < 8) clipped.push(text.slice(0, 30));
      }
      const tag = element.tagName.toLowerCase();
      if ((tag === 'button' || tag === 'a' || element.getAttribute('role') === 'button') && !element.hasAttribute('disabled')) {
        if (rect.width < 22 || rect.height < 22) {
          if (tiny.length < 8) tiny.push(tag + '.' + (typeof element.className === 'string' ? element.className.split(' ')[0] : '') + ' ' + Math.round(rect.width) + 'x' + Math.round(rect.height));
        }
      }
    }
    const panels = ['.shell-space-rail', '.shell-sidebar', '.shell-page-frame', '.shell-content', '.shell-main'];
    const rects = [];
    for (const selector of panels) {
      const element = document.querySelector(selector);
      if (!element || !visible(element)) continue;
      const rect = element.getBoundingClientRect();
      if (rect.width < 2 || rect.height < 2) continue;
      rects.push({ selector, element, left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom });
    }
    const overlaps = [];
    for (let i = 0; i < rects.length; i += 1) {
      for (let j = i + 1; j < rects.length; j += 1) {
        const a = rects[i];
        const b = rects[j];
        // 容器与它的子元素本来就套在一起，不算重叠（.shell-main 就是三栏栅格本身）
        if (a.element.contains(b.element) || b.element.contains(a.element)) continue;
        const overlapX = Math.min(a.right, b.right) - Math.max(a.left, b.left);
        const overlapY = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
        if (overlapX > 2 && overlapY > 2) overlaps.push(a.selector + ' × ' + b.selector);
      }
    }
    return {
      overflow,
      scrollWidth: document.documentElement.scrollWidth,
      viewportWidth,
      viewportHeight,
      outside,
      clipped,
      tiny,
      overlaps,
    };
  });
}
async function dismissOverlays(page) {
  // 上游的「更新说明 / 教程」弹窗会给 #app 加 inert，导致 #app 内的按钮点不动
  // （playwright 直接报 element is inert）。ESC 能让这类弹窗退场，是最稳的退场方式。
  // 注意：只处理 #app 内的东西；我们自己那层上手引导挂在 #app 之外，不受影响。
  for (let round = 0; round < 8; round += 1) {
    const blocked = await page.evaluate(() => !!document.querySelector('#app[inert], .oc-dialog-layout, .oc-tutorial, [role="dialog"][aria-modal="true"]'));
    if (!blocked) return;
    await page.keyboard.press('Escape').catch(() => {});
    await page.waitForTimeout(700);
    let acted = false;
    for (const label of ['暂时跳过', '结束引导', '完成', '知道了', '关闭', '跳过']) {
      const button = page.locator('#app').getByRole('button', { name: label }).first();
      if (await button.count() > 0 && await button.isVisible().catch(() => false)) {
        await button.click({ timeout: 4000 }).catch(() => {});
        await page.waitForTimeout(400);
        acted = true;
      }
    }
    if (!acted) await page.waitForTimeout(500);
  }
}
async function clickRail(page, label) {
  const item = page.locator(`.shell-space-rail__item[aria-label="${label}"]`).first();
  if (await item.count()) {
    await item.click().catch(() => {});
    await page.waitForTimeout(1800);
  }
}

async function openProject(page) {
  try {
    const trigger = page.getByRole('button', { name: '打开项目文件夹' }).first();
    if (!(await trigger.count())) return false;
    await trigger.click().catch(() => {});
    const dialog = page.locator('.oc-web-dialog');
    const opened = await dialog.waitFor({ state: 'visible', timeout: 15000 }).then(() => true).catch(() => false);
    if (!opened) return false;
    const pathInput = dialog.locator('header input');
    if (!(await pathInput.count())) return false;
    for (let index = 0; index < 40; index += 1) {
      const value = await pathInput.inputValue().catch(() => '');
      if (value) break;
      await page.waitForTimeout(200);
    }
    await pathInput.fill(demoProject).catch(() => {});
    await pathInput.press('Enter').catch(() => {});
    for (let index = 0; index < 40; index += 1) {
      const value = await pathInput.inputValue().catch(() => '');
      if (value === demoProject) break;
      await page.waitForTimeout(200);
    }
    await page.waitForTimeout(800);
    await dialog.getByRole('button', { name: '选择' }).click().catch(() => {});
    await page.waitForTimeout(6000);
    await dismissOverlays(page);
    return true;
  } catch (error) {
    console.log('  打开项目失败（不中断矩阵）：' + String(error).slice(0, 120));
    return false;
  }
}

const browser = await chromium.launch({ channel: 'chrome', headless: true });

for (const combo of MATRIX) {
  const context = await browser.newContext({ viewport: { width: combo.width, height: combo.height }, deviceScaleFactor: combo.dpr, locale: 'zh-CN' });
  const page = await context.newPage();
  const consoleErrors = [];
  const pageErrors = [];
  const external = [];
  page.on('console', message => { if (message.type() === 'error') consoleErrors.push(message.text()) });
  page.on('pageerror', error => pageErrors.push(String(error)));
  page.on('request', request => {
    const url = request.url();
    if (!url.startsWith('http://127.0.0.1') && !url.startsWith('data:') && !url.startsWith('blob:')) external.push(url);
  });

  await page.goto(baseUrl + '/', { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForTimeout(4500);
  await dismissOverlays(page);

  // 欢迎页（打开项目之前）
  await shot(page, `${combo.name}--欢迎页.png`);
  const welcomeCheck = await inspect(page);
  if (welcomeCheck.overflow) fail(`${combo.name}/欢迎页`, `横向溢出 scrollWidth=${welcomeCheck.scrollWidth} > ${welcomeCheck.viewportWidth}`);
  if (welcomeCheck.outside.length) fail(`${combo.name}/欢迎页`, '元素超出视口: ' + welcomeCheck.outside.join(' | '));
  if (welcomeCheck.clipped.length) fail(`${combo.name}/欢迎页`, '文字被裁: ' + welcomeCheck.clipped.join(' | '));
  if (welcomeCheck.tiny.length) fail(`${combo.name}/欢迎页`, '点击目标过小: ' + welcomeCheck.tiny.join(' | '));

  // 打开项目文件夹对话框（截图后关掉）
  await page.getByRole('button', { name: '打开项目文件夹' }).first().click().catch(() => {});
  const dialog = page.locator('.oc-web-dialog');
  await dialog.waitFor({ state: 'visible', timeout: 12000 }).catch(() => {});
  await page.waitForTimeout(600);
  await shot(page, `${combo.name}--打开项目文件夹对话框.png`);
  const dialogCheck = await inspect(page);
  if (dialogCheck.overflow) fail(`${combo.name}/打开项目文件夹对话框`, `横向溢出 scrollWidth=${dialogCheck.scrollWidth} > ${dialogCheck.viewportWidth}`);
  if (dialogCheck.outside.length) fail(`${combo.name}/打开项目文件夹对话框`, '元素超出视口: ' + dialogCheck.outside.join(' | '));
  if (dialogCheck.tiny.length) fail(`${combo.name}/打开项目文件夹对话框`, '点击目标过小: ' + dialogCheck.tiny.join(' | '));
  await page.keyboard.press('Escape').catch(() => {});
  await page.waitForTimeout(600);

  // 新建项目页
  await page.getByRole('button', { name: '新建项目' }).first().click().catch(() => {});
  await page.waitForTimeout(2200);
  await shot(page, `${combo.name}--新建项目.png`);
  const createCheck = await inspect(page);
  if (createCheck.overflow) fail(`${combo.name}/新建项目`, `横向溢出 scrollWidth=${createCheck.scrollWidth} > ${createCheck.viewportWidth}`);
  if (createCheck.outside.length) fail(`${combo.name}/新建项目`, '元素超出视口: ' + createCheck.outside.join(' | '));
  if (createCheck.clipped.length) fail(`${combo.name}/新建项目`, '文字被裁: ' + createCheck.clipped.join(' | '));
  if (createCheck.tiny.length) fail(`${combo.name}/新建项目`, '点击目标过小: ' + createCheck.tiny.join(' | '));

  // 回欢迎页并打开项目（新建项目页会拉起上游的教程，先让它退场）
  await dismissOverlays(page);
  await clickRail(page, '首页');
  await dismissOverlays(page);
  const opened = await openProject(page);
  await shot(page, `${combo.name}--已打开项目.png`);

  // 工作台
  await clickRail(page, '工作台');
  await shot(page, `${combo.name}--工作台.png`);
  const workbenchCheck = await inspect(page);
  if (workbenchCheck.overflow) fail(`${combo.name}/工作台`, `横向溢出 scrollWidth=${workbenchCheck.scrollWidth} > ${workbenchCheck.viewportWidth}`);
  if (workbenchCheck.overlaps.length) fail(`${combo.name}/工作台`, '面板重叠: ' + workbenchCheck.overlaps.join(' | '));
  if (workbenchCheck.clipped.length) fail(`${combo.name}/工作台`, '文字被裁: ' + workbenchCheck.clipped.join(' | '));

  // 卡牌设计器：文件树里双击第一张卡
  const card = page.getByText('Card 1', { exact: false }).first();
  if (await card.count()) {
    await card.dblclick().catch(() => card.click());
    await page.waitForTimeout(4500);
  }
  await shot(page, `${combo.name}--卡牌设计器.png`);
  const designerCheck = await inspect(page);
  if (designerCheck.overflow) fail(`${combo.name}/卡牌设计器`, `横向溢出 scrollWidth=${designerCheck.scrollWidth} > ${designerCheck.viewportWidth}`);
  if (designerCheck.overlaps.length) fail(`${combo.name}/卡牌设计器`, '面板重叠: ' + designerCheck.overlaps.join(' | '));
  if (designerCheck.clipped.length) fail(`${combo.name}/卡牌设计器`, '文字被裁: ' + designerCheck.clipped.join(' | '));

  // 其它页
  for (const rail of ['导出', '协作', '测试', '集市', '设置']) {
    await clickRail(page, rail);
    await shot(page, `${combo.name}--${rail}.png`);
    const check = await inspect(page);
    if (check.overflow) fail(`${combo.name}/${rail}`, `横向溢出 scrollWidth=${check.scrollWidth} > ${check.viewportWidth}`);
    if (check.overlaps.length) fail(`${combo.name}/${rail}`, '面板重叠: ' + check.overlaps.join(' | '));
    if (check.clipped.length) fail(`${combo.name}/${rail}`, '文字被裁: ' + check.clipped.join(' | '));
    if (check.tiny.length) fail(`${combo.name}/${rail}`, '点击目标过小: ' + check.tiny.join(' | '));
  }

  if (consoleErrors.length) fail(`${combo.name}`, '控制台错误: ' + consoleErrors.slice(0, 3).join(' | '));
  if (pageErrors.length) fail(`${combo.name}`, '页面错误: ' + pageErrors.slice(0, 3).join(' | '));
  if (external.length) fail(`${combo.name}`, '外部请求: ' + external.slice(0, 3).join(' | '));

  summary.push({ combo: combo.name, consoleErrors: consoleErrors.length, pageErrors: pageErrors.length, external: external.length });
  console.log(`[多分辨率] ${combo.name} 完成：控制台错误 ${consoleErrors.length}、页面错误 ${pageErrors.length}、外部请求 ${external.length}`);
  await context.close();
}

await browser.close();

console.log('\n=== 多分辨率实测汇总 ===');
for (const item of summary) console.log(`${item.combo}: 控制台错误 ${item.consoleErrors}、页面错误 ${item.pageErrors}、外部请求 ${item.external}`);
console.log(`截图目录：${shotDir}`);
if (problems.length) {
  console.log(`\n发现 ${problems.length} 个问题：`);
  for (const item of problems.slice(0, 60)) console.log(' - ' + item);
  process.exitCode = 1;
} else {
  console.log('\n所有分辨率/缩放下：零溢出、零重叠、零裁切、零外部请求、控制台与页面错误为 0。');
}
