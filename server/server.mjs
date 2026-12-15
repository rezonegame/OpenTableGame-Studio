/**
 * OpenCard 本地 Web 版的服务端。
 *
 * 它做三件事：
 * 1. 把前端构建产物当静态站点发出去（离线可用，不连任何在线服务）。
 * 2. 提供文件系统、Git、资源包、系统字体、网络下载这些原生能力的等价实现。
 * 3. 通过 SSE 把目录变化推给前端。
 *
 * 路由约定：
 * - /api/fs         文件系统操作（POST，JSON）
 * - /api/invoke     与桌面版同名的命令（POST，JSON），前端适配层原样转发
 * - /api/asset/<b64> 本地文件直读（图片、字体、PDF 预览都用它）
 * - /api/events     事件流（SSE）
 */
import http from 'node:http'
import fs from 'node:fs/promises'
import fsSync from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import {
  appStorageRoot,
  distRoot,
  homeDirectory,
  isInside,
  isInsideLibrary,
  isPortableLayout,
  LIBRARY_MISSING_MESSAGE,
  libraryIsMissing,
  libraryRoot,
  resourcesRoot,
} from './lib/env.mjs'
import { measureDirectories, openPath, revealPath, trashPath } from './lib/native.mjs'
import { addEventListener, emit, stopWatching, watchDirectory } from './lib/watcher.mjs'
import { runGitCommand } from './lib/git.mjs'
import { listSystemFontFamilies, listSystemFonts } from './lib/fonts.mjs'
import {
  buildPackage,
  markPackagesUsed,
  readPackage,
  readPackageCover,
  recoverPackageCache,
  unpackPackage,
} from './lib/ocpack.mjs'

import { spawn } from 'node:child_process'
import { packageRoot } from './lib/env.mjs'

const PORT = Number(process.env.OPENCARD_WEB_PORT || 1420)
const HOST = process.env.OPENCARD_WEB_HOST || '127.0.0.1'

/**
 * 待打开的路径队列：桌面版靠操作系统的文件关联把路径交给应用，
 * 浏览器没有文件关联，所以 Web 版用 `?open=<绝对路径>` 这个入口代替。
 * 前端已有现成的"外部打开"管线（take_external_open_requests → handleExternalOpenPaths），
 * 这里只负责把路径排队交给它。
 */
const pendingExternalOpens = []

// Optional sibling directory configured per device, never created or cleaned automatically.
function projectRoot() {
  let value = process.env.OPENCARD_PROJECTS_DIR?.trim()
  if (!value && isPortableLayout) {
    try { value = fsSync.readFileSync(path.join(packageRoot, '项目目录.txt'), 'utf8').trim() } catch { return null }
  }
  if (!value) return null
  const target = path.resolve(packageRoot, value.replaceAll('\\', '/'))
  try { return fsSync.statSync(target, { throwIfNoEntry: false })?.isDirectory() ? target : null }
  catch { return null }
}

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.bmp': 'image/bmp',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.ttc': 'font/collection',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.pdf': 'application/pdf',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.ocdocument': 'application/json; charset=utf-8',
  '.ocblock': 'application/json; charset=utf-8',
  '.ocpack': 'application/zip',
  '.octemplate': 'application/zip',
  '.zip': 'application/zip',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
}

function mimeType(filePath) {
  return MIME_TYPES[path.extname(filePath).toLowerCase()] || 'application/octet-stream'
}

function sendJson(response, status, payload) {
  const body = JSON.stringify(payload)
  response.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': Buffer.byteLength(body),
    'cache-control': 'no-store',
  })
  response.end(body)
}

function sendError(response, status, message, code) {
  const payload = { error: String(message) }
  if (code) payload.code = code
  sendJson(response, status, payload)
}

async function readJsonBody(request) {
  const chunks = []
  for await (const chunk of request) chunks.push(chunk)
  if (chunks.length === 0) return {}
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'))
  } catch (error) {
    throw new Error(`请求体不是合法 JSON：${error.message}`)
  }
}

function requireString(value, name) {
  if (typeof value !== 'string' || value.trim() === '') throw new Error(`${name} 必须是字符串`)
  return value
}

/* ------------------------------------------------------------------ *
 * 文件系统接口
 * ------------------------------------------------------------------ */

async function directoryEntry(fullPath, name) {
  const stat = await fs.lstat(fullPath)
  const isSymbolicLink = stat.isSymbolicLink()
  let isDirectory = stat.isDirectory()
  let isFile = stat.isFile()
  if (isSymbolicLink) {
    try {
      const target = await fs.stat(fullPath)
      isDirectory = target.isDirectory()
      isFile = target.isFile()
    } catch {
      isDirectory = false
      isFile = false
    }
  }
  return {
    name,
    isDirectory,
    isFile,
    isSymlink: isSymbolicLink,
    size: stat.size,
    mtime: stat.mtimeMs,
  }
}

/**
 * 写操作的目标路径：不同 op 的字段名不一样。
 * @param {string} op 操作名
 * @param {any} body 请求体
 * @returns {string | null} 目标路径；不涉及写入时返回 null
 */
function writeTargetOf(op, body) {
  if (op === 'copy') return String(body.target ?? '')
  if (op === 'rename') return String(body.newPath ?? '')
  if (op === 'importDropped') return appStorageRoot()
  if (op === 'writeText' || op === 'writeBinary' || op === 'mkdir') return String(body.path ?? '')
  return null
}

/**
 * 建立资料库骨架。
 *
 * 只有用户明确选择「在这里新建资料库」时才会调用；
 * 其它任何路径都不会把缺失的资料库补出来。
 */
function createLibrarySkeleton() {
  const dataRoot = path.join(libraryRoot, '.opencard')
  for (const relative of [
    path.join('cache', 'snapshots'),
    path.join('cache', 'network'),
    path.join('cache', 'staged'),
    'locales',
    'templates',
    'packages',
  ]) {
    fsSync.mkdirSync(path.join(dataRoot, relative), { recursive: true })
  }
  const readme = path.join(libraryRoot, '资料库说明.txt')
  if (!fsSync.existsSync(readme)) {
    fsSync.writeFileSync(readme, [
      '这是你的资料库（个人数据区）。',
      '',
      '放在这里的东西：',
      '  .opencard\    程序为本机生成的设置、应用状态、最近打开记录、用户语言文件、缓存、拖放落地文件',
      '  备份\         更新/重新打包前自动生成的资料库副本（带时间戳）',
      '  其余目录       你自己的项目、卡牌、资源等（随便建文件夹放进来）',
      '',
      '规矩：',
      '  - 更新或重新打包只替换「程序」目录，资料库里的东西原样保留。',
      '  - 资料库整个文件夹可以随时拷走、换电脑、换盘符。',
      '',
    ].join('\r\n'), 'utf8')
  }
}

async function handleFs(request, response, body) {
  const op = requireString(body.op, 'op')

  // 资料库缺失时，不许任何写入把空资料库悄悄建回来。
  // 库外的路径（用户自己选的项目目录等）照常允许。
  const writeTarget = writeTargetOf(op, body)
  if (writeTarget && libraryIsMissing() && isInsideLibrary(writeTarget)) {
    return sendError(response, 409, LIBRARY_MISSING_MESSAGE, 'library-missing')
  }

  switch (op) {
    case 'readText': {
      const content = await fs.readFile(requireString(body.path, 'path'), 'utf8')
      return sendJson(response, 200, { content })
    }
    case 'writeText': {
      const target = requireString(body.path, 'path')
      await fs.mkdir(path.dirname(target), { recursive: true })
      await fs.writeFile(target, String(body.content ?? ''), 'utf8')
      return sendJson(response, 200, {})
    }
    case 'readBinary': {
      const bytes = await fs.readFile(requireString(body.path, 'path'))
      return sendJson(response, 200, { base64: bytes.toString('base64') })
    }
    case 'writeBinary': {
      const target = requireString(body.path, 'path')
      await fs.mkdir(path.dirname(target), { recursive: true })
      await fs.writeFile(target, Buffer.from(String(body.base64 ?? ''), 'base64'))
      return sendJson(response, 200, {})
    }
    case 'copy': {
      const source = requireString(body.source, 'source')
      const target = requireString(body.target, 'target')
      await fs.mkdir(path.dirname(target), { recursive: true })
      await fs.copyFile(source, target)
      return sendJson(response, 200, {})
    }
    case 'remove': {
      await fs.rm(requireString(body.path, 'path'), { recursive: body.recursive !== false, force: true })
      return sendJson(response, 200, {})
    }
    case 'rename': {
      const from = requireString(body.oldPath, 'oldPath')
      const to = requireString(body.newPath, 'newPath')
      await fs.mkdir(path.dirname(to), { recursive: true })
      await fs.rename(from, to)
      return sendJson(response, 200, {})
    }
    case 'exists': {
      try {
        await fs.lstat(requireString(body.path, 'path'))
        return sendJson(response, 200, { exists: true })
      } catch {
        return sendJson(response, 200, { exists: false })
      }
    }
    case 'stat': {
      const target = requireString(body.path, 'path')
      const stat = await fs.lstat(target)
      return sendJson(response, 200, {
        info: {
          isDir: stat.isDirectory(),
          isDirectory: stat.isDirectory(),
          isFile: stat.isFile(),
          isSymlink: stat.isSymbolicLink(),
          size: stat.size,
          mtime: stat.mtimeMs,
          atime: stat.atimeMs,
          ctime: stat.ctimeMs,
        },
      })
    }
    case 'readDir': {
      const directory = requireString(body.path, 'path')
      const foldersOnly = body.foldersOnly === true
      let names
      try {
        names = foldersOnly
          ? (await fs.readdir(directory, { withFileTypes: true }))
            .filter(entry => entry.isDirectory() || entry.isSymbolicLink()).map(entry => entry.name)
          : await fs.readdir(directory)
      } catch (error) {
        // 目录不存在：当成「这里还没有东西」，不要给前端一个 500。
        // （前端适配层会把 missing 翻译成异常，界面提示照旧，但控制台不再报错。）
        if (error && error.code === 'ENOENT') return sendJson(response, 200, { entries: [], missing: true })
        throw error
      }
      const entries = []
      // Bound outstanding I/O even on slow drives. Preserve enumeration order and symlink semantics.
      for (let i = 0; i < names.length; i += 16) {
        const batch = await Promise.all(names.slice(i, i + 16).map(name =>
          directoryEntry(path.join(directory, name), name).catch(() => null)))
        for (const entry of batch) {
          if (entry && (!foldersOnly || entry.isDirectory)) entries.push(entry)
        }
      }
      return sendJson(response, 200, { entries })
    }
    case 'mkdir': {
      await fs.mkdir(requireString(body.path, 'path'), { recursive: true })
      return sendJson(response, 200, {})
    }
    case 'createLibrary': {
      // 只有用户明确点了「在这里新建资料库」才会走到这里。
      createLibrarySkeleton()
      return sendJson(response, 200, { libraryRoot, created: true })
    }
    case 'roots': {
      const roots = []
      if (process.platform === 'win32') {
        const drives = Array.from('ABCDEFGHIJKLMNOPQRSTUVWXYZ', letter => letter + ':\\')
        const available = await Promise.all(drives.map(drive => fs.access(drive).then(() => true, () => false)))
        roots.push(...drives.filter((_, i) => available[i]))
      } else {
        roots.push('/')
      }
      return sendJson(response, 200, { roots })
    }
    case 'importDropped': {
      const name = requireString(body.name, 'name')
      const bytes = Buffer.from(String(body.base64 ?? ''), 'base64')
      const target = path.join(appStorageRoot(), 'cache', 'staged', `${Date.now()}-${path.basename(name)}`)
      await fs.mkdir(path.dirname(target), { recursive: true })
      await fs.writeFile(target, bytes)
      return sendJson(response, 200, { path: target })
    }
    default:
      return sendError(response, 400, `未知的文件系统操作：${op}`)
  }
}

/* ------------------------------------------------------------------ *
 * 与桌面版同名的命令
 * ------------------------------------------------------------------ */

async function handleInvoke(request, response, body) {
  const command = requireString(body.command, 'command')
  const args = body.args && typeof body.args === 'object' ? body.args : {}
  switch (command) {
    case 'git_inspect':
    case 'git_initialize':
    case 'git_status':
    case 'git_stage':
    case 'git_stage_all':
    case 'git_unstage':
    case 'git_unstage_all':
    case 'git_discard':
    case 'git_commit':
    case 'git_history':
    case 'git_file_history':
    case 'git_read_file_at_revision':
    case 'git_materialize_revision':
    case 'git_merge':
    case 'git_release_revision_snapshot':
    case 'git_reset':
    case 'git_revert':
    case 'git_cleanup_state':
    case 'git_restore_path': {
      const result = await runGitCommand(command, args)
      return sendJson(response, 200, { ok: true, value: result })
    }
    case 'trash_path':
      await trashPath(requireString(args.path, 'path'))
      return sendJson(response, 200, { ok: true, value: null })
    case 'reveal_path':
      await revealPath(requireString(args.path, 'path'))
      return sendJson(response, 200, { ok: true, value: null })
    case 'open_path':
      await openPath(requireString(args.path, 'path'))
      return sendJson(response, 200, { ok: true, value: null })
    case 'watch_directory': {
      const id = watchDirectory(requireString(args.path, 'path'))
      return sendJson(response, 200, { ok: true, value: id })
    }
    case 'stop_watching':
      stopWatching(requireString(args.id, 'id'))
      return sendJson(response, 200, { ok: true, value: null })
    case 'measure_directories_bytes':
      return sendJson(response, 200, { ok: true, value: await measureDirectories(args.directories ?? []) })
    case 'list_system_fonts':
      return sendJson(response, 200, { ok: true, value: await listSystemFonts() })
    case 'list_system_font_families':
      return sendJson(response, 200, { ok: true, value: await listSystemFontFamilies() })
    case 'take_external_open_requests': {
      const paths = pendingExternalOpens.splice(0, pendingExternalOpens.length)
      console.log(`[external-open] 取走 ${paths.length} 条：${JSON.stringify(paths)}`)
      return sendJson(response, 200, { ok: true, value: paths })
    }
    case 'download_network_resource': {
      const url = requireString(args.url, 'url')
      const destination = requireString(args.destinationPath, 'destinationPath')
      const cacheRoot = requireString(args.cacheRoot, 'cacheRoot')
      // 下载只能落进缓存根里面：否则一个项目里的远程地址就能写到任意位置。
      if (!isInside(path.resolve(cacheRoot), path.resolve(destination))) {
        throw new Error('下载目标必须位于缓存目录内')
      }
      const response2 = await fetch(url)
      if (!response2.ok) throw new Error(`下载失败：HTTP ${response2.status}`)
      const bytes = Buffer.from(await response2.arrayBuffer())
      await fs.mkdir(path.dirname(destination), { recursive: true })
      await fs.writeFile(destination, bytes)
      const contentType = response2.headers.get('content-type')
      return sendJson(response, 200, {
        ok: true,
        value: { contentType: contentType ?? null, receivedBytes: bytes.length },
      })
    }
    case 'read_resource_package': {
      const inspection = await readPackage(requireString(args.request?.sourcePath, 'sourcePath'))
      return sendJson(response, 200, { ok: true, value: inspection })
    }
    case 'read_resource_package_cover': {
      const bytes = await readPackageCover(requireString(args.request?.sourcePath, 'sourcePath'))
      return sendJson(response, 200, { ok: true, value: bytes.toString('base64'), binary: true })
    }
    case 'unpack_resource_package': {
      const result = await unpackPackage(args.request ?? {})
      return sendJson(response, 200, { ok: true, value: result })
    }
    case 'mark_resource_packages_used':
      await markPackagesUsed(args.snapshotsRoot, args.fingerprints ?? [])
      return sendJson(response, 200, { ok: true, value: null })
    case 'recover_resource_package_cache':
      await recoverPackageCache(args.snapshotsRoot, Number(args.maxBytes ?? 0))
      return sendJson(response, 200, { ok: true, value: null })
    case 'build_resource_package': {
      const result = await buildPackage(args.request ?? {}, (done, total) => {
        emit('resource-package-build-progress', { done, total })
      })
      return sendJson(response, 200, { ok: true, value: result })
    }
    default:
      return sendError(response, 404, `未实现的命令：${command}`)
  }
}

/* ------------------------------------------------------------------ *
 * 静态资源与本地文件直读
 * ------------------------------------------------------------------ */

/**
 * 把 `?open=` 里的路径变成应用能直接打开的目标。
 *
 * - 指向文件（.ocdocument / .ocpack / .octemplate …）：原样交给前端，由它分派。
 * - 指向项目文件夹：改写成 `<项目>/.opencard/project.json`，前端据此打开该��目。
 * - 路径不存在：忽略，不给应用塞一个打不开的目标。
 */
async function resolveOpenTarget(rawPath) {
  const candidate = path.resolve(String(rawPath).trim())
  try {
    const stat = await fs.stat(candidate)
    if (stat.isDirectory()) {
      const profile = path.join(candidate, '.opencard', 'project.json')
      try {
        await fs.stat(profile)
      } catch {
        return null
      }
      return profile.replace(/\\/g, '/')
    }
    return candidate.replace(/\\/g, '/')
  } catch (error) {
    console.log(`[external-open] 路径不可访问：${candidate}（${error && error.message ? error.message : error}）`)
    return null
  }
}

async function serveStatic(response, urlPath) {
  const relative = urlPath === '/' ? 'index.html' : urlPath.replace(/^\/+/, '')
  const target = path.resolve(distRoot, relative)
  if (!target.startsWith(path.resolve(distRoot))) return sendError(response, 403, '非法路径')
  try {
    const stat = await fs.stat(target)
    if (stat.isDirectory()) throw new Error('directory')
    const bytes = await fs.readFile(target)
    response.writeHead(200, {
      'content-type': mimeType(target),
      'content-length': bytes.length,
      'cache-control': relative === 'index.html' ? 'no-store' : 'public, max-age=3600',
    })
    response.end(bytes)
  } catch {
    // 单页应用：其余路径一律回 index.html。
    try {
      const bytes = await fs.readFile(path.join(distRoot, 'index.html'))
      response.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' })
      response.end(bytes)
    } catch {
      sendError(response, 404, '前端尚未构建：请先运行 build.ps1')
    }
  }
}

async function serveAsset(response, encoded) {
  let target
  try {
    target = Buffer.from(encoded, 'base64url').toString('utf8')
  } catch {
    return sendError(response, 400, '非法资源路径')
  }
  try {
    const bytes = await fs.readFile(target)
    response.writeHead(200, {
      'content-type': mimeType(target),
      'content-length': bytes.length,
      'cache-control': 'no-cache',
    })
    response.end(bytes)
  } catch (error) {
    sendError(response, 404, `文件不存在：${target}`)
  }
}

/* ------------------------------------------------------------------ *
 * 事件流
 * ------------------------------------------------------------------ */

function serveEvents(request, response) {
  response.writeHead(200, {
    'content-type': 'text/event-stream; charset=utf-8',
    'cache-control': 'no-cache',
    connection: 'keep-alive',
  })
  response.write(': connected\n\n')
  const unsubscribe = addEventListener((event, payload) => {
    response.write(`event: ${event}\ndata: ${JSON.stringify(payload ?? null)}\n\n`)
  })
  const heartbeat = setInterval(() => { response.write(': ping\n\n') }, 25000)
  request.on('close', () => {
    clearInterval(heartbeat)
    unsubscribe()
  })
}

/* ------------------------------------------------------------------ *
 * 请求入口
 * ------------------------------------------------------------------ */

const server = http.createServer(async (request, response) => {
  try {
    const host = request.headers.host
    const allowed = [HOST, '127.0.0.1', 'localhost'].map(name => name + ':' + PORT)
    const origin = request.headers.origin
    if (!(allowed.includes(host) || (process.env.OPENCARD_WEB_DEV === '1' && ['localhost:5173', '127.0.0.1:5173'].includes(host))) || (origin && !allowed.some(name => origin === 'http://' + name) &&
        !(process.env.OPENCARD_WEB_DEV === '1' && /^http:\/\/(localhost|127\.0\.0\.1):5173$/.test(origin)))) {
      return sendError(response, 403, '请从本机 OpenCard 窗口访问')
    }
    const url = new URL(request.url || '/', 'http://' + host)
    const urlPath = decodeURIComponent(url.pathname)
    if (urlPath === '/api/env') {
      return sendJson(response, 200, {
        homeDir: homeDirectory(),
        appStorageRoot: appStorageRoot(),
        resourcesRoot: resourcesRoot,
        platform: process.platform,
        version: '0.6.1-portable',
        projectRoot: projectRoot(),
        // 便携版：前端要把 homeDir 指到资料库，软件存储才会落在包内。
        portable: isPortableLayout,
        libraryRoot,
        // 便携版：资料库被整体移走时为 true，前端据此提示「资料库不在」并禁止写入。
        libraryMissing: libraryIsMissing(),
      })
    }
    if (urlPath === '/api/events') return serveEvents(request, response)
    if (urlPath.startsWith('/api/asset/')) return serveAsset(response, urlPath.slice('/api/asset/'.length))
    if (urlPath === '/api/fs' && request.method === 'POST') {
      return await handleFs(request, response, await readJsonBody(request))
    }
    if (urlPath === '/api/invoke' && request.method === 'POST') {
      return await handleInvoke(request, response, await readJsonBody(request))
    }
    if (urlPath.startsWith('/api/')) return sendError(response, 404, `未知接口：${urlPath}`)

    // `?open=<绝对路径>`：浏览器版的"用应用打开这个文件"入口。
    // 排队后立刻把地址改写成不带参数的版本，这样刷新页面不会重复打开。
    const requestedOpen = url.searchParams.get('open')
    if (requestedOpen) {
      const resolved = await resolveOpenTarget(requestedOpen)
      if (resolved) {
        // 只排队、不广播：广播会让已经打开着的其它标签页抢先取走请求，
        // 结果是打开 ?open= 的那个标签页反而什么都没打开。
        pendingExternalOpens.push(resolved)
        console.log(`[external-open] 已排队：${resolved}`)
      } else {
        console.log(`[external-open] 忽略打不开的路径：${requestedOpen}`)
      }
      url.searchParams.delete('open')
      const redirect = url.pathname + (url.searchParams.toString() ? `?${url.searchParams}` : '')
      response.writeHead(302, { location: redirect })
      return response.end()
    }
    return await serveStatic(response, urlPath)
  } catch (error) {
    return sendError(response, 500, error && error.message ? error.message : String(error))
  }
})

// 数据目录先建好：便携版把它放在包内，首次启动就能直接写。
// 例外：便携版的资料库被整体移走时不要重建它——
// 重建出来的空目录会掩盖"资料库不在了"这件事，用户反而找不到自己的数据。
if (!(isPortableLayout && !fsSync.existsSync(libraryRoot))) {
  await fs.mkdir(appStorageRoot(), { recursive: true }).catch(() => undefined)
}

server.on('error', error => {
  if (error && error.code === 'EADDRINUSE') {
    console.error(`端口 ${PORT} 已被占用。请先关掉占用它的程序，或改用别的端口启动：set OPENCARD_WEB_PORT=其它端口`)
  } else {
    console.error('服务端启动失败：', error && error.message ? error.message : error)
  }
  process.exitCode = 1
})

server.listen(PORT, HOST, () => {
  if (process.env.OPENCARD_LAUNCH && !process.env.OPENCARD_WEB_NO_BROWSER) {
    const url = 'http://127.0.0.1:' + PORT
    const [cmd, args] = process.platform === 'win32' ? ['rundll32.exe', ['url.dll,FileProtocolHandler', url]]
      : process.platform === 'darwin' ? ['open', [url]] : ['xdg-open', [url]]
    const browser = spawn(cmd, args, { detached: true, stdio: 'ignore', windowsHide: true })
    browser.on('error', () => console.warn('请手动打开 ' + url))
    browser.unref()
  }
  console.log(`OpenCard Web 版已启动：http://${HOST}:${PORT}`)
  console.log(`  前端目录：${distRoot}`)
  console.log(`  资料库：${libraryRoot}`)
  if (projectRoot()) console.log('  项目目录：' + projectRoot())
  console.log(`  软件存储：${appStorageRoot()}`)
  if (isPortableLayout && !fsSync.existsSync(libraryRoot)) {
    console.log('  [提示] 没有找到资料库目录：' + libraryRoot)
    console.log('  [提示] 应用将以空资料库启动，不会去别处找你的旧数据。')
  }
})

export { server }
