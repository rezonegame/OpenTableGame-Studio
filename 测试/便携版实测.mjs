/**
 * 绿色可移动版实测脚本：用真实 Chrome 验证便携版的关键行为。
 *
 * 用法：
 *   set NODE_PATH=%LOCALAPPDATA%\Temp\opencard-web-test\node_modules
 *   node 便携版实测.mjs [baseUrl] [packageRoot]
 *
 * 检查项：
 *   1. 欢迎页能打开，控制台/页面错误为 0
 *   2. 全程零外部请求（所有请求都指向 127.0.0.1）
 *   3. 能从资料库里打开项目、打开卡牌
 *   4. 没装 git 时，协作（版本控制）空间给出明确提示，其余功能照常
 */
import fs from 'node:fs/promises'
import path from 'node:path'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'

const require = createRequire(import.meta.url)
const { chromium } = require(process.env.OPENCARD_TEST_MODULE || 'playwright-core')

const baseUrl = process.argv[2] || 'http://127.0.0.1:1420'
const packageRoot = process.argv[3]
const demoProject = path.join(packageRoot, '资料库', '我的项目', 'DemoCards')
const shotDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '截图')
const report = { baseUrl, packageRoot, demoProject, startedAt: new Date().toISOString(), steps: [], requests: [], consoleErrors: [], pageErrors: [] }

await fs.mkdir(shotDir, { recursive: true })

function log(step, detail) {
  report.steps.push({ step, detail })
  console.log(`[实测] ${step}${detail ? ' :: ' + detail : ''}`)
}

const browser = await chromium.launch({ channel: 'chrome', headless: true })
const context = await browser.newContext({ viewport: { width: 1600, height: 950 }, locale: 'zh-CN' })
const page = await context.newPage()

page.on('console', message => {
  if (message.type() === 'error') report.consoleErrors.push(message.text())
})
page.on('pageerror', error => report.pageErrors.push(String(error && error.message ? error.message : error)))
page.on('request', request => report.requests.push(request.url()))

const railLabels = () => page.evaluate(() => Array.from(document.querySelectorAll('.shell-space-rail__item')).map(e => e.getAttribute('aria-label')))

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

async function clickRail(label) {
  await dismissOverlays(page)
  const item = page.locator(`.shell-space-rail__item[aria-label="${label}"]`)
  if (await item.count() === 0) return false
  await item.first().click().catch(() => {})
  await page.waitForTimeout(3500)
  return true
}

try {
  await page.goto(baseUrl + '/', { waitUntil: 'domcontentloaded', timeout: 60000 })
  await page.waitForTimeout(6000)
  await dismissOverlays(page)
  const bodyText = await page.evaluate(() => document.body.innerText)
  log('欢迎页', bodyText.includes('欢迎来到') ? '渲染正常' : '异常：' + bodyText.slice(0, 200))
  await page.screenshot({ path: path.join(shotDir, '40-portable-welcome.png') })

  await page.getByRole('button', { name: '打开项目文件夹' }).first().click()
  const dialog = page.locator('.oc-web-dialog')
  await dialog.waitFor({ state: 'visible', timeout: 15000 })
  const pathInput = dialog.locator('header input')
  // 等选择器把初始目录加载完，再输入目标路径
  for (let index = 0; index < 40; index += 1) {
    if (await pathInput.inputValue()) break
    await page.waitForTimeout(200)
  }
  await pathInput.fill(demoProject)
  await pathInput.press('Enter')
  // 等目录列表加载完（路径栏变成目标路径）再点「选择」
  for (let index = 0; index < 40; index += 1) {
    if ((await pathInput.inputValue()) === demoProject) break
    await page.waitForTimeout(200)
  }
  await page.waitForTimeout(1200)
  await dialog.getByRole('button', { name: '选择' }).click()
  await page.waitForTimeout(8000)
  await dismissOverlays(page)
  const afterOpen = await page.evaluate(() => document.body.innerText)
  log('打开资料库里的项目', afterOpen.includes('DemoCards') ? '项目已打开' : '未打开：' + afterOpen.slice(0, 200))
  log('导航项', JSON.stringify(await railLabels()))
  await page.screenshot({ path: path.join(shotDir, '41-portable-project.png') })

  await clickRail('工作台')
  let card = page.getByText('Card 1', { exact: false }).first()
  if (!(await card.count()) || !(await card.isVisible().catch(() => false))) {
    const cardsRow = page.locator('.oc-tree__row').filter({ hasText: 'cards' }).first()
    if (await cardsRow.count()) {
      await cardsRow.locator('.oc-tree__icon-slot.is-expandable').first().click().catch(() => {})
      await page.waitForTimeout(2500)
    }
    card = page.getByText('Card 1', { exact: false }).first()
  }
  if (await card.count()) {
    await card.dblclick().catch(() => card.click())
    await page.waitForTimeout(6000)
  }
  const designerText = await page.evaluate(() => document.body.innerText)
  log('卡牌设计器', designerText.includes('卡牌树') ? '已打开，画布=' + await page.locator('canvas').count() : '未打开：' + designerText.slice(0, 200))
  await page.screenshot({ path: path.join(shotDir, '42-portable-designer.png') })

  const labels = await railLabels()
  const vcLabel = labels.find(label => label && /协作|版本/.test(label))
  if (vcLabel) {
    await clickRail(vcLabel)
    const vcText = await page.evaluate(() => document.body.innerText)
    const matched = (vcText.match(/.{0,30}(未检测到系统 git|git).{0,140}/) || [''])[0].replace(/\n+/g, ' ')
    log('协作空间（无 git）', matched ? '界面提示：' + matched : '未见 git 提示，界面文字：' + vcText.slice(0, 300))
    await page.screenshot({ path: path.join(shotDir, '43-portable-no-git.png') })
  } else {
    log('协作空间', '导航里没有，导航项=' + JSON.stringify(labels))
  }

  const external = report.requests.filter(url => !url.startsWith(baseUrl))
  log('网络请求', `共 ${report.requests.length} 条，其中外部请求 ${external.length} 条` + (external.length ? '：' + JSON.stringify(external.slice(0, 5)) : '（零外部请求）'))
} catch (error) {
  log('异常中断', String(error && error.message ? error.message : error))
  await page.screenshot({ path: path.join(shotDir, '44-portable-error.png') })
} finally {
  await browser.close()
  report.finishedAt = new Date().toISOString()
  await fs.writeFile(path.join(shotDir, 'portable-report.json'), JSON.stringify(report, null, 2), 'utf8')
  console.log('\n控制台错误：', JSON.stringify(report.consoleErrors.slice(0, 8), null, 1))
  console.log('页面错误：', JSON.stringify(report.pageErrors.slice(0, 8), null, 1))
}
