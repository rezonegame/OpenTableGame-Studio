/**
 * 键值存储插件的 Web 等价实现。
 *
 * 桌面版把设置写在 ~/.opencard 下的 JSON 文件里；Web 版沿用同样的文件，
 * 所以设置在浏览器里改了，重开浏览器还在。
 * 便携版例外：homeDir 指向包内「资料库」，设置落在 `资料库\.opencard\`，
 * 与桌面版的 ~/.opencard **不是**同一份文件。
 */
import { exists, readTextFile, writeTextFile } from './fs'
import { restoreRoots } from './portablePaths'
import { serverEnvironment } from './http'

/** 盘根目录（C:\）不是一个可用的默认位置。 */
function isDriveRoot(target: string): boolean {
  return /^[A-Za-z]:[\\/]?$/.test(target.trim())
}

/**
 * 「上次用的保存父目录」的兜底。
 *
 * 上游把新建项目的默认父目录记在应用状态里（app-state 的 projects.lastParentPath）。
 * 那是空值、盘根目录（C:\），或者指向一个已经不存在的路径时，
 * 就换成包内「资料库」——便携版的新项目默认应该落在资料库里。
 */
async function resolveDefaultParentPath(stored: unknown): Promise<string> {
  const environment = await serverEnvironment()
  const fallback = environment.projectRoot || (environment.portable && environment.libraryRoot ? environment.libraryRoot : environment.homeDir)
  const value = String(stored ?? '').trim()
  if (!value || isDriveRoot(value)) return fallback
  if (await exists(value)) return value
  return fallback
}

/** 规整所有带 projects.lastParentPath 的值（应用状态文件）。 */
async function normalizeParentPaths(values: Record<string, unknown>): Promise<void> {
  for (const value of Object.values(values)) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) continue
    const projects = (value as { projects?: unknown }).projects
    if (!projects || typeof projects !== 'object' || Array.isArray(projects)) continue
    const record = projects as { lastParentPath?: unknown }
    record.lastParentPath = await resolveDefaultParentPath(record.lastParentPath)
  }
}

export interface LazyStoreOptions {
  defaults?: Record<string, unknown>
  autoSave?: number
}

export class LazyStore<T = Record<string, unknown>> {
  private readonly filePath: string
  private readonly defaults: Record<string, unknown>
  private readonly autoSaveMs: number
  private saveTimer: ReturnType<typeof setTimeout> | null = null
  private loading: Promise<Record<string, unknown>> | null = null

  constructor(filePath: string, options: LazyStoreOptions = {}) {
    this.filePath = filePath
    this.defaults = options.defaults ?? {}
    this.autoSaveMs = options.autoSave ?? 100
  }

  private async load(): Promise<Record<string, unknown>> {
    this.loading ??= (async () => {
      try {
        if (!await exists(this.filePath)) return { ...this.defaults }
        const text = await readTextFile(this.filePath)
        const parsed = JSON.parse(text)
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          const values = { ...this.defaults, ...(parsed as Record<string, unknown>) }
          const env = await serverEnvironment()
          if (env.portable) restoreRoots(values, env)
          await normalizeParentPaths(values)
          return values
        }
        return { ...this.defaults }
      } catch {
        return { ...this.defaults }
      }
    })()
    return await this.loading
  }

  /** 读一个键。 */
  async get<K extends string>(key: K): Promise<T | undefined> {
    const values = await this.load()
    if (key === 'app-state' && values[key] === undefined) {
      // 还没有应用状态文件：给一个默认的项目保存父目录（包内「资料库」），
      // 免得新建项目页的「保存到」是空的。
      values[key] = { projects: { lastParentPath: await resolveDefaultParentPath('') } }
    }
    return values[key] as T | undefined
  }

  /** 写一个键（按 autoSave 延迟落盘）。 */
  async set(key: string, value: unknown): Promise<void> {
    const values = await this.load()
    values[key] = value
    this.scheduleSave()
  }

  /** 删一个键。 */
  async delete(key: string): Promise<boolean> {
    const values = await this.load()
    if (!(key in values)) return false
    delete values[key]
    this.scheduleSave()
    return true
  }

  /** 全部键值。 */
  async entries(): Promise<[string, unknown][]> {
    const values = await this.load()
    return Object.entries(values)
  }

  /** 清空。 */
  async clear(): Promise<void> {
    this.loading = Promise.resolve({})
    await this.save()
  }

  /** 立刻落盘。 */
  async save(): Promise<void> {
    const values = await this.load()
    const env = await serverEnvironment()
    const output = env.portable && values['app-state'] ? { ...values, portableRoots: { libraryRoot: env.libraryRoot, projectRoot: env.projectRoot } } : values
    await writeTextFile(this.filePath, JSON.stringify(output, null, 2))
  }

  /** 从磁盘重新读一遍。 */
  async reload(): Promise<void> {
    this.loading = null
    await this.load()
  }

  private scheduleSave(): void {
    if (this.saveTimer !== null) clearTimeout(this.saveTimer)
    this.saveTimer = setTimeout(() => {
      this.saveTimer = null
      // 保存失败在界面上已有明确提示（例如便携版资料库缺失），这里只记警告，别用红色错误淹没真正的问题。
      void this.save().catch(error => console.warn('[OpenCard/Web] 保存设置失败', error))
    }, this.autoSaveMs)
  }
}
