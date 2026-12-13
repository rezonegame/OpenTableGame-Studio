/**
 * 模块说明：
 * - OpenCard 本地 Web 版的 Git 模块：用纯 Node（零第三方依赖）实现桌面版 Rust `git_service.rs` 的本地版本控制能力。
 * - 底层调用系统自带的 git 命令行（`child_process.execFile` + 数组参数，不拼命令字符串），
 *   不引入 libgit2，也不引入任何 npm 包；结果结构与前端 `git.types.ts` 完全对齐。
 * 职责边界：
 * - 对外只暴露 `runGitCommand(command, args)` 一个入口，返回统一信封
 *   （ok / value / error / retryable / authenticationRequired / conflicted / continuable / abortable）。
 *   任何失败都折进信封返回，绝不抛异常。
 * - 只做版本库操作与结果整形：不弹提示、不刷新界面，调用方拿信封自己决定文案与后续动作。
 * - 不覆盖远端（fetch / push / clone）与分支标签管理：这一版只做项目内的本地历史操作。
 * - 路径安全：projectRoot 必须是绝对路径且存在；请求里的相对路径解析后必须仍在 projectRoot 之内，
 *   否则返回 path-outside-project（挡住 `../` 逃逸）。
 */
import { execFile } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { mkdir, rm, stat, writeFile } from 'node:fs/promises'

import { libraryIsMissing, LIBRARY_MISSING_MESSAGE } from './env.mjs'
import path from 'node:path'
import { promisify } from 'node:util'

import { appStorageRoot } from './env.mjs'

const execFileAsync = promisify(execFile)

/**
 * 找不到系统 git 时的统一提示。
 *
 * 便携版不自带 Git（包体小、跨机器不冲突），所以没装 Git 的机器上版本控制不可用；
 * 这里给一句人话，直接显示在「协作/版本控制」面板里。
 */
export const GIT_MISSING_MESSAGE = '未检测到系统 git，版本控制功能不可用。便携版不自带 Git：请在系统里安装 Git for Windows（https://git-scm.com/download/win）后重新打开本应用；其余功能不受影响。'

/** 单条 git 命令的超时时间（毫秒）。本地操作跑不满，异常时早失败早返回。 */
const GIT_TIMEOUT_MS = 60_000
/** git 输出缓冲区上限：历史日志可能很大，Node 默认的 1MB 不够用。 */
const GIT_MAX_BUFFER = 64 * 1024 * 1024
/** 快照根目录：所有 revision 快照都落在这里，释放时只允许删这个目录下面的东西。 */
const SNAPSHOT_ROOT = path.join(appStorageRoot(), 'cache', 'snapshots')
/** 提交元数据的日志格式：字段用 \x1f 分隔，提交之间用 \x1e 分隔。 */
const LOG_FORMAT = '%H%x1f%h%x1f%s%x1f%B%x1f%an%x1f%ae%x1f%at%x1f%P%x1e'
/** 允许出现的错误种类，与前端 `GitErrorKind` 一一对应。 */
const ERROR_KINDS = new Set([
  'not-initialized',
  'already-initialized',
  'invalid-project-root',
  'path-outside-project',
  'not-found',
  'already-exists',
  'authentication-required',
  'conflict',
  'locked',
  'invalid-input',
  'non-fast-forward',
  'network',
  'git',
  'io',
])

/**
 * 模块内部用的失败信号：带上错误种类，最后统一折进信封。
 */
class GitFailure extends Error {
  constructor(kind, message) {
    super(message)
    this.name = 'GitFailure'
    this.kind = kind
  }
}

/**
 * 抛出一个带种类的失败。
 * @param {string} kind 错误种类
 * @param {string} message 错误描述
 * @returns {never}
 */
function fail(kind, message) {
  throw new GitFailure(kind, message)
}

/**
 * 成功信封。冲突类操作（merge / revert）会带 conflicted 标记，前端据此决定要不要显示"继续/中止"。
 * @param {any} value 业务返回值
 * @param {{ conflicted?: boolean }} [options] 额外标记
 * @returns {any} 统一信封
 */
function okEnvelope(value, options = {}) {
  const conflicted = Boolean(options.conflicted)
  return {
    ok: true,
    value: value === undefined ? null : value,
    error: null,
    retryable: false,
    authenticationRequired: false,
    conflicted,
    continuable: conflicted,
    abortable: conflicted,
  }
}

/**
 * 失败信封。retryable / authenticationRequired 由种类推出，与桌面版 Rust 的规则一致。
 * @param {string} kind 错误种类
 * @param {string} message 错误描述
 * @returns {any} 统一信封
 */
function failEnvelope(kind, message, code) {
  const safeKind = ERROR_KINDS.has(kind) ? kind : 'git'
  const retryable = safeKind === 'locked' || safeKind === 'network'
  const authenticationRequired = safeKind === 'authentication-required'
  const conflicted = safeKind === 'conflict'
  return {
    ok: false,
    value: null,
    // code 是给界面用的额外标记（例如「系统没装 git」），前端据此给出明确提示。
    error: { kind: safeKind, message: String(message ?? ''), retryable, authenticationRequired, ...(code ? { code } : {}) },
    retryable,
    authenticationRequired,
    conflicted,
    continuable: conflicted,
    abortable: conflicted,
  }
}

/**
 * 调用 git 命令行。永不抛异常，失败时把 stdout / stderr 一起带回来给上层分类。
 * @param {string} cwd 工作目录
 * @param {string[]} args 参数数组
 * @param {{ encoding?: 'utf8' | 'buffer' }} [options] 输出编码；二进制内容用 buffer
 * @returns {Promise<any>} 执行结果
 */
async function execGit(cwd, args, options = {}) {
  const encoding = options.encoding ?? 'utf8'
  try {
    const { stdout, stderr } = await execFileAsync('git', args, {
      cwd,
      encoding,
      timeout: GIT_TIMEOUT_MS,
      maxBuffer: GIT_MAX_BUFFER,
      windowsHide: true,
      env: { ...process.env, GIT_TERMINAL_PROMPT: '0' },
    })
    return { ok: true, stdout, stderr: String(stderr ?? '') }
  } catch (error) {
    // ENOENT = 机器上根本没有 git 可执行文件（便携版常见情况）。
    const missing = String(error?.code ?? '') === 'ENOENT'
    return {
      ok: false,
      stdout: error?.stdout ?? '',
      stderr: String(error?.stderr ?? ''),
      code: error?.code,
      killed: Boolean(error?.killed),
      message: missing ? GIT_MISSING_MESSAGE : String(error?.message ?? ''),
      gitMissing: missing,
    }
  }
}

/**
 * 把 git 自己的报错翻译成模块的错误种类。
 * @param {any} result execGit 的失败结果
 * @param {string} [fallbackKind] 兜底种类
 * @returns {{ kind: string, message: string }} 种类与描述
 */
function classifyGitFailure(result, fallbackKind = 'git') {
  // 系统没装 git：所有 git 命令都会以 ENOENT 失败，统一给一句人话。
  if (result?.gitMissing || String(result?.code ?? '') === 'ENOENT') {
    return { kind: 'git', message: GIT_MISSING_MESSAGE }
  }
  // git 有时把说明打在 stdout（比如 "nothing to commit"），有时打在 stderr，
  // 分类时两边一起看，别漏掉。
  const stderr = String(result?.stderr ?? '').trim()
  const stdout = String(result?.stdout ?? '').trim()
  const message = stderr || stdout || String(result?.message ?? 'git command failed')
  if (result?.killed) return { kind: 'locked', message: `git 命令超时：${message}` }
  const text = `${message}\n${stdout}`.toLowerCase()
  if (text.includes('not a git repository')) return { kind: 'not-initialized', message }
  if (/authentication failed|could not read username|permission denied \(publickey\)|terminal prompts disabled|askpass/.test(text)) {
    return { kind: 'authentication-required', message }
  }
  if (/index\.lock|unable to create .*lock|file exists/.test(text)) return { kind: 'locked', message }
  if (/not possible to fast-forward|non-fast-forward|rejected|fetch first/.test(text)) {
    return { kind: 'non-fast-forward', message }
  }
  if (/conflict|would be overwritten|local changes|please commit your changes|stash them/.test(text)) {
    return { kind: 'conflict', message }
  }
  if (/unknown revision|bad revision|not a valid object name|does not exist in|no such ref|ambiguous argument|unknown revision or path/.test(text)) {
    return { kind: 'not-found', message }
  }
  if (/did not match any files/.test(text)) return { kind: 'not-found', message }
  if (/ignored by one of your .gitignore|pathspec|did not match any file\(s\) known to git/.test(text)) {
    return { kind: 'invalid-input', message }
  }
  if (/already exists/.test(text)) return { kind: 'already-exists', message }
  if (/could not resolve host|connection|network|unable to access|could not read from remote/.test(text)) {
    return { kind: 'network', message }
  }
  if (/nothing to commit|no changes added/.test(text)) return { kind: 'invalid-input', message }
  if (/please tell me who you are|unable to auto-detect email/.test(text)) return { kind: 'invalid-input', message }
  return { kind: fallbackKind, message }
}

/**
 * 把路径转成统一的正斜杠形式，前端拿到的路径可以直接拼 URL。
 * @param {string} value 原始路径
 * @returns {string} 正斜杠路径
 */
function toDisplayPath(value) {
  return String(value).replace(/\\/g, '/')
}

/**
 * 校验并规范化项目根目录。
 * @param {string} rawRoot 原始根目录
 * @returns {Promise<string>} 解析后的绝对路径
 */
async function resolveProjectRoot(rawRoot) {
  if (typeof rawRoot !== 'string' || rawRoot.trim() === '') {
    fail('invalid-project-root', 'Project root is required')
  }
  const trimmed = rawRoot.trim()
  if (!path.isAbsolute(trimmed)) {
    fail('invalid-project-root', 'Project root must be an absolute path')
  }
  const resolved = path.resolve(trimmed)
  let info
  try {
    info = await stat(resolved)
  } catch {
    fail('invalid-project-root', 'Project root must be an existing directory')
  }
  if (!info.isDirectory()) {
    fail('invalid-project-root', 'Project root must be an existing directory')
  }
  return resolved
}

/**
 * 判断项目根下是否有 .git 目录（.git 文件是工作树指针，不算一个项目仓库）。
 * @param {string} root 项目根
 * @returns {Promise<boolean>} 是否已初始化
 */
async function hasGitDirectory(root) {
  try {
    const info = await stat(path.join(root, '.git'))
    return info.isDirectory()
  } catch {
    return false
  }
}

/**
 * 校验项目根并要求它已经是一个 git 仓库。
 * @param {string} rawRoot 原始根目录
 * @returns {Promise<string>} 解析后的绝对路径
 */
async function requireRepository(rawRoot) {
  const root = await resolveProjectRoot(rawRoot)
  if (!(await hasGitDirectory(root))) {
    fail('not-initialized', 'The project root does not contain a Git repository')
  }
  return root
}

/**
 * 把请求里的相对路径解析成安全的项目内相对路径。
 * @param {string} root 项目根
 * @param {string} rawPath 原始相对路径
 * @returns {string} 规范化后的相对路径（正斜杠）
 */
function resolveRelativePath(root, rawPath) {
  if (typeof rawPath !== 'string' || rawPath.trim() === '') {
    fail('path-outside-project', 'A non-empty project-relative path is required')
  }
  const normalized = rawPath.trim().replace(/\\/g, '/').replace(/\/+$/, '')
  if (!normalized) {
    fail('path-outside-project', 'A non-empty project-relative path is required')
  }
  if (path.isAbsolute(normalized) || /^[a-zA-Z]:/.test(normalized)) {
    fail('path-outside-project', 'Path must remain inside the project root')
  }
  const absolute = path.resolve(root, normalized)
  const prefix = root.endsWith(path.sep) ? root : `${root}${path.sep}`
  if (absolute !== root && !absolute.startsWith(prefix)) {
    fail('path-outside-project', 'Path must remain inside the project root')
  }
  return normalized
}

/**
 * 校验一组相对路径。
 * @param {string} root 项目根
 * @param {any} rawPaths 原始路径数组
 * @returns {string[]} 规范化后的相对路径
 */
function resolveRelativePaths(root, rawPaths) {
  if (!Array.isArray(rawPaths)) {
    fail('invalid-input', 'paths must be an array of project-relative paths')
  }
  return rawPaths.map((rawPath) => resolveRelativePath(root, rawPath))
}

/**
 * 校验一个修订号（commit id / 分支名 / HEAD 之类的表达式）。
 * @param {any} rawRevision 原始修订号
 * @returns {string} 去掉空白的修订号
 */
function requireRevision(rawRevision) {
  if (typeof rawRevision !== 'string' || rawRevision.trim() === '') {
    fail('invalid-input', 'A revision is required')
  }
  const revision = rawRevision.trim()
  if (revision.startsWith('-')) {
    fail('invalid-input', 'A revision must not look like a command option')
  }
  return revision
}

/**
 * 规范化历史条数：null / 缺省表示不限，正整数表示条数。
 * @param {any} rawLimit 原始 limit
 * @returns {number|null} 条数或 null
 */
function normalizeLimit(rawLimit) {
  if (rawLimit === undefined || rawLimit === null) return null
  const limit = Number(rawLimit)
  if (!Number.isInteger(limit) || limit <= 0) {
    fail('invalid-input', 'limit must be a positive integer')
  }
  return limit
}

/**
 * 解析 porcelain=v1 -z 的状态输出。
 * -z 下路径不带引号，也不会被转义；重命名/复制的原始路径是紧随其后的另一条记录。
 * @param {string|Buffer} output git status 输出
 * @returns {any[]} 状态条目
 */
function parsePorcelainZ(output) {
  const text = typeof output === 'string' ? output : String(output)
  const records = text.split('\0')
  const entries = []
  for (let index = 0; index < records.length; index += 1) {
    const record = records[index]
    if (!record) continue
    const indexStatus = record[0]
    const worktreeStatus = record[1]
    const filePath = record.slice(3)
    if (!filePath) continue
    // 重命名与复制在 -z 下会多带一条原始路径记录，跳过它。
    if (indexStatus === 'R' || indexStatus === 'C' || worktreeStatus === 'R' || worktreeStatus === 'C') {
      index += 1
    }
    entries.push(createStatusEntry(filePath, indexStatus, worktreeStatus))
  }
  return entries
}

/**
 * 把 porcelain 的两列状态翻译成前端的六个布尔标记。
 * @param {string} filePath 文件路径
 * @param {string} indexStatus 索引列状态
 * @param {string} worktreeStatus 工作区列状态
 * @returns {any} 状态条目
 */
function createStatusEntry(filePath, indexStatus, worktreeStatus) {
  const entry = {
    path: toDisplayPath(filePath),
    indexNew: false,
    indexModified: false,
    indexDeleted: false,
    worktreeNew: false,
    worktreeModified: false,
    worktreeDeleted: false,
    conflicted: false,
    ignored: false,
  }
  if (indexStatus === '?' && worktreeStatus === '?') {
    entry.worktreeNew = true
    return entry
  }
  if (indexStatus === '!' && worktreeStatus === '!') {
    entry.ignored = true
    return entry
  }
  if (indexStatus === 'A') entry.indexNew = true
  else if (indexStatus === 'D') entry.indexDeleted = true
  else if (indexStatus === 'M' || indexStatus === 'R' || indexStatus === 'C' || indexStatus === 'T') {
    entry.indexModified = true
  }
  if (worktreeStatus === 'A') entry.worktreeNew = true
  else if (worktreeStatus === 'D') entry.worktreeDeleted = true
  else if (worktreeStatus === 'M' || worktreeStatus === 'R' || worktreeStatus === 'C' || worktreeStatus === 'T') {
    entry.worktreeModified = true
  }
  const unmerged = ['DD', 'AU', 'UD', 'UA', 'DU', 'AA', 'UU']
  if (
    indexStatus === 'U' ||
    worktreeStatus === 'U' ||
    unmerged.includes(`${indexStatus}${worktreeStatus}`)
  ) {
    entry.conflicted = true
  }
  return entry
}

/**
 * 读取仓库状态条目。
 * @param {string} root 项目根
 * @param {boolean} includeIgnored 是否带上被忽略的文件
 * @returns {Promise<any[]>} 状态条目
 */
async function readStatusEntries(root, includeIgnored) {
  const args = ['status', '--porcelain=v1', '-z', '--untracked-files=all']
  if (includeIgnored) args.push('--ignored')
  const result = await execGit(root, args)
  if (!result.ok) {
    const classified = classifyGitFailure(result)
    fail(classified.kind, classified.message)
  }
  return parsePorcelainZ(result.stdout)
}

/**
 * 读取 HEAD 指向的提交号；还没有任何提交时返回 null。
 * @param {string} root 项目根
 * @returns {Promise<string|null>} 提交号
 */
async function readHead(root) {
  const result = await execGit(root, ['rev-parse', '--verify', 'HEAD'])
  if (!result.ok) return null
  const head = String(result.stdout).trim()
  return head || null
}

/**
 * 读取当前分支名；处于分离 HEAD 时返回 null。
 * @param {string} root 项目根
 * @returns {Promise<string|null>} 分支名
 */
async function readCurrentBranch(root) {
  const result = await execGit(root, ['symbolic-ref', '--short', 'HEAD'])
  if (!result.ok) return null
  const branch = String(result.stdout).trim()
  return branch || null
}

/**
 * 判断仓库里是否有某种进行中的操作（合并、拣选、回退、变基）。
 * @param {string} root 项目根
 * @param {string} marker 标记文件名
 * @returns {Promise<boolean>} 是否进行中
 */
async function hasOperationInProgress(root, marker) {
  const result = await execGit(root, ['rev-parse', '--git-dir'])
  if (!result.ok) return false
  const gitDir = String(result.stdout).trim()
  if (!gitDir) return false
  const absolute = path.isAbsolute(gitDir) ? gitDir : path.join(root, gitDir)
  try {
    await fs.access(path.join(absolute, marker))
    return true
  } catch {
    return false
  }
}

/**
 * 生成仓库概览。
 * @param {string} root 项目根
 * @param {any[]} [entries] 已读到的状态条目，省略时自己再读一次
 * @returns {Promise<any>} RepositorySummary
 */
async function buildSummary(root, entries) {
  const statusEntries = entries ?? (await readStatusEntries(root, false))
  const head = await readHead(root)
  const currentBranch = await readCurrentBranch(root)
  const hasConflicts = statusEntries.some((entry) => entry.conflicted)
  const hasChanges = statusEntries.some((entry) => !entry.ignored)
  // state 与桌面版对齐：描述的是"仓库正处在哪种操作中"，不是"有没有改动"
  // （改动看 hasChanges，冲突看 hasConflicts）。
  let state = 'clean'
  if (await hasOperationInProgress(root, 'MERGE_HEAD')) state = 'merge'
  else if (await hasOperationInProgress(root, 'CHERRY_PICK_HEAD')) state = 'cherrypick'
  else if (await hasOperationInProgress(root, 'REVERT_HEAD')) state = 'revert'
  else if (await hasOperationInProgress(root, 'REBASE_HEAD')) state = 'rebase'
  return {
    initialized: true,
    projectRoot: toDisplayPath(root),
    head,
    currentBranch,
    state,
    hasConflicts,
    hasChanges,
  }
}

/**
 * 解析 git log 的输出（字段用 \x1f 分隔，提交之间用 \x1e 分隔）。
 * @param {string|Buffer} output git log 输出
 * @returns {any[]} 提交摘要
 */
function parseCommitRecords(output) {
  const text = typeof output === 'string' ? output : String(output)
  const commits = []
  for (const rawRecord of text.split('\x1e')) {
    const record = rawRecord.replace(/^\n+/, '')
    if (!record.trim()) continue
    const fields = record.split('\x1f')
    if (fields.length < 8) continue
    const [id, shortId, summary, message, authorName, authorEmail, authoredAt, parents] = fields
    const parentIds = parents.trim() ? parents.trim().split(/\s+/) : []
    commits.push({
      id: id.trim(),
      shortId: shortId.trim(),
      summary,
      message,
      authorName,
      authorEmail,
      authoredAtSeconds: Number.parseInt(authoredAt, 10) || 0,
      parentIds,
      changedFiles: [],
    })
  }
  return commits
}

/**
 * 解析 name-status 的一行。
 * @param {string} line 形如 "A\tpath" 的一行
 * @returns {{ path: string, status: string }|null} 改动文件
 */
function parseNameStatusLine(line) {
  const parts = String(line).split('\t')
  if (parts.length < 2) return null
  const code = parts[0].trim().toUpperCase()
  const filePath = String(parts[parts.length - 1] ?? '').trim()
  if (!filePath) return null
  let status = 'modified'
  if (code.startsWith('A')) status = 'added'
  else if (code.startsWith('D')) status = 'deleted'
  return { path: toDisplayPath(filePath), status }
}

/**
 * 读取每个提交改动的文件（一次 git log 拿到全部，合并提交按第一父提交比较）。
 * @param {string} root 项目根
 * @param {string[]} logArgs 遍历参数（limit / start / --follow 等）
 * @returns {Promise<Map<string, any[]>>} 提交号到改动文件列表
 */
async function readChangedFilesMap(root, logArgs) {
  const base = ['log', '--name-status', '--format=%x02%H']
  let result = await execGit(root, [...base, '--diff-merges=first-parent', ...logArgs])
  if (!result.ok && /unknown option|unknown.*diff-merges/i.test(String(result.stderr))) {
    // 旧版本 git 不认识 --diff-merges，退回普通模式（合并提交的改动列表会是空的）。
    result = await execGit(root, [...base, ...logArgs])
  }
  const map = new Map()
  if (!result.ok) return map
  for (const block of String(result.stdout).split('\x02')) {
    const lines = block.split('\n').filter((line) => line.trim() !== '')
    if (lines.length === 0) continue
    const hash = lines[0].trim()
    if (!hash) continue
    const changedFiles = []
    for (const line of lines.slice(1)) {
      const parsed = parseNameStatusLine(line)
      if (parsed) changedFiles.push(parsed)
    }
    map.set(hash, changedFiles)
  }
  return map
}

/**
 * 读取历史。
 * @param {string} root 项目根
 * @param {any} request 请求体
 * @returns {Promise<any[]>} 提交摘要列表
 */
async function readHistory(root, request) {
  const limit = normalizeLimit(request?.limit)
  const start = typeof request?.start === 'string' && request.start.trim() ? request.start.trim() : null
  if (start && start.startsWith('-')) {
    fail('invalid-input', 'start must not look like a command option')
  }
  const logArgs = []
  if (limit) logArgs.push('-n', String(limit))
  if (start) logArgs.push(start)
  const meta = await execGit(root, ['log', `--format=${LOG_FORMAT}`, ...logArgs])
  if (!meta.ok) {
    const classified = classifyGitFailure(meta)
    fail(classified.kind, classified.message)
  }
  const commits = parseCommitRecords(meta.stdout)
  const changedFiles = await readChangedFilesMap(root, logArgs)
  for (const commit of commits) {
    commit.changedFiles = changedFiles.get(commit.id) ?? []
  }
  return commits
}

/**
 * 读取单个文件的历史。
 * @param {string} root 项目根
 * @param {any} request 请求体
 * @returns {Promise<any[]>} 提交摘要列表
 */
async function readFileHistory(root, request) {
  const filePath = resolveRelativePath(root, request?.path)
  const limit = normalizeLimit(request?.limit)
  const logArgs = ['--follow']
  if (limit) logArgs.push('-n', String(limit))
  logArgs.push('--', filePath)
  const meta = await execGit(root, ['log', `--format=${LOG_FORMAT}`, ...logArgs])
  if (!meta.ok) {
    const classified = classifyGitFailure(meta)
    fail(classified.kind, classified.message)
  }
  const commits = parseCommitRecords(meta.stdout)
  const changedFiles = await readChangedFilesMap(root, logArgs)
  for (const commit of commits) {
    commit.changedFiles = changedFiles.get(commit.id) ?? []
  }
  return commits
}

/**
 * 读取冲突文件列表。
 * @param {string} root 项目根
 * @returns {Promise<string[]>} 冲突路径
 */
async function readConflictPaths(root) {
  const result = await execGit(root, ['diff', '--name-only', '--diff-filter=U', '-z'])
  if (!result.ok) return []
  return String(result.stdout)
    .split('\0')
    .filter((item) => item.trim() !== '')
    .map((item) => toDisplayPath(item))
}

/**
 * 把修订号解析成完整的提交号。
 * @param {string} root 项目根
 * @param {string} revision 修订号
 * @returns {Promise<string>} 完整提交号
 */
async function resolveCommitId(root, revision) {
  const result = await execGit(root, ['rev-parse', '--verify', `${revision}^{commit}`])
  if (!result.ok) {
    const classified = classifyGitFailure(result)
    fail(classified.kind, classified.message)
  }
  const id = String(result.stdout).trim()
  if (!id) fail('not-found', `Unknown revision: ${revision}`)
  return id
}

/**
 * 读一个提交摘要（含改动文件列表）。
 * @param {string} root 项目根
 * @param {string} commitId 提交号
 * @returns {Promise<any>} 提交摘要
 */
async function readCommitSummary(root, commitId) {
  const meta = await execGit(root, ['log', '-1', `--format=${LOG_FORMAT}`, commitId])
  if (!meta.ok) {
    const classified = classifyGitFailure(meta)
    fail(classified.kind, classified.message)
  }
  const [commit] = parseCommitRecords(meta.stdout)
  if (!commit) fail('not-found', `Unknown revision: ${commitId}`)
  const shown = await execGit(root, ['show', '--name-status', '--format=', commitId])
  if (shown.ok) {
    commit.changedFiles = String(shown.stdout)
      .split('\n')
      .filter((line) => line.trim() !== '')
      .map((line) => parseNameStatusLine(line))
      .filter(Boolean)
  }
  return commit
}

/**
 * 构造操作状态（merge / revert 这类可能停在冲突上的操作）。
 * @param {string} root 项目根
 * @param {string} operation 操作名
 * @param {string[]} conflicts 冲突文件
 * @returns {Promise<any>} OperationState
 */
async function buildOperationState(root, operation, conflicts) {
  const entries = await readStatusEntries(root, false)
  const repository = await buildSummary(root, entries)
  return { repository, operation, conflicts }
}

/**
 * git_inspect：查看仓库概览（未初始化时也返回，只标 initialized=false）。
 * @param {any} args 参数
 * @returns {Promise<any>} 信封
 */
async function gitInspect(args) {
  const root = await resolveProjectRoot(args.projectRoot)
  if (!(await hasGitDirectory(root))) {
    return okEnvelope({
      initialized: false,
      projectRoot: toDisplayPath(root),
      head: null,
      currentBranch: null,
      state: 'none',
      hasConflicts: false,
      hasChanges: false,
    })
  }
  return okEnvelope(await buildSummary(root))
}

/**
 * git_initialize：在项目根建仓，并把身份写进这个仓库自己的配置（不动全局配置）。
 * @param {any} args 参数
 * @returns {Promise<any>} 信封
 */
async function gitInitialize(args) {
  const root = await resolveProjectRoot(args.projectRoot)
  // 桌面版前端把身份放在 identity 里，Web 版统一放在 request 里，两个都收。
  const request = args.request ?? args.identity ?? {}
  const name = typeof request.name === 'string' ? request.name.trim() : ''
  const email = typeof request.email === 'string' ? request.email.trim() : ''
  if (!name || !email) {
    fail('invalid-input', 'Commit author name and email are required')
  }
  if (await hasGitDirectory(root)) {
    fail('already-initialized', 'The project root already contains a Git repository')
  }
  const init = await execGit(root, ['init'])
  if (!init.ok) {
    const classified = classifyGitFailure(init)
    fail(classified.kind, classified.message)
  }
  for (const [key, value] of [['user.name', name], ['user.email', email]]) {
    const configured = await execGit(root, ['config', key, value])
    if (!configured.ok) {
      const classified = classifyGitFailure(configured)
      fail(classified.kind, classified.message)
    }
  }
  // 关掉换行符转换：工作区里的文件要和提交进去的字节完全一致。
  // git 命令行默认跟随全局 core.autocrlf（Windows 上通常是 true），
  // 检出时会把 LF 转成 CRLF；桌面版 libgit2 不做这个转换，两边的行为必须一样。
  await execGit(root, ['config', 'core.autocrlf', 'false'])
  return okEnvelope(await buildSummary(root))
}

/**
 * git_status：读取更改列表（与桌面版一致，不含被 .gitignore 忽略的文件）。
 * @param {any} args 参数
 * @returns {Promise<any>} 信封
 */
async function gitStatus(args) {
  const root = await requireRepository(args.projectRoot)
  const entries = await readStatusEntries(root, false)
  const repository = await buildSummary(root, entries)
  return okEnvelope({ repository, entries })
}

/**
 * git_stage：暂存指定路径。
 * @param {any} args 参数
 * @returns {Promise<any>} 信封
 */
async function gitStage(args) {
  const root = await requireRepository(args.projectRoot)
  const paths = resolveRelativePaths(root, args.request?.paths)
  if (paths.length > 0) {
    const result = await execGit(root, ['add', '--', ...paths])
    if (!result.ok) {
      const classified = classifyGitFailure(result)
      fail(classified.kind, classified.message)
    }
  }
  return okEnvelope(await buildSummary(root))
}

/**
 * git_stage_all：暂存全部改动。
 * @param {any} args 参数
 * @returns {Promise<any>} 信封
 */
async function gitStageAll(args) {
  const root = await requireRepository(args.projectRoot)
  const result = await execGit(root, ['add', '-A'])
  if (!result.ok) {
    const classified = classifyGitFailure(result)
    fail(classified.kind, classified.message)
  }
  return okEnvelope(await buildSummary(root))
}

/**
 * git_unstage：把指定路径从索引里撤出来（不动工作区）。
 * @param {any} args 参数
 * @returns {Promise<any>} 信封
 */
async function gitUnstage(args) {
  const root = await requireRepository(args.projectRoot)
  const paths = resolveRelativePaths(root, args.request?.paths)
  if (paths.length > 0) {
    let result = await execGit(root, ['restore', '--staged', '--', ...paths])
    if (!result.ok && /could not resolve '?head'?|unknown revision|ambiguous argument '?head'?/i.test(`${result.stderr}\n${result.stdout}`)) {
      // 仓库还没有任何提交时 HEAD 不存在，改用从索引里删掉的方式。
      result = await execGit(root, ['rm', '--cached', '-f', '--quiet', '--', ...paths])
    }
    if (!result.ok) {
      const classified = classifyGitFailure(result)
      fail(classified.kind, classified.message)
    }
  }
  return okEnvelope(await buildSummary(root))
}

/**
 * git_unstage_all：把整个索引退回 HEAD（混合模式）。
 * @param {any} args 参数
 * @returns {Promise<any>} 信封
 */
async function gitUnstageAll(args) {
  const root = await requireRepository(args.projectRoot)
  let result = await execGit(root, ['reset'])
  if (!result.ok && /could not resolve '?head'?|ambiguous argument '?head'?|unknown revision/i.test(`${result.stderr}\n${result.stdout}`)) {
    // 空仓库没有 HEAD，直接清空索引。
    result = await execGit(root, ['rm', '-r', '--cached', '-f', '--quiet', '--ignore-unmatch', '--', '.'])
  }
  if (!result.ok) {
    const classified = classifyGitFailure(result)
    fail(classified.kind, classified.message)
  }
  return okEnvelope(await buildSummary(root))
}

/**
 * git_discard：丢弃改动。
 * - 已跟踪的路径：索引与工作区一起回到 HEAD（与桌面版、前端"索引与工作区一起回到 HEAD"的约定一致）。
 * - 只在索引里（已暂存的新增）：退出索引，文件仍留在磁盘上。
 * - 完全未跟踪的路径：直接从磁盘删除。
 * @param {any} args 参数
 * @returns {Promise<any>} 信封
 */
async function gitDiscard(args) {
  const root = await requireRepository(args.projectRoot)
  const paths = resolveRelativePaths(root, args.request?.paths)
  if (paths.length === 0) {
    return okEnvelope(await buildSummary(root))
  }
  const entries = await readStatusEntries(root, false)
  const byPath = new Map(entries.map((entry) => [entry.path, entry]))
  const tracked = []
  const stagedOnly = []
  const untracked = []
  for (const filePath of paths) {
    const entry = byPath.get(filePath)
    if (entry && entry.worktreeNew && !entry.indexNew) untracked.push(filePath)
    else if (entry && entry.indexNew) stagedOnly.push(filePath)
    else tracked.push(filePath)
  }
  for (const filePath of untracked) {
    await rm(path.resolve(root, filePath), { recursive: true, force: true })
  }
  if (tracked.length > 0) {
    const result = await execGit(root, ['restore', '--source=HEAD', '--staged', '--worktree', '--', ...tracked])
    if (!result.ok) {
      const classified = classifyGitFailure(result)
      fail(classified.kind, classified.message)
    }
  }
  if (stagedOnly.length > 0) {
    let result = await execGit(root, ['restore', '--staged', '--', ...stagedOnly])
    if (!result.ok) {
      result = await execGit(root, ['rm', '--cached', '-f', '--quiet', '--', ...stagedOnly])
    }
    if (!result.ok) {
      const classified = classifyGitFailure(result)
      fail(classified.kind, classified.message)
    }
  }
  return okEnvelope(await buildSummary(root))
}

/**
 * git_commit：提交已暂存的改动。
 * @param {any} args 参数
 * @returns {Promise<any>} 信封
 */
async function gitCommit(args) {
  const root = await requireRepository(args.projectRoot)
  const message = typeof args.request?.message === 'string' ? args.request.message.trim() : ''
  if (!message) {
    fail('invalid-input', 'Commit message is required')
  }
  const result = await execGit(root, ['commit', '-m', message])
  if (!result.ok) {
    const classified = classifyGitFailure(result)
    fail(classified.kind, classified.message)
  }
  const head = await readHead(root)
  if (!head) fail('git', 'The commit could not be read back')
  return okEnvelope(await readCommitSummary(root, head))
}

/**
 * git_history：读取提交历史。
 * @param {any} args 参数
 * @returns {Promise<any>} 信封
 */
async function gitHistory(args) {
  const root = await requireRepository(args.projectRoot)
  return okEnvelope(await readHistory(root, args.request ?? {}))
}

/**
 * git_file_history：读取单个文件的历史。
 * @param {any} args 参数
 * @returns {Promise<any>} 信封
 */
async function gitFileHistory(args) {
  const root = await requireRepository(args.projectRoot)
  return okEnvelope(await readFileHistory(root, args.request ?? {}))
}

/**
 * git_read_file_at_revision：读取某个修订号下的文件内容。
 * @param {any} args 参数
 * @returns {Promise<any>} 信封
 */
async function gitReadFileAtRevision(args) {
  const root = await requireRepository(args.projectRoot)
  const revision = requireRevision(args.request?.revision)
  const filePath = resolveRelativePath(root, args.request?.path)
  const result = await execGit(root, ['show', `${revision}:${filePath}`], { encoding: 'buffer' })
  if (!result.ok) {
    const classified = classifyGitFailure(result)
    fail(classified.kind, classified.message)
  }
  const bytes = Buffer.isBuffer(result.stdout) ? result.stdout : Buffer.from(String(result.stdout))
  // 含 0x00 视为二进制：文本形式返回会损坏数据，二进制返回 base64。
  const binary = bytes.includes(0)
  return okEnvelope({
    path: filePath,
    content: binary ? bytes.toString('base64') : bytes.toString('utf8'),
    binary,
  })
}

/**
 * git_materialize_revision：把某个修订号的整棵树导出到临时目录。
 * @param {any} args 参数
 * @returns {Promise<any>} 信封
 */
async function gitMaterializeRevision(args) {
  const root = await requireRepository(args.projectRoot)
  const revision = requireRevision(args.request?.revision)
  const commitId = await resolveCommitId(root, revision)
  const listed = await execGit(root, ['ls-tree', '-r', '-z', commitId])
  if (!listed.ok) {
    const classified = classifyGitFailure(listed)
    fail(classified.kind, classified.message)
  }
  // 快照落在资料库里：资料库缺失时不能建（会把空资料库变出来）。
  if (libraryIsMissing()) {
    fail('io', LIBRARY_MISSING_MESSAGE)
  }
  const destination = path.join(
    SNAPSHOT_ROOT,
    `${commitId.slice(0, 12)}-${randomBytes(6).toString('hex')}`,
  )
  try {
    await mkdir(destination, { recursive: true })
    const records = String(listed.stdout).split('\0').filter((item) => item.trim() !== '')
    for (const record of records) {
      const tabIndex = record.indexOf('\t')
      if (tabIndex < 0) continue
      const meta = record.slice(0, tabIndex).split(' ')
      const filePath = record.slice(tabIndex + 1)
      const mode = meta[0] ?? ''
      const type = meta[1] ?? ''
      // 子模块（commit）与符号链接不进快照。
      if (type !== 'blob' || mode === '160000' || mode === '120000') continue
      const content = await execGit(root, ['show', `${commitId}:${filePath}`], { encoding: 'buffer' })
      if (!content.ok) {
        const classified = classifyGitFailure(content)
        fail(classified.kind, classified.message)
      }
      const bytes = Buffer.isBuffer(content.stdout) ? content.stdout : Buffer.from(String(content.stdout))
      const target = path.join(destination, ...filePath.split('/'))
      await mkdir(path.dirname(target), { recursive: true })
      await writeFile(target, bytes)
    }
  } catch (error) {
    await rm(destination, { recursive: true, force: true }).catch(() => undefined)
    if (error instanceof GitFailure) throw error
    fail('io', String(error?.message ?? error))
  }
  return okEnvelope({ revision: commitId, rootPath: toDisplayPath(destination) })
}

/**
 * git_release_revision_snapshot：删除一个快照目录。
 * @param {any} args 参数（只有 rootPath）
 * @returns {Promise<any>} 信封
 */
async function gitReleaseRevisionSnapshot(args) {
  const rawRootPath = args?.rootPath ?? args?.request?.rootPath
  if (typeof rawRootPath !== 'string' || rawRootPath.trim() === '') {
    fail('invalid-input', 'A snapshot root path is required')
  }
  const resolved = path.resolve(rawRootPath.trim())
  const base = path.resolve(SNAPSHOT_ROOT)
  const prefix = base.endsWith(path.sep) ? base : `${base}${path.sep}`
  if (resolved !== base && !resolved.startsWith(prefix)) {
    fail('invalid-input', 'Snapshot is not owned by this application')
  }
  try {
    await rm(resolved, { recursive: true, force: true })
  } catch (error) {
    fail('io', String(error?.message ?? error))
  }
  return okEnvelope(null)
}

/**
 * git_merge：合并一个修订号。
 * @param {any} args 参数
 * @returns {Promise<any>} 信封
 */
async function gitMerge(args) {
  const root = await requireRepository(args.projectRoot)
  const revision = requireRevision(args.request?.revision)
  const fastForwardOnly = args.request?.fastForwardOnly === true
  const mergeArgs = ['merge']
  if (fastForwardOnly) mergeArgs.push('--ff-only')
  mergeArgs.push(revision)
  const result = await execGit(root, mergeArgs)
  if (!result.ok) {
    // git 把 "CONFLICT (content): Merge conflict in ..." 打在 stdout 上，
    // "Automatic merge failed" 才在 stderr，两边都要看。
    const output = `${String(result.stdout)}\n${String(result.stderr)}`
    if (/conflict/i.test(output)) {
      // 合并停在冲突上：这不算命令失败，交给界面显示冲突并决定继续还是中止。
      const conflicts = await readConflictPaths(root)
      const state = await buildOperationState(root, 'merge', conflicts)
      return okEnvelope(state, { conflicted: state.conflicts.length > 0 })
    }
    const classified = classifyGitFailure(result)
    fail(classified.kind, classified.message)
  }
  const conflicts = await readConflictPaths(root)
  const operation = /already up to date/i.test(String(result.stdout)) ? 'up-to-date' : 'merged'
  const state = await buildOperationState(root, operation, conflicts)
  return okEnvelope(state, { conflicted: state.conflicts.length > 0 })
}

/**
 * git_reset：把仓库退回某个修订号。
 * @param {any} args 参数
 * @returns {Promise<any>} 信封
 */
async function gitReset(args) {
  const root = await requireRepository(args.projectRoot)
  const revision = requireRevision(args.request?.revision)
  const mode = args.request?.mode
  if (mode !== 'soft' && mode !== 'mixed' && mode !== 'hard') {
    fail('invalid-input', 'Reset mode must be soft, mixed or hard')
  }
  const result = await execGit(root, [`reset`, `--${mode}`, revision])
  if (!result.ok) {
    const classified = classifyGitFailure(result)
    fail(classified.kind, classified.message)
  }
  return okEnvelope(await buildSummary(root))
}

/**
 * git_revert：撤销一个提交。
 * @param {any} args 参数
 * @returns {Promise<any>} 信封
 */
async function gitRevert(args) {
  const root = await requireRepository(args.projectRoot)
  const revision = requireRevision(args.request?.revision)
  const result = await execGit(root, ['revert', '--no-edit', revision])
  if (!result.ok) {
    // 冲突信息同样可能落在 stdout 上，两边一起看。
    const output = `${String(result.stdout)}\n${String(result.stderr)}`
    if (/conflict/i.test(output)) {
      const conflicts = await readConflictPaths(root)
      const state = await buildOperationState(root, 'revert', conflicts)
      return okEnvelope(state, { conflicted: state.conflicts.length > 0 })
    }
    const classified = classifyGitFailure(result)
    fail(classified.kind, classified.message)
  }
  const conflicts = await readConflictPaths(root)
  const state = await buildOperationState(root, 'reverted', conflicts)
  return okEnvelope(state, { conflicted: state.conflicts.length > 0 })
}

/**
 * git_cleanup_state：清掉进行中的操作（merge / revert / cherry-pick）。
 * @param {any} args 参数
 * @returns {Promise<any>} 信封
 */
async function gitCleanupState(args) {
  const root = await requireRepository(args.projectRoot)
  for (const cleanupArgs of [['merge', '--abort'], ['revert', '--abort'], ['cherry-pick', '--abort']]) {
    // 三种中止各跑一次，失败的就当没有这种进行中的操作。
    await execGit(root, cleanupArgs)
  }
  return okEnvelope(await buildSummary(root))
}

/**
 * git_restore_path：把单个文件恢复成某个修订号的内容。
 * @param {any} args 参数
 * @returns {Promise<any>} 信封
 */
async function gitRestorePath(args) {
  const root = await requireRepository(args.projectRoot)
  const revision = requireRevision(args.request?.revision)
  const filePath = resolveRelativePath(root, args.request?.path)
  const result = await execGit(root, ['restore', '--source', revision, '--worktree', '--', filePath])
  if (!result.ok) {
    const classified = classifyGitFailure(result)
    fail(classified.kind, classified.message)
  }
  return okEnvelope(await buildSummary(root))
}

/**
 * 命令表：命令名到实现。
 */
const COMMANDS = {
  git_inspect: gitInspect,
  git_initialize: gitInitialize,
  git_status: gitStatus,
  git_stage: gitStage,
  git_stage_all: gitStageAll,
  git_unstage: gitUnstage,
  git_unstage_all: gitUnstageAll,
  git_discard: gitDiscard,
  git_commit: gitCommit,
  git_history: gitHistory,
  git_file_history: gitFileHistory,
  git_read_file_at_revision: gitReadFileAtRevision,
  git_materialize_revision: gitMaterializeRevision,
  git_release_revision_snapshot: gitReleaseRevisionSnapshot,
  git_merge: gitMerge,
  git_reset: gitReset,
  git_revert: gitRevert,
  git_cleanup_state: gitCleanupState,
  git_restore_path: gitRestorePath,
}

/**
 * 执行一条 git 命令。
 * 永远返回统一信封，不抛异常。
 * @param {string} command 命令名
 * @param {{ projectRoot?: string, request?: any, rootPath?: string }} [args] 参数
 * @returns {Promise<any>} 统一信封
 */
export async function runGitCommand(command, args) {
  const handler = COMMANDS[command]
  if (!handler) {
    return failEnvelope('invalid-input', `Unknown git command: ${String(command)}`)
  }
  try {
    return await handler(args ?? {})
  } catch (error) {
    if (error instanceof GitFailure) {
      // 系统没装 git：单独标记，界面据此提示「版本控制不可用」，其余功能照常。
      if (error.message === GIT_MISSING_MESSAGE) {
        return failEnvelope(error.kind, error.message, 'git-missing')
      }
      return failEnvelope(error.kind, error.message)
    }
    const code = String(error?.code ?? '')
    const kind = ['ENOENT', 'EACCES', 'EPERM', 'EISDIR', 'ENOTEMPTY', 'EBUSY', 'EXDEV'].includes(code)
      ? 'io'
      : 'git'
    return failEnvelope(kind, String(error?.message ?? error))
  }
}

export default runGitCommand
