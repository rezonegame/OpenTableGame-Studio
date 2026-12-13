/**
 * 事件订阅：本地服务端用 SSE 推送目录变化等事件。
 */
export type UnlistenFn = () => void

export interface Event<T> {
  event: string
  payload: T
}

type Handler<T> = (event: Event<T>) => void

const handlers = new Map<string, Set<Handler<unknown>>>()
let source: EventSource | null = null

function ensureSource(): void {
  if (source) return
  source = new EventSource('/api/events')
  source.addEventListener('message', event => {
    const data = (event as MessageEvent<string>).data
    if (!data) return
    dispatch('message', JSON.parse(data))
  })
  const topics = ['file-changed', 'external-open-requested', 'resource-package-build-progress']
  for (const topic of topics) {
    source.addEventListener(topic, event => {
      const data = (event as MessageEvent<string>).data
      dispatch(topic, data ? JSON.parse(data) : null)
    })
  }
}

function dispatch(topic: string, payload: unknown): void {
  const listeners = handlers.get(topic)
  if (!listeners) return
  for (const listener of [...listeners]) {
    try {
      listener({ event: topic, payload } as Event<unknown>)
    } catch (error) {
      console.error('[OpenCard/Web] 事件处理失败', error)
    }
  }
}

/** 订阅一个服务端事件，返回取消订阅的函数。 */
export async function listen<T>(event: string, handler: Handler<T>): Promise<UnlistenFn> {
  ensureSource()
  const listeners = handlers.get(event) ?? new Set<Handler<unknown>>()
  handlers.set(event, listeners)
  listeners.add(handler as Handler<unknown>)
  return () => {
    listeners.delete(handler as Handler<unknown>)
  }
}

/** 触发一次本地事件（Web 版没有跨进程广播，等价于本地通知）。 */
export async function emit(event: string, payload?: unknown): Promise<void> {
  dispatch(event, payload ?? null)
}
