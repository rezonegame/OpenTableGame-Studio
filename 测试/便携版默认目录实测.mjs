/**
 * 便携版「默认文件夹位置」专项实测。
 *
 * 用法：
 *   set NODE_PATH=%LOCALAPPDATA%\Temp\opencard-web-test\node_modules
 *   node 便携版默认目录实测.mjs [baseUrl] [packageRoot] [shotDir]
 *
 * 检查项：
 *   1. 「打开项目文件夹」对话框的起始目录 = 包内 资料库\（不是 C:\ 根目录）。
 *   2. 「新建项目」流程用到的目录选择器，起始目录同样是包内 资料库\。
 *   3. 全程零外部请求，控制台/页面错误为 0。
 */
import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const { chromium } = require(process.env.OPENCARD_TEST_MODULE || 'playwright-core')

const baseUrl = process.argv[2] || 'http://127.0.0.1:1420'
const packageRoot = process.argv[3]
const shotDir = process.argv[4] || path.join(path.dirname(new URL(import.meta.url).pathname.replace(/^\//, '')), '截图')
const libraryRoot = path.join(packageRoot, '资料库')
const report = { baseUrl, packageRoot, libraryRoot, startedAt: new Date().toISOString(), steps: [], requests: [] }

function log(step, detail) {
  report.steps.push({ step, detail })
  console.log('[默认目录] ' + step + (detail ? ' :: ' + detail : ''))
}

const browser = await chromium.launch({ channel: 'chrome', headless: true })
const context = await browser.newContext({ viewport: { width: 1600, height: 950 }, locale: 'zh-CN' })
const page = await context.newPage()
const consoleErrors = []
const pageErrors = []
page.on('console', message => { if (message.type() === 'error') consoleErrors.push(message.text()) })
page.on('pageerror', error => pageErrors.push(String(error && error.message ? error.message : error)))
page.on('request', request => report.requests.push(request.url()))

async function dismissTutorial() {
  // 新装的应用会弹教程引导，它是模态的，会把侧栏按钮置成 inert；先关掉再操作。
  for (let round = 0; round < 6; round += 1) {
    let clicked = false
    for (const label of ['暂时跳过', '结束引导', '跳过', '知道了']) {
      const button = page.getByRole('button', { name: label }).first()
      if (await button.count() > 0 && await button.isVisible().catch(() => false)) {
        await button.click({ timeout: 5000 }).catch(() => {})
        clicked = true
        await page.waitForTimeout(600)
      }
    }
    const target = page.getByRole('button', { name: '打开项目文件夹' }).first()
    if (await target.count() > 0) {
      const inert = await target.evaluate(element => element.closest('[inert]') !== null).catch(() => true)
      if (!inert) return
    }
    if (!clicked) await page.waitForTimeout(1000)
  }
}

async function readDialogPath() {
  const dialog = page.locator('.oc-web-dialog')
  await dialog.waitFor({ state: 'visible', timeout: 15000 })
  const pathInput = dialog.locator('header input')
  for (let index = 0; index < 40; index += 1) {
    if (await pathInput.inputValue()) break
    await page.waitForTimeout(200)
  }
  await page.waitForTimeout(800)
  const value = await pathInput.inputValue()
  return value
}

try {
  await page.goto(baseUrl + '/', { waitUntil: 'domcontentloaded', timeout: 60000 })
  await page.waitForTimeout(7000)
  await dismissTutorial()

  await page.getByRole('button', { name: '打开项目文件夹' }).first().click()
  const opened = await readDialogPath()
  log('打开项目文件夹 · 起始目录', opened)
  log('是否落在包内资料库', opened === libraryRoot ? '是 ✅' : '否 ❌（期望 ' + libraryRoot + '）')
  log('是否是盘根目录', /^[A-Za-z]:\\$/.test(opened) ? '是 ❌' : '否 ✅')
  if (shotDir) {
    fs.mkdirSync(shotDir, { recursive: true })
    await page.screenshot({ path: path.join(shotDir, '50-portable-default-folder-open-project.png') })
  }
  await page.keyboard.press('Escape').catch(() => {})
  await page.waitForTimeout(1200)

  const newProject = page.getByRole('button', { name: '新建项目' }).first()
  if (await newProject.count()) {
    await newProject.click().catch(() => {})
    await page.waitForTimeout(3500)
    const dialogCount = await page.locator('.oc-web-dialog').count()
    if (dialogCount > 0) {
      const created = await readDialogPath()
      log('新建项目 · 目录选择器起始目录', created)
      log('是否落在包内资料库', created === libraryRoot ? '是 ✅' : '否 ❌（期望 ' + libraryRoot + '）')
      if (shotDir) {
        await page.screenshot({ path: path.join(shotDir, '51-portable-default-folder-new-project.png') })
      }
      await page.keyboard.press('Escape').catch(() => {})
    } else {
      const inputs = await page.evaluate(() => Array.from(document.querySelectorAll('input')).map(i => i.value).filter(Boolean))
      log('新建项目 · 没有目录对话框，输入框现值', JSON.stringify(inputs).slice(0, 200))
    }
    await page.waitForTimeout(800)
  }

  const external = report.requests.filter(url => !url.startsWith(baseUrl))
  log('网络请求', '共 ' + report.requests.length + ' 条，外部请求 ' + external.length + ' 条' + (external.length ? '：' + JSON.stringify(external.slice(0, 5)) : '（零外部请求）'))
} catch (error) {
  log('异常中断', String(error && error.message ? error.message : error))
} finally {
  await browser.close()
  report.finishedAt = new Date().toISOString()
  report.consoleErrors = consoleErrors
  report.pageErrors = pageErrors
  if (shotDir) {
    fs.mkdirSync(shotDir, { recursive: true })
    fs.writeFileSync(path.join(shotDir, 'portable-default-folder-report.json'), JSON.stringify(report, null, 2), 'utf8')
  }
  console.log('控制台错误：', JSON.stringify(consoleErrors.slice(0, 6)))
  console.log('页面错误：', JSON.stringify(pageErrors.slice(0, 6)))
}
