/**
 * 便携版「资料库缺失」专项实测。
 *
 * 用法：
 *   set NODE_PATH=%LOCALAPPDATA%\Temp\opencard-web-test\node_modules
 *   node 便携版资料库缺失实测.mjs [baseUrl] [packageRoot] [shotDir]
 *
 * 检查项：
 *   1. 资料库缺失时打开页面、停留 30 秒以上并做常规操作（切主题、开新建项目对话框）：
 *      包内仍然没有资料库目录、libraryMissing 仍为 true、提示条仍在。
 *   2. 用户点「在这里新建资料库」之后：资料库被创建、libraryMissing 变 false、提示条消失。
 */
import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const { chromium } = require(process.env.OPENCARD_TEST_MODULE || 'playwright-core')

const baseUrl = process.argv[2] || 'http://127.0.0.1:1421'
const packageRoot = process.argv[3]
const shotDir = process.argv[4] || path.join(path.dirname(new URL(import.meta.url).pathname.replace(/^\//, '')), '截图')
const libraryRoot = path.join(packageRoot, '资料库')
const report = { baseUrl, packageRoot, startedAt: new Date().toISOString(), steps: [] }

function log(step, detail) {
  report.steps.push({ step, detail })
  console.log('[缺失实测] ' + step + (detail ? ' :: ' + detail : ''))
}

function libraryExists() {
  return fs.existsSync(libraryRoot)
}

async function readEnv() {
  const response = await fetch(baseUrl + '/api/env')
  return await response.json()
}

const browser = await chromium.launch({ channel: 'chrome', headless: true })
const context = await browser.newContext({ viewport: { width: 1600, height: 950 }, locale: 'zh-CN' })
const page = await context.newPage()
const consoleErrors = []
const pageErrors = []
page.on('console', message => { if (message.type() === 'error') consoleErrors.push(message.text()) })
page.on('pageerror', error => pageErrors.push(String(error && error.message ? error.message : error)))

try {
  await page.goto(baseUrl + '/', { waitUntil: 'domcontentloaded', timeout: 60000 })
  await page.waitForTimeout(7000)
  // 先关掉欢迎引导弹窗，否则它会盖住底部提示条的动作按钮
  for (const label of ['暂时跳过', '结束引导']) {
    const button = page.getByRole('button', { name: label }).first()
    if (await button.count() > 0 && await button.isVisible().catch(() => false)) {
      await button.click().catch(() => {})
      await page.waitForTimeout(500)
    }
  }

  const notices = await page.locator('.oc-web-notice').allInnerTexts()
  log('提示条', notices.length ? notices.join(' | ').slice(0, 220) : '没有提示条')
  const actionVisible = await page.getByRole('button', { name: '在这里新建资料库' }).count()
  log('新建资料库按钮', actionVisible ? '存在' : '不存在')

  // 常规操作一：切主题（设置页）
  const settingsRail = page.locator('.shell-space-rail__item[aria-label="设置"]')
  if (await settingsRail.count()) {
    await settingsRail.first().click().catch(() => {})
    await page.waitForTimeout(3500)
    const themeButton = page.getByRole('button', { name: /深色|浅色|暗色|亮色|系统|默认/ }).first()
    if (await themeButton.count()) {
      await themeButton.click().catch(() => {})
      await page.waitForTimeout(3000)
      log('切换主题', '已点击主题按钮：' + (await themeButton.innerText().catch(() => '')).slice(0, 20))
    } else {
      const labels = await page.evaluate(() => Array.from(document.querySelectorAll('button')).map(b => (b.textContent || '').trim()).filter(Boolean).slice(0, 25))
      log('切换主题', '设置页里没有可点的主题项；按钮清单：' + JSON.stringify(labels))
    }
  }

  // 常规操作二：打开新建项目对话框再关掉
  const homeRail = page.locator('.shell-space-rail__item[aria-label="首页"]')
  if (await homeRail.count()) {
    await homeRail.first().click().catch(() => {})
    await page.waitForTimeout(2500)
  }
  const newProject = page.getByRole('button', { name: '新建项目' }).first()
  if (await newProject.count()) {
    await newProject.click().catch(() => {})
    await page.waitForTimeout(3000)
    log('新建项目对话框', '已打开')
    const cancel = page.getByRole('button', { name: '取消' }).first()
    if (await cancel.count()) await cancel.click().catch(() => {})
    else await page.keyboard.press('Escape').catch(() => {})
    await page.waitForTimeout(1500)
    const dialogOpen = await page.locator('.oc-web-dialog').count()
    log('新建项目对话框', dialogOpen ? '仍开着（背景 inert，提示条按钮点不动）' : '已关闭')
  }

  // 停留到 35 秒，确保所有自动保存都过了窗口
  await page.waitForTimeout(30000)

  const afterOpsLibrary = libraryExists()
  const afterOpsEnv = await readEnv()
  const noticesAfter = await page.locator('.oc-web-notice').count()
  log('30 秒 + 常规操作后：包内资料库目录', afterOpsLibrary ? '存在（不该出现）' : '不存在 ✅')
  log('libraryMissing', String(afterOpsEnv.libraryMissing))
  log('提示条仍在', noticesAfter > 0 ? '是（' + noticesAfter + ' 条）' : '否')
  if (shotDir) {
    fs.mkdirSync(shotDir, { recursive: true })
    await page.screenshot({ path: path.join(shotDir, '47-portable-library-missing-30s.png') })
  }

  // 明确选择「在这里新建资料库」
  const createButton = page.getByRole('button', { name: '在这里新建资料库' }).last()
  if (await createButton.count()) {
    let clicked = true
    await createButton.click({ timeout: 15000 }).catch(error => { clicked = false; log('点击新建资料库按钮失败', String(error && error.message ? error.message : error)) })
    if (clicked) log('点击新建资料库按钮', '已点击')
    await page.waitForTimeout(10000)
  } else {
    log('点击新建资料库按钮', '按钮不存在')
  }
  const afterCreateLibrary = libraryExists()
  const afterCreateEnv = await readEnv()
  const noticesFinal = await page.locator('.oc-web-notice').count()
  log('点「在这里新建资料库」后：包内资料库目录', afterCreateLibrary ? '已创建 ✅' : '仍未创建')
  log('libraryMissing', String(afterCreateEnv.libraryMissing))
  log('提示条', noticesFinal > 0 ? '仍在（' + noticesFinal + ' 条）' : '已消失 ✅')
  if (shotDir) {
    await page.screenshot({ path: path.join(shotDir, '48-portable-library-created.png') })
  }
} catch (error) {
  log('异常中断', String(error && error.message ? error.message : error))
} finally {
  await browser.close()
  report.finishedAt = new Date().toISOString()
  report.consoleErrors = consoleErrors
  report.pageErrors = pageErrors
  if (shotDir) {
    fs.mkdirSync(shotDir, { recursive: true })
    fs.writeFileSync(path.join(shotDir, 'portable-library-missing-report.json'), JSON.stringify(report, null, 2), 'utf8')
  }
  console.log('控制台错误：', JSON.stringify(consoleErrors.slice(0, 8)))
  console.log('页面错误：', JSON.stringify(pageErrors.slice(0, 8)))
}
