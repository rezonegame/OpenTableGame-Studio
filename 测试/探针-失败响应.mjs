import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.OPENCARD_TEST_MODULE || 'playwright-core');
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const context = await browser.newContext({ viewport: { width: 1600, height: 950 }, locale: 'zh-CN' });
const page = await context.newPage();
const bad = [];
page.on('response', async response => {
  if (response.status() >= 400) {
    let body = '';
    try { body = (await response.text()).slice(0, 300) } catch {}
    bad.push(response.status() + ' ' + response.request().method() + ' ' + response.url() + ' :: ' + body);
  }
});
await page.goto(process.argv[2] + '/', { waitUntil: 'domcontentloaded', timeout: 60000 });
await page.waitForTimeout(7000);
for (const name of ['暂时跳过', '结束引导', '知道了']) {
  const button = page.locator('#app').getByRole('button', { name }).first();
  if (await button.count()) { await button.click().catch(() => {}); await page.waitForTimeout(500); }
}
const know = page.locator('[data-oc-guide="know"]');
if (await know.count()) { await know.click().catch(() => {}); await page.waitForTimeout(1500); }
await page.reload({ waitUntil: 'domcontentloaded' });
await page.waitForTimeout(7000);
console.log(bad.length ? bad.join('\n') : '(没有 4xx/5xx 响应)');
await browser.close();
