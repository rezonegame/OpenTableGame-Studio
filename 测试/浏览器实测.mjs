/**
 * 浏览器实测脚本：用真实 Chrome 打开本地 Web 版，逐项走一遍主要功能。
 *
 * 用法：
 *   set NODE_PATH=%LOCALAPPDATA%\Temp\opencard-web-test\node_modules
 *   node 浏览器实测.mjs [baseUrl] [demoProjectPath]
 *
 * 前置：本地服务端已启动（启动.cmd），且 app/dist 已构建。
 * 依赖：playwright-core（只在测试机上装，不进交付目录）。
 */
import fs from 'node:fs/promises'
import path from 'node:path'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const { chromium } = require(process.env.OPENCARD_TEST_MODULE || 'playwright-core')

const baseUrl = process.argv[2] || 'http://127.0.0.1:1420'
const demoProject = process.argv[3] || path.join(process.env.TEMP || 'C:\\Temp', 'opencard-web-demo', 'DemoCards')
const shotDir = path.resolve('shots')
const report = {
  baseUrl,
  demoProject,
  startedAt: new Date().toISOString(),
  steps: [],
  invokeCalls: [],
  consoleErrors: [],
  pageErrors: [],
}

await fs.mkdir(shotDir, { recursive: true })

function log(step, detail) {
  report.steps.push({ step, detail })
  console.log(`[实测] ${step}${detail ? ' :: ' + detail : ''}`)
}

async function shot(page, name) {
  await page.screenshot({ path: path.join(shotDir, `${name}.png`) })
}

const browser = await chromium.launch({ channel: 'chrome', headless: true })
const context = await browser.newContext({ viewport: { width: 1600, height: 950 }, locale: 'zh-CN' })
const page = await context.newPage()

page.on('console', message => {
  if (message.type() === 'error') report.consoleErrors.push(message.text())
})
page.on('pageerror', error => report.pageErrors.push(String(error && error.message ? error.message : error)))
page.on('request', request => {
  if (request.url().includes('/api/invoke')) {
    try {
      report.invokeCalls.push(JSON.parse(request.postData() || '{}').command)
    } catch {
      /* 忽略解析不了的请求 */
    }
  }
})

const railLabels = () => page.evaluate(() => Array.from(document.querySelectorAll('.shell-space-rail__item'))
  .map(element => element.getAttribute('aria-label')))

async function dismissOverlays() {
  for (const label of ['暂时跳过', '知道了', '结束引导']) {
    const button = page.getByRole('button', { name: label }).first()
    if (await button.count() > 0 && await button.isVisible().catch(() => false)) {
      await button.click()
      await page.waitForTimeout(400)
      log('关闭浮层', label)
    }
  }
}

async function clickRail(label) {
  // 空间切换前先把教程浮层关掉，否则它会挡住导航栏。
  await dismissOverlays()
  await page.locator(`.shell-space-rail__item[aria-label="${label}"]`).click()
  await page.waitForTimeout(3000)
}

try {
  await page.goto(baseUrl + '/', { waitUntil: 'domcontentloaded', timeout: 60000 })
  await page.waitForTimeout(4000)
  await shot(page, '01-welcome')
  await dismissOverlays()
  log('首屏渲染', `画布=${await page.locator('canvas').count()}；导航=${JSON.stringify(await railLabels())}`)

  // 1. 打开项目文件夹 → 应用内文件选择器
  await page.getByRole('button', { name: '打开项目文件夹' }).first().click()
  const dialog = page.locator('.oc-web-dialog')
  await dialog.waitFor({ state: 'visible', timeout: 15000 })
  log('文件选择器', '已弹出（应用内对话框，非系统原生）')
  await shot(page, '02-picker')
  await dialog.locator('header input').fill(demoProject)
  await dialog.locator('header input').press('Enter')
  await page.waitForTimeout(1500)
  await shot(page, '03-picker-navigated')
  await dialog.getByRole('button', { name: '选择' }).click()
  await page.waitForTimeout(4000)

  // 2. 项目结构适配（内部先用 Git 存快照）
  const adapt = page.getByRole('button', { name: '尝试强行适配' })
  if (await adapt.count() > 0 && await adapt.isVisible().catch(() => false)) {
    await adapt.click()
    await page.waitForTimeout(9000)
    log('项目结构适配', '已执行（内部先做 Git 快照再适配）')
  } else {
    log('项目结构适配', '未出现（项目已是当前结构）')
  }

  // 3. 工作台
  await clickRail('工作台')
  await shot(page, '04-workbench')
  const labels = await railLabels()
  log('打开项目后的导航项', JSON.stringify(labels))
  const workbenchText = await page.locator('body').innerText()
  log('工作台文本', workbenchText.replace(/\n+/g, ' | ').slice(0, 400))
  log('工作台画布数量', String(await page.locator('canvas').count()))
  log('资源包是否被读出', /game-icons\.ocpack/.test(workbenchText) ? '是（清单身份已解出）' : '否')

  // 4. 展开文件树里的 cards 目录 → 打开卡牌文档
  // 文件树会记住展开状态：先看卡牌在不在，不在才去展开 cards 目录
  // （每次都去点展开图标会把已经展开的目录又收起）。
  let card = page.getByText('Card 1', { exact: false }).first()
  if (!(await card.count()) || !(await card.isVisible().catch(() => false))) {
    const cardsRow = page.locator('.oc-tree__row').filter({ hasText: 'cards' }).first()
    if (await cardsRow.count()) {
      await cardsRow.locator('.oc-tree__icon-slot.is-expandable').first().click().catch(() => {})
      await page.waitForTimeout(2500)
    }
    card = page.getByText('Card 1', { exact: false }).first()
  }
  try {
    await card.waitFor({ state: 'visible', timeout: 20000 })
  } catch {
    /* 下面按"没找到"处理 */
  }
  if (await card.count()) {
    await card.dblclick().catch(() => card.click())
    await page.waitForTimeout(6000)
    await shot(page, '05-designer')
    log('设计器', `已打开卡牌文档，画布数=${await page.locator('canvas').count()}`)
    log('设计器文本', (await page.locator('body').innerText()).replace(/\n+/g, ' | ').slice(0, 300))
  } else {
    log('设计器', '文件树里没有找到 Card 1')
    await shot(page, '05-designer-missing')
  }

  // 5. 版本控制空间
  const vcLabel = (await railLabels()).find(label => /版本|协作/.test(label || ''))
  if (vcLabel) {
    await clickRail(vcLabel)
    await shot(page, '06-version-control')
    log('版本控制文本', (await page.locator('body').innerText()).replace(/\n+/g, ' | ').slice(0, 400))
  } else {
    log('版本控制空间', '导航项里没有')
  }

  // 6. 导出空间：跑一次真实导出
  const exportLabel = (await railLabels()).find(label => /导出/.test(label || ''))
  if (exportLabel) {
    await clickRail(exportLabel)
    await shot(page, '07-export')
    const create = page.getByRole('button', { name: '新建配置' }).first()
    if (await create.count()) {
      await create.click()
      await page.waitForTimeout(3000)
      await dismissOverlays()
    }
    const start = page.getByRole('button', { name: /开始导出/ }).first()
    if (await start.count()) {
      await start.click()
      await page.waitForTimeout(18000)
      await shot(page, '08-export-done')
      const exportsDir = path.join(demoProject, 'exports')
      let files = []
      try {
        files = await fs.readdir(exportsDir)
      } catch {
        files = []
      }
      log('导出产物', `${exportsDir} -> ${JSON.stringify(files)}`)
    } else {
      log('导出', '没找到"开始导出"按钮')
    }
  } else {
    log('导出空间', '导航项里没有')
  }

  // 7. 设置空间：系统字体清单（服务端枚举）
  await clickRail('设置')
  await page.waitForTimeout(4000)
  await shot(page, '09-settings')
  const settingsText = await page.locator('body').innerText()
  log('设置页文本', settingsText.replace(/\n+/g, ' | ').slice(0, 400))
  const fontHits = await page.evaluate(() => {
    const text = document.body.innerText
    return ['微软雅黑', '宋体', 'Arial', 'SimSun'].filter(name => text.includes(name))
  })
  log('设置页出现的系统字体名', JSON.stringify(fontHits))
} catch (error) {
  log('异常中断', String(error && error.message ? error.message : error))
  await shot(page, '99-error')
} finally {
  await browser.close()
  report.finishedAt = new Date().toISOString()
  await fs.writeFile(path.join(shotDir, 'report.json'), JSON.stringify(report, null, 2), 'utf8')
  console.log('\n调用过的服务端命令：', JSON.stringify([...new Set(report.invokeCalls)]))
  console.log('控制台错误：', JSON.stringify(report.consoleErrors.slice(0, 10), null, 1))
  console.log('页面错误：', JSON.stringify(report.pageErrors.slice(0, 10), null, 1))
}
