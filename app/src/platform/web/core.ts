/**
 * 桌面壳核心能力的 Web 等价实现。
 *
 * 桌面版这里调的是 Tauri 的 invoke（Rust 命令）与 convertFileSrc（本地资源协议）。
 * Web 版把同样的命令名转给本地服务端，把本地文件换成服务端直读地址。
 */
import { decodeBase64, encodePathSegment, postJson } from './http'
import { showNotice } from './notice'
import './adaptive.css'

interface InvokeEnvelope {
  ok: boolean
  value?: unknown
  binary?: boolean
  error?: string
}

/**
 * 这个运行时是不是桌面壳。
 *
 * Web 版里桌面能力由本地服务端顶替，所以这里返回 true —— 依赖它的分支
 * （设置持久化、用户语言目录、目录监听、拖放）都要继续走，而不是退化成内存版。
 */
export function isTauri(): boolean {
  return true
}

/**
 * 本地文件的可显示地址。
 *
 * 用路径段而不是查询参数：上游会在这个地址后面追加 `?oc-revision=N` 来做缓存击穿，
 * 路径形式追加后仍然是合法地址。
 */
export function convertFileSrc(filePath: string): string {
  return `/api/asset/${encodePathSegment(filePath)}`
}

/** 调用一条本地服务端命令，语义与 Tauri 的 invoke 一致。 */
export async function invoke<T>(command: string, args?: Record<string, unknown>): Promise<T> {
  const envelope = await postJson<InvokeEnvelope>('/api/invoke', { command, args: args ?? {} })
  if (!envelope.ok) throw new Error(envelope.error || `命令 ${command} 执行失败`)
  if (envelope.binary && typeof envelope.value === 'string') {
    const bytes = decodeBase64(envelope.value)
    return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as T
  }
  const value = envelope.value as T
  reportLimitedCapability(command, value)
  return value
}

/**
 * 有些能力受限于运行环境（例如机器上没装 git）。服务端会在结果里标出原因，
 * 这里在界面上给一句人话，而不是让用户对着空白面板猜。
 */
function reportLimitedCapability(command: string, value: unknown): void {
  if (!command.startsWith('git_')) return
  if (!value || typeof value !== 'object') return
  const result = value as { ok?: boolean, error?: { code?: string, message?: string } | null }
  if (result.ok !== false) return
  if (result.error?.code !== 'git-missing') return
  showNotice(result.error.message ?? '版本控制功能不可用。', { tone: 'warning', timeoutMs: 20000 })
}

/**
 * 便携版自带的两层：适配层（断点与系统缩放）随包生效，
 * 上手引导层在应用挂载后异步装上（不阻塞首屏）。
 */
function bootstrapOnboarding(): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return
  const start = () => {
    void import('./onboarding')
      .then(module => module.mountOnboarding())
      .catch(error => console.warn('[OpenCard/Web] 上手引导未启动', error))
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true })
  else start()
}

bootstrapOnboarding()

/** 进度通道：Web 版不需要流式回传，保留接口形状即可。 */
export class Channel<T> {
  onmessage: ((message: T) => void) | null = null

  send(_message: T): void {
    /* Web 版没有流式回传。 */
  }
}
