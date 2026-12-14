/**
 * 与本地服务端通信的唯一出口。
 *
 * 职责边界：
 * - 只负责发请求、收 JSON、报错；不认识任何业务概念。
 */
import { showNotice } from './notice'

export interface ServerEnvironment {
  homeDir: string
  appStorageRoot: string
  resourcesRoot: string
  platform: string
  projectRoot?: string | null
  /** 便携版：软件存储跟着包走，落在资料库里。 */
  portable?: boolean
  /** 便携版的资料库目录。 */
  libraryRoot?: string
  /** 便携版：资料库目录不存在（被整体移走或还没建出来）。 */
  libraryMissing?: boolean
  version: string
}

let environmentPromise: Promise<ServerEnvironment> | null = null

/** 服务端环境信息（主目录、内置资源根、平台）。结果缓存，进程内不变。 */
export function serverEnvironment(): Promise<ServerEnvironment> {
  environmentPromise ??= fetch('/api/env').then(async response => {
    if (!response.ok) throw new Error('无法读取本地服务端环境信息')
    const environment = await response.json() as ServerEnvironment
    if (environment.libraryMissing) reportMissingLibrary(environment)
    return environment
  })
  return environmentPromise
}

/** 重新读取服务端环境（用户刚新建了资料库时用）。 */
export function refreshServerEnvironment(): Promise<ServerEnvironment> {
  environmentPromise = null
  return serverEnvironment()
}

/**
 * 资料库不见了：给一条常驻提示，并给一个明确的出口。
 *
 * 程序不会自动把空资料库建回来——那会让用户以为自己的数据还在，
 * 其实数据躺在旁边那个被改名或拷走的目录里。所以这里必须一直提示，
 * 直到用户明确选择「在这里新建资料库」，或者把资料库放回包内。
 */
function reportMissingLibrary(environment: ServerEnvironment): void {
  showNotice(
    `没有找到资料库目录（${environment.libraryRoot ?? '资料库'}）。程序不会自动创建它，也不会写入任何个人数据。`
    + '如果资料库是被拷走或改名的，请把它放回「程序」旁边的「资料库」文件夹后重新启动；'
    + '如果确实想在这里从头开始，请点「在这里新建资料库」。',
    {
      tone: 'danger',
      timeoutMs: 0,
      action: {
        label: '在这里新建资料库',
        onClick: async () => {
          await postJson('/api/fs', { op: 'createLibrary' })
          await refreshServerEnvironment()
          window.location.reload()
        },
      },
    },
  )
}

/** 往服务端发一个 JSON 请求，返回响应体。 */
export async function postJson<T>(url: string, body: unknown): Promise<T> {
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })
  let payload: unknown = null
  try {
    payload = await response.json()
  } catch {
    payload = null
  }
  if (!response.ok) {
    const message = (payload as { error?: string } | null)?.error
    throw new Error(message || `本地服务端返回错误：${response.status}`)
  }
  return payload as T
}

/** 把任意字节序列编成 URL 安全的一段（用于本地文件地址）。 */
export function encodePathSegment(value: string): string {
  const bytes = new TextEncoder().encode(value)
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

/** 把 URL 安全的一段还原成字符串。 */
export function decodePathSegment(value: string): string {
  const padded = value.replace(/-/g, '+').replace(/_/g, '/')
  const binary = atob(padded)
  const bytes = new Uint8Array(binary.length)
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index)
  return new TextDecoder().decode(bytes)
}

/** base64 文本还原成字节数组。 */
export function decodeBase64(value: string): Uint8Array {
  const binary = atob(value)
  const bytes = new Uint8Array(binary.length)
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index)
  return bytes
}

/** 字节数组编成 base64 文本。 */
export function encodeBase64(bytes: Uint8Array): string {
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary)
}
