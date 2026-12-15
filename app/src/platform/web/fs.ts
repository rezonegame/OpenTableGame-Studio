/**
 * 文件系统插件的 Web 等价实现。
 *
 * 桌面版直接调 Tauri 的 fs 插件；Web 版把同样的操作转给本地服务端，
 * 路径语义保持不变（都是本机绝对路径）。
 */
import { decodeBase64, encodeBase64, postJson, serverEnvironment } from './http'

export interface DirEntry {
  name: string
  isDirectory: boolean
  isFile: boolean
  isSymlink: boolean
  size?: number
  mtime?: number
}

export interface FileInfo {
  isDir: boolean
  /** 与 Tauri v1 命名一致，保留以便旧代码继续读取。 */
  isDirectory: boolean
  isFile: boolean
  isSymlink: boolean
  size: number
  mtime?: number
  atime?: number
  ctime?: number
}

interface FsResponse {
  content?: string
  base64?: string
  exists?: boolean
  entries?: DirEntry[]
  info?: FileInfo
}

async function call<T extends FsResponse>(op: string, payload: Record<string, unknown>): Promise<T> {
  return await postJson<T>('/api/fs', { op, ...payload })
}

/**
 * 资料库缺失时，不允许任何写入把空资料库悄悄建回来。
 *
 * 服务端也有同样的守卫（返回 409 library-missing），这里是前端这一层：
 * 拦住请求本身，顺带把原因说清楚。
 * 只拦落在资料库里的路径；用户自己选的项目目录照常可写。
 */
async function assertLibraryAllows(target: string): Promise<void> {
  const environment = await serverEnvironment()
  if (!environment.portable || !environment.libraryMissing || !environment.libraryRoot) return
  const root = environment.libraryRoot.replace(/[\\/]+$/, '').toLowerCase()
  const absolute = target.replace(/\//g, '\\').toLowerCase()
  if (absolute === root || absolute.startsWith(root + '\\')) {
    throw new Error('资料库目录不存在，程序不会自动创建它。请在页面提示条里选择「在这里新建资料库」，或者把资料库放回包内再重新启动。')
  }
}

/** 读文本文件。 */
export async function readTextFile(path: string): Promise<string> {
  const result = await call<FsResponse>('readText', { path })
  return result.content ?? ''
}

/** 写文本文件。 */
export async function writeTextFile(path: string, content: string): Promise<void> {
  await assertLibraryAllows(path)
  await call('writeText', { path, content })
}

/** 读二进制文件。 */
export async function readFile(path: string): Promise<Uint8Array> {
  const result = await call<FsResponse>('readBinary', { path })
  return decodeBase64(result.base64 ?? '')
}

/** 写二进制文件。 */
export async function writeFile(path: string, content: Uint8Array): Promise<void> {
  await assertLibraryAllows(path)
  await call('writeBinary', { path, base64: encodeBase64(content) })
}

/** 复制文件。 */
export async function copyFile(sourcePath: string, targetPath: string): Promise<void> {
  await assertLibraryAllows(targetPath)
  await call('copy', { source: sourcePath, target: targetPath })
}

/** 删除文件或目录。 */
export async function remove(path: string, options?: { recursive?: boolean }): Promise<void> {
  await call('remove', { path, recursive: options?.recursive ?? true })
}

/** 改名或移动。 */
export async function rename(oldPath: string, newPath: string): Promise<void> {
  await assertLibraryAllows(newPath)
  await call('rename', { oldPath, newPath })
}

/** 路径是否存在。 */
export async function exists(path: string): Promise<boolean> {
  const result = await call<FsResponse>('exists', { path })
  return result.exists ?? false
}

/** 取文件信息。 */
export async function lstat(path: string): Promise<FileInfo> {
  const result = await call<FsResponse>('stat', { path })
  return result.info ?? {
    isDir: false,
    isDirectory: false,
    isFile: false,
    isSymlink: false,
    size: 0,
  }
}

/** 列目录（不递归）。目录不存在时抛错，语义与 Tauri 的 fs 插件一致。 */
export async function readDir(path: string, options?: { foldersOnly?: boolean }): Promise<DirEntry[]> {
  const result = await call<FsResponse & { missing?: boolean }>('readDir', { path, foldersOnly: options?.foldersOnly })
  if (result.missing) throw new Error(`目录不存在：${path}`)
  return result.entries ?? []
}

/** 建目录。 */
export async function mkdir(path: string, options?: { recursive?: boolean }): Promise<void> {
  await assertLibraryAllows(path)
  await call('mkdir', { path, recursive: options?.recursive ?? true })
}

/** 可用的根目录（Windows 上是盘符）。 */
export async function roots(): Promise<string[]> {
  const result = await postJson<{ roots: string[] }>('/api/fs', { op: 'roots' })
  return result.roots ?? []
}

/** 把浏览器里拿到的文件内容落成本机临时文件，返回它的绝对路径。 */
export async function importDroppedFile(name: string, bytes: Uint8Array): Promise<string> {
  const result = await postJson<{ path: string }>('/api/fs', {
    op: 'importDropped',
    name,
    base64: encodeBase64(bytes),
  })
  return result.path
}
