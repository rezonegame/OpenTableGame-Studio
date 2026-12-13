/**
 * 窗口能力的 Web 等价实现。
 *
 * 桌面版能最小化、最大化、设置系统材质；浏览器里没有这些权限，
 * 但全屏（Fullscreen API）、尺寸变化、关闭前拦截、文件拖放都能等价实现。
 */
import type { UnlistenFn } from './event'
import { importDroppedFile } from './fs'

export const Effect = {
  TabbedDark: 'tabbedDark',
  TabbedLight: 'tabbedLight',
  UnderWindowBackground: 'underWindowBackground',
} as const
export type Effect = (typeof Effect)[keyof typeof Effect]

export const EffectState = {
  FollowsWindowActiveState: 'followsWindowActiveState',
} as const
export type EffectState = (typeof EffectState)[keyof typeof EffectState]

export interface DragDropEvent {
  type: 'enter' | 'over' | 'drop' | 'leave'
  paths: string[]
  position: { x: number, y: number }
}

export interface WindowEvent<T> {
  payload: T
}

/** 事件形状与 Tauri 的 Event 一致：事件名 + 载荷。 */
export interface WindowEventMessage<T> {
  event: string
  payload: T
}

/** 当前是否允许标签页直接关闭：应用自己确认过之后才置位。 */
let allowUnload = false
/** 关闭拦截的撤销函数：撤掉之后标签页才能真正关掉。 */
let closeGuard: (() => void) | null = null

function deviceScale(): number {
  return typeof window === 'undefined' || !window.devicePixelRatio ? 1 : window.devicePixelRatio
}

export interface WebWindow {
  isFullscreen(): Promise<boolean>
  isMaximized(): Promise<boolean>
  setFullscreen(value: boolean): Promise<void>
  toggleMaximize(): Promise<void>
  minimize(): Promise<void>
  destroy(): Promise<void>
  setTitle(title: string): Promise<void>
  setEffects(effects: { effects: Effect[], state?: EffectState }): Promise<void>
  clearEffects(): Promise<void>
  setTheme(theme: 'dark' | 'light' | null): Promise<void>
  onResized(handler: (event: WindowEvent<unknown>) => void): Promise<UnlistenFn>
  onCloseRequested(handler: (event: { preventDefault: () => void }) => void): Promise<UnlistenFn>
  onDragDropEvent(handler: (event: WindowEventMessage<DragDropEvent>) => void): Promise<UnlistenFn>
}

function createWindow(): WebWindow {
  return {
    async isFullscreen() {
      return typeof document !== 'undefined' && document.fullscreenElement !== null
    },
    async isMaximized() {
      // 浏览器不允许脚本调整窗口尺寸，这一项只能如实报告"未最大化"。
      return false
    },
    async setFullscreen(value: boolean) {
      if (typeof document === 'undefined') return
      if (value) {
        if (!document.fullscreenElement) await document.documentElement.requestFullscreen()
        return
      }
      if (document.fullscreenElement) await document.exitFullscreen()
    },
    async toggleMaximize() {
      /* 浏览器没有窗口最大化 API。 */
    },
    async minimize() {
      /* 浏览器没有窗口最小化 API。 */
    },
    async destroy() {
      // 应用已经确认可以关闭了：撤掉拦截，再关标签页。
      allowUnload = true
      closeGuard?.()
      closeGuard = null
      window.close()
    },
    async setTitle(title: string) {
      document.title = title
    },
    async setEffects() {
      // 窗口材质是系统能力，浏览器里不存在：如实报错，让界面知道"这个效果不可用"。
      throw new Error('浏览器环境不支持窗口材质')
    },
    async clearEffects() {
      /* 同上。 */
    },
    async setTheme() {
      /* 同上。 */
    },
    async onResized(handler: (event: WindowEvent<unknown>) => void) {
      const listener = () => handler({ payload: null })
      window.addEventListener('resize', listener)
      return () => window.removeEventListener('resize', listener)
    },
    async onCloseRequested(handler: (event: { preventDefault: () => void }) => void) {
      const listener = (event: BeforeUnloadEvent) => {
        if (allowUnload) return
        // 和桌面版一样：先拦下这次关闭，把决定权交给应用自己的关闭流程
        // （有未保存内容时它会弹自己的对话框，确认后才调用 destroy）。
        event.preventDefault()
        handler({ preventDefault: () => { /* 应用层表示它要接管这次关闭 */ } })
      }
      window.addEventListener('beforeunload', listener)
      closeGuard = () => window.removeEventListener('beforeunload', listener)
      return () => {
        window.removeEventListener('beforeunload', listener)
        if (closeGuard) closeGuard = null
      }
    },
    async onDragDropEvent(handler: (event: WindowEventMessage<DragDropEvent>) => void) {
      const position = (event: DragEvent) => {
        const scale = deviceScale()
        return { x: event.clientX * scale, y: event.clientY * scale }
      }
      const hasFiles = (event: DragEvent): boolean => {
        const types = event.dataTransfer?.types
        return Boolean(types && Array.from(types).includes('Files'))
      }
      const onDragOver = (event: DragEvent) => {
        if (!hasFiles(event)) return
        event.preventDefault()
        handler({ event: 'tauri://drag-over', payload: { type: 'over', paths: [], position: position(event) } })
      }
      const onDragLeave = (event: DragEvent) => {
        if (!hasFiles(event)) return
        handler({ event: 'tauri://drag-leave', payload: { type: 'leave', paths: [], position: position(event) } })
      }
      const onDrop = (event: DragEvent) => {
        if (!hasFiles(event)) return
        event.preventDefault()
        const files = Array.from(event.dataTransfer?.files ?? [])
        void (async () => {
          const paths: string[] = []
          for (const file of files) {
            try {
              const bytes = new Uint8Array(await file.arrayBuffer())
              paths.push(await importDroppedFile(file.name, bytes))
            } catch (error) {
              console.error('[OpenCard/Web] 读取拖入的文件失败', error)
            }
          }
          handler({ event: 'tauri://drag-drop', payload: { type: 'drop', paths, position: position(event) } })
        })()
      }
      window.addEventListener('dragover', onDragOver)
      window.addEventListener('dragleave', onDragLeave)
      window.addEventListener('drop', onDrop)
      return () => {
        window.removeEventListener('dragover', onDragOver)
        window.removeEventListener('dragleave', onDragLeave)
        window.removeEventListener('drop', onDrop)
      }
    },
  }
}

/** 当前窗口（Web 版只有一个窗口，返回同一个实例）。 */
export function getCurrentWindow(): WebWindow {
  return createWindow()
}
