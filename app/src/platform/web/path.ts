/**
 * 路径工具：桌面版来自 Tauri 的 path 插件，Web 版自己拼。
 *
 * 服务端知道真实的用户主目录与内置资源位置，所以这两个值向服务端要，
 * 其余（join / basename）是纯字符串运算。
 */
import { serverEnvironment } from './http'

let windowsPlatform: boolean | null = null

async function isWindows(): Promise<boolean> {
  if (windowsPlatform === null) {
    const environment = await serverEnvironment()
    windowsPlatform = environment.platform === 'win32'
  }
  return windowsPlatform
}

function separatorOf(windows: boolean): string {
  return windows ? '\\' : '/'
}

/**
 * 用户主目录。
 *
 * 便携版里上游用 `homeDir()/.opencard` 当软件存储根（见 shared/storage/appStoragePaths.ts），
 * 所以这里把 homeDir 指到「资料库」目录 —— 存储就落在资料库里面，包外不留个人数据。
 */
export async function homeDir(): Promise<string> {
  const environment = await serverEnvironment()
  if (environment.portable && environment.libraryRoot) return environment.libraryRoot
  return environment.homeDir
}

/** 应用数据目录（与桌面版一致，位于 ~/.opencard）。 */
export async function appDataDir(): Promise<string> {
  return (await serverEnvironment()).appStorageRoot
}

/** 应用本地数据目录（Web 版与数据目录相同）。 */
export async function appLocalDataDir(): Promise<string> {
  return (await serverEnvironment()).appStorageRoot
}

/** 随应用发布的内置资源目录。 */
export async function resourceDir(): Promise<string> {
  return (await serverEnvironment()).resourcesRoot
}

/** 拼接路径。分隔符跟随服务器平台，与桌面版行为一致。 */
export async function join(...parts: string[]): Promise<string> {
  const separator = separatorOf(await isWindows())
  const cleaned = parts.filter(part => typeof part === 'string' && part !== '')
  if (cleaned.length === 0) return ''
  let result = cleaned[0]
  for (const part of cleaned.slice(1)) {
    const left = result.endsWith('\\') || result.endsWith('/') ? result.slice(0, -1) : result
    const right = part.startsWith('\\') || part.startsWith('/') ? part.slice(1) : part
    result = `${left}${separator}${right}`
  }
  return result
}

/** 取文件名（可带扩展名参数去掉后缀）。 */
export async function basename(target: string, extension?: string): Promise<string> {
  const parts = target.replace(/[\\/]+$/, '').split(/[\\/]/)
  const name = parts.length > 0 ? parts[parts.length - 1] : ''
  if (extension && name.toLowerCase().endsWith(extension.toLowerCase())) {
    return name.slice(0, name.length - extension.length)
  }
  return name
}

/** 取所在目录。 */
export async function dirname(target: string): Promise<string> {
  if (/^(?:[a-z]:)?[\\/]$/i.test(target)) return target
  const normalized = target.replace(/[\\/]+$/, '')
  const index = Math.max(normalized.lastIndexOf('\\'), normalized.lastIndexOf('/'))
  if (index === 2 && /^[a-z]:/i.test(normalized)) return normalized.slice(0, 3)
  if (index <= 0) return normalized.slice(0, 1)
  return normalized.slice(0, index)
}

/** 取扩展名（含点）。 */
export async function extname(target: string): Promise<string> {
  const name = await basename(target)
  const dot = name.lastIndexOf('.')
  return dot > 0 ? name.slice(dot) : ''
}

/** 是否绝对路径。 */
export async function isAbsolute(target: string): Promise<boolean> {
  if (await isWindows()) return /^[A-Za-z]:[\\/]/.test(target) || target.startsWith('\\\\')
  return target.startsWith('/')
}

/**
 * 取随应用发布的内置资源（模板、内置资源包）的真实路径。
 *
 * 返回的是磁盘上的绝对路径：前端随后会用文件系统服务去读它，
 * 所以这里给真实路径而不是 URL。
 */
export async function resolveResource(...relativePaths: string[]): Promise<string> {
  const root = (await serverEnvironment()).resourcesRoot
  return await join(root, ...relativePaths)
}
