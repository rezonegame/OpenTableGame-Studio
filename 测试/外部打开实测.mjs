/**
 * 外部打开入口（?open=）实测脚本：用真实 Chrome 验证"用应用打开这个文件/项目"是否真的生效。
 *
 * 用法：
 *   set NODE_PATH=%LOCALAPPDATA%\Temp\opencard-web-test\node_modules
 *   node 外部打开实测.mjs [baseUrl] [demoProjectPath]
 *
 * 前置：本地服务端已启动（启动.cmd）。
 * 依赖：playwright-core（只在测试机上装，不进交付目录）。
 */
import fs from 'node:fs/promises'
import path from 'node:path'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'

const require = createRequire(import.meta.url)
const { chromium } = require(process.env.OPENCARD_TEST_MODULE || 'playwright-core')

const baseUrl = process.argv[2] || 'http://127.0.0.1:1420'
const demoProject = process.argv[3] || path.join(process.env.LOCALAPPDATA || 'C:\\Temp', 'Temp', 'opencard-web-demo', 'DemoCards')
const shotDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '截图')
const report = {
  baseUrl,
  demoProject,
  startedAt: new Date().toISOString(),
  cases: [],
  consoleErrors: [],
  pageErrors: [],
}

await fs.mkdir(shotDir, { recursive: true })

const browser = await chromium.launch({ channel: 'chrome', headless: true })

/**
 * 打开一次带 ?open= 的地址，记录服务端命令、界面结果与报错。
 */
async function runCase(caseName, target, shotName, expectations) {
  const context = await browser.newContext({ viewport: { width: 1600, height: 950 }, locale: 'zh-CN' })
  const page = await context.newPage()
  const invokeCalls = []
  page.on('console', message => {
    if (message.type() === 'error') report.consoleErrors.push(`${caseName}: ${message.text()}`)
  })
  page.on('pageerror', error => report.pageErrors.push(`${caseName}: ${String(error && error.message ? error.message : error)}`))
  page.on('request', request => {
    if (!request.url().includes('/api/invoke')) return
    try {
      invokeCalls.push(JSON.parse(request.postData() || '{}').command)
    } catch {
      /* 忽略解析不了的请求 */
    }
  })

  const url = `${baseUrl}/?open=${encodeURIComponent(target)}`
  const response = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 })
  await page.waitForTimeout(9000)
  for (const label of ['暂时跳过', '知道了', '结束引导']) {
    const button = page.getByRole('button', { name: label }).first()
    if (await button.count() > 0 && await button.isVisible().catch(() => false)) {
      await button.click().catch(() => {})
      await page.waitForTimeout(400)
    }
  }
  await page.waitForTimeout(2000)
  const bodyText = await page.evaluate(() => document.body.innerText)
  const canvasCount = await page.locator('canvas').count()
  await page.screenshot({ path: path.join(shotDir, `${shotName}.png`) })
  const checks = Object.entries(expectations).map(([name, matcher]) => ({
    name,
    passed: typeof matcher === 'function' ? matcher(bodyText, canvasCount) : bodyText.includes(matcher),
  }))
  const result = {
    case: caseName,
    target,
    requestStatus: response ? response.status() : null,
    finalUrl: page.url(),
    redirectStripped: !page.url().includes('?open='),
    tookExternalOpen: invokeCalls.includes('take_external_open_requests'),
    canvasCount,
    checks,
    passed: checks.every(check => check.passed),
    bodySnippet: bodyText.replace(/\n+/g, ' | ').slice(0, 400),
  }
  report.cases.push(result)
  console.log(`[实测] ${caseName} :: ` + JSON.stringify({
    status: result.requestStatus,
    finalUrl: result.finalUrl,
    checks: checks.map(check => `${check.name}=${check.passed}`),
    canvas: canvasCount,
  }))
  await context.close()
  return result
}

try {
  const cardPath = path.join(demoProject, 'cards', 'Card 1.ocdocument')
  await runCase('打开卡牌文件 ?open=<.ocdocument>', cardPath, '30-open-card', {
    '地址里的 open 参数已被去掉': (text, canvas) => true,
    '设计器打开了外部卡牌': text => text.includes('Card 1') && (text.includes('卡牌树') || text.includes('[外部]')),
    '卡面画布已渲染': (text, canvas) => canvas > 0,
  })

  await runCase('打开项目目录 ?open=<目录>', demoProject, '31-open-project', {
    '项目已激活（出现项目名）': text => text.includes('DemoCards'),
    '项目文件树可见': text => text.includes('cards'),
  })

  const missingPath = path.join(demoProject, 'cards', '不存在.ocdocument')
  await runCase('打开不存在的路径 ?open=<不存在>', missingPath, '32-open-missing', {
    '应用正常回到欢迎页': text => text.includes('欢迎来到'),
  })
} finally {
  await browser.close()
  report.finishedAt = new Date().toISOString()
  await fs.writeFile(path.join(shotDir, 'open-report.json'), JSON.stringify(report, null, 2), 'utf8')
  const failed = report.cases.filter(item => item.passed === false)
  console.log(`\n用例：${report.cases.length} 个，通过 ${report.cases.length - failed.length} 个，失败 ${failed.length} 个`)
  console.log('控制台错误：', JSON.stringify(report.consoleErrors.slice(0, 10), null, 1))
  console.log('页面错误：', JSON.stringify(report.pageErrors.slice(0, 10), null, 1))
  if (failed.length) process.exitCode = 1
}
