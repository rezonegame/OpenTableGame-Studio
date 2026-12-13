/**
 * 服务端自检：不开浏览器，直接验证本地服务端的能力。
 *
 * 用法：
 *   node 服务端自检.mjs [baseUrl]
 *
 * 前置：本地服务端已启动（启动.cmd）。
 */
const baseUrl = process.argv[2] || 'http://127.0.0.1:1420'
const results = []

async function check(name, fn) {
  try {
    const detail = await fn()
    results.push({ name, ok: true, detail })
    console.log(`PASS  ${name}${detail ? ' :: ' + detail : ''}`)
  } catch (error) {
    results.push({ name, ok: false, detail: String(error && error.message ? error.message : error) })
    console.log(`FAIL  ${name} :: ${error && error.message ? error.message : error}`)
  }
}

async function api(op, payload = {}) {
  const response = await fetch(baseUrl + '/api/fs', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ op, ...payload }),
  })
  const body = await response.json()
  if (!response.ok) throw new Error(body.error || ('HTTP ' + response.status))
  return body
}

async function invoke(command, args = {}) {
  const response = await fetch(baseUrl + '/api/invoke', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ command, args }),
  })
  const body = await response.json()
  if (!response.ok) throw new Error(body.error || ('HTTP ' + response.status))
  return body.value
}

await check('环境信息', async () => {
  const response = await fetch(baseUrl + '/api/env')
  const env = await response.json()
  if (!env.homeDir) throw new Error('缺少 homeDir')
  return `homeDir=${env.homeDir} resources=${env.resourcesRoot}`
})

await check('目录列举', async () => {
  const body = await api('readDir', { path: process.env.SystemRoot || 'C:\\Windows' })
  if (!Array.isArray(body.entries)) throw new Error('entries 不是数组')
  return `${body.entries.length} 个条目`
})

await check('读写文本文件', async () => {
  const path = `${process.env.TEMP}\\opencard-web-selftest.txt`
  await api('writeText', { path, content: 'hello' })
  const body = await api('readText', { path })
  if (body.content !== 'hello') throw new Error('内容不一致：' + body.content)
  return path
})

await check('系统字体枚举', async () => {
  const faces = await invoke('list_system_fonts')
  if (!Array.isArray(faces) || faces.length === 0) throw new Error('没有枚举到字体')
  const families = await invoke('list_system_font_families')
  return `${faces.length} 个字面 / ${families.length} 个家族`
})

await check('内置资源包读取与指纹校验', async () => {
  const env = await (await fetch(baseUrl + '/api/env')).json()
  const sourcePath = env.resourcesRoot + '\\packages\\game-icons.ocpack'
  const inspection = await invoke('read_resource_package', { request: { sourcePath } })
  if (!inspection.fingerprint || inspection.fingerprint.length !== 64) throw new Error('指纹格式不对')
  const cover = await invoke('read_resource_package_cover', { request: { sourcePath } })
  const bytes = typeof cover === 'string' ? Buffer.from(cover, 'base64').length : 0
  return `指纹=${inspection.fingerprint.slice(0, 16)}… 封面=${bytes} 字节`
})

await check('Git：初始化 / 提交 / 历史', async () => {
  const root = `${process.env.TEMP}\\opencard-web-gittest-${Date.now()}`
  await api('mkdir', { path: root })
  await api('writeText', { path: root + '\\a.txt', content: 'hi' })
  await invoke('git_initialize', { projectRoot: root, identity: { name: 'Web 测试', email: 'web@example.com' } })
  await invoke('git_stage_all', { projectRoot: root })
  const commit = await invoke('git_commit', { projectRoot: root, request: { message: '首次提交' } })
  if (!commit.value || !commit.value.id) throw new Error('没有拿到提交号：' + JSON.stringify(commit))
  const history = await invoke('git_history', { projectRoot: root, request: { limit: 10, start: null } })
  const status = await invoke('git_status', { projectRoot: root })
  if (!Array.isArray(status.value.entries)) throw new Error('状态条目不是数组')
  return `提交=${commit.value.shortId} 历史=${history.value.length} 条 改动=${status.value.entries.length} 条`
})

const failed = results.filter(item => !item.ok)
console.log(`\n合计 ${results.length} 项，通过 ${results.length - failed.length} 项，失败 ${failed.length} 项`)
process.exit(failed.length === 0 ? 0 : 1)
