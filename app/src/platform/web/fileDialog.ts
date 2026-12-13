/**
 * 浏览器里的文件/目录选择器。
 *
 * 桌面版用系统原生对话框；浏览器里没有等价物，这里用服务端列目录的能力
 * 自己做一个对话框：路径栏 + 面包屑 + 文件列表 + 过滤。
 */
import { readDir, roots } from './fs'
import { serverEnvironment } from './http'

export interface PickerOptions {
  title?: string
  defaultPath?: string
  directory?: boolean
  multiple?: boolean
  filters?: { name: string, extensions: string[] }[]
}

interface Entry {
  name: string
  isDirectory: boolean
  isFile: boolean
}

function separator(): string {
  return navigator.userAgent.includes('Windows') ? '\\' : '/'
}

function joinPath(directory: string, name: string): string {
  if (!directory) return name
  return directory.endsWith('\\') || directory.endsWith('/') ? `${directory}${name}` : `${directory}${separator()}${name}`
}

/**
 * 对话框的默认起始目录。
 *
 * 便携版指向包内「资料库」：用户的东西都在那儿，打开/新建项目、保存文件的默认位置
 * 都该落在资料库里，而不是 C:\ 根目录或别的盘根。
 * 开发版（不是便携版）指向用户主目录。
 */
async function preferredStartDirectory(): Promise<string> {
  const environment = await serverEnvironment()
  if (environment.portable && environment.libraryRoot) return environment.libraryRoot
  return environment.homeDir
}

/** 只把绝对路径当目录用（相对文件名只是文件名，不是目录）。 */
function isAbsolutePath(target: string): boolean {
  return /^[A-Za-z]:[\\/]/.test(target) || target.startsWith('\\\\') || target.startsWith('/')
}

function parentOf(directory: string): string {
  const trimmed = directory.replace(/[\\/]+$/, '')
  const index = Math.max(trimmed.lastIndexOf('\\'), trimmed.lastIndexOf('/'))
  if (index <= 0) return trimmed.slice(0, 1)
  if (index === 2 && /^[A-Za-z]:/.test(trimmed)) return trimmed.slice(0, 3)
  return trimmed.slice(0, index)
}

const STYLE = [
  '.oc-web-dialog-backdrop{position:fixed;inset:0;background:rgba(0,0,0,.55);z-index:2147483000;display:flex;align-items:center;justify-content:center;font-family:system-ui,"Segoe UI",sans-serif}',
  '.oc-web-dialog{width:min(760px,92vw);height:min(520px,86vh);background:#1e1e1e;color:#e6e6e6;border:1px solid #3a3a3a;border-radius:8px;display:flex;flex-direction:column;overflow:hidden;box-shadow:0 18px 48px rgba(0,0,0,.5)}',
  '.oc-web-dialog header{display:flex;gap:8px;align-items:center;padding:10px 12px;border-bottom:1px solid #333}',
  '.oc-web-dialog header input{flex:1;background:#141414;border:1px solid #3a3a3a;color:#e6e6e6;border-radius:4px;padding:6px 8px;font-size:13px}',
  '.oc-web-dialog header button{background:#2d2d2d;color:#e6e6e6;border:1px solid #444;border-radius:4px;padding:6px 10px;cursor:pointer}',
  '.oc-web-dialog header button:hover{background:#3a3a3a}',
  '.oc-web-dialog .oc-web-dialog-path{padding:6px 12px;font-size:12px;color:#9a9a9a;border-bottom:1px solid #2a2a2a;word-break:break-all}',
  '.oc-web-dialog .oc-web-dialog-list{flex:1;overflow:auto;padding:4px 0}',
  '.oc-web-dialog .oc-web-dialog-row{display:flex;gap:8px;align-items:center;padding:5px 12px;cursor:pointer;font-size:13px}',
  '.oc-web-dialog .oc-web-dialog-row:hover{background:#2a2a2a}',
  '.oc-web-dialog .oc-web-dialog-row.is-selected{background:#3b5b8c}',
  '.oc-web-dialog .oc-web-dialog-row .name{flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
  '.oc-web-dialog .oc-web-dialog-row .size{color:#8a8a8a;font-size:11px}',
  '.oc-web-dialog footer{display:flex;gap:8px;align-items:center;padding:10px 12px;border-top:1px solid #333}',
  '.oc-web-dialog footer input{flex:1;background:#141414;border:1px solid #3a3a3a;color:#e6e6e6;border-radius:4px;padding:6px 8px;font-size:13px}',
  '.oc-web-dialog footer button{background:#2d2d2d;color:#e6e6e6;border:1px solid #444;border-radius:4px;padding:6px 14px;cursor:pointer}',
  '.oc-web-dialog footer button.primary{background:#3b6ea5;border-color:#4d80b8;color:#fff}',
  '.oc-web-dialog .oc-web-dialog-message{padding:16px;color:#b0b0b0;font-size:13px}',
].join('')

function ensureStyle(): void {
  if (document.getElementById('oc-web-dialog-style')) return
  const style = document.createElement('style')
  style.id = 'oc-web-dialog-style'
  style.textContent = STYLE
  document.head.appendChild(style)
}

function matchesFilter(entry: Entry, filters: PickerOptions['filters']): boolean {
  if (!filters || filters.length === 0) return true
  const lower = entry.name.toLowerCase()
  return filters.some(filter => filter.extensions.some(extension => {
    const suffix = extension.startsWith('.') ? extension : `.${extension}`
    return lower.endsWith(suffix.toLowerCase())
  }))
}

function formatSize(size: number): string {
  if (size < 1024) return `${size} B`
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`
  return `${(size / 1024 / 1024).toFixed(1)} MB`
}

interface PickerResult {
  path: string | null
  paths: string[]
}

async function pick(options: PickerOptions & { mode: 'open' | 'save' }): Promise<PickerResult> {
  ensureStyle()
  const backdrop = document.createElement('div')
  backdrop.className = 'oc-web-dialog-backdrop'
  const panel = document.createElement('div')
  panel.className = 'oc-web-dialog'
  backdrop.appendChild(panel)
  document.body.appendChild(backdrop)

  const state = {
    directory: options.directory ?? false,
    multiple: options.multiple ?? false,
    current: options.defaultPath ?? '',
    selected: [] as string[],
    entries: [] as (Entry & { size?: number })[],
    message: '',
  }

  return await new Promise<PickerResult>(resolve => {
    let settled = false
    const finish = (result: PickerResult) => {
      if (settled) return
      settled = true
      backdrop.remove()
      resolve(result)
    }

    const header = document.createElement('header')
    const pathInput = document.createElement('input')
    pathInput.type = 'text'
    pathInput.placeholder = '输入路径后回车'
    const upButton = document.createElement('button')
    upButton.textContent = '上一级'
    const rootButton = document.createElement('button')
    rootButton.textContent = '根目录'
    header.append(upButton, pathInput, rootButton)

    const pathLine = document.createElement('div')
    pathLine.className = 'oc-web-dialog-path'

    const list = document.createElement('div')
    list.className = 'oc-web-dialog-list'

    const footer = document.createElement('footer')
    const nameInput = document.createElement('input')
    nameInput.type = 'text'
    nameInput.placeholder = '文件名'
    // 保存对话框：调用方给的是文件名（如 dictionary.xlsx）时直接预填，目录仍用默认位置。
    const requestedName = (options.defaultPath ?? '').trim()
    if (options.mode === 'save' && requestedName && !isAbsolutePath(requestedName)) {
      nameInput.value = requestedName.replace(/[\\/]+$/, '').split(/[\\/]/).pop() ?? ''
    }
    const cancelButton = document.createElement('button')
    cancelButton.textContent = '取消'
    const confirmButton = document.createElement('button')
    confirmButton.className = 'primary'
    confirmButton.textContent = options.mode === 'save' ? '保存' : '选择'
    footer.append(nameInput, cancelButton, confirmButton)

    panel.append(header, pathLine, list, footer)

    // 用户手改过路径栏时，render 不再把输入框覆盖成当前目录：
    // 否则「刚打开对话框就粘贴路径」会被随后的初始加载冲掉。
    let pathEdited = false
    pathInput.addEventListener('input', () => { pathEdited = true })

    const render = () => {
      if (!pathEdited) pathInput.value = state.current
      pathLine.textContent = state.current
      list.textContent = ''
      if (state.message) {
        const message = document.createElement('div')
        message.className = 'oc-web-dialog-message'
        message.textContent = state.message
        list.appendChild(message)
        return
      }
      const visible = state.entries.filter(entry => state.directory || entry.isDirectory || matchesFilter(entry, options.filters))
      if (visible.length === 0) {
        const message = document.createElement('div')
        message.className = 'oc-web-dialog-message'
        message.textContent = '这个文件夹里没有可选的文件。'
        list.appendChild(message)
        return
      }
      for (const entry of visible) {
        const row = document.createElement('div')
        row.className = 'oc-web-dialog-row'
        if (state.selected.includes(joinPath(state.current, entry.name))) row.classList.add('is-selected')
        const icon = document.createElement('span')
        icon.textContent = entry.isDirectory ? '📁' : '📄'
        const name = document.createElement('span')
        name.className = 'name'
        name.textContent = entry.name
        row.append(icon, name)
        if (!entry.isDirectory && entry.size !== undefined) {
          const size = document.createElement('span')
          size.className = 'size'
          size.textContent = formatSize(entry.size)
          row.appendChild(size)
        }
        row.addEventListener('click', () => {
          const full = joinPath(state.current, entry.name)
          if (entry.isDirectory) {
            void navigate(full)
            return
          }
          if (state.multiple) {
            state.selected = state.selected.includes(full)
              ? state.selected.filter(item => item !== full)
              : [...state.selected, full]
          } else {
            state.selected = [full]
            nameInput.value = entry.name
          }
          render()
        })
        row.addEventListener('dblclick', () => {
          if (entry.isDirectory) return
          const full = joinPath(state.current, entry.name)
          if (options.mode === 'save') {
            nameInput.value = entry.name
            return
          }
          finish({ path: full, paths: [full] })
        })
        list.appendChild(row)
      }
    }

    const navigate = async (target: string) => {
      state.message = ''
      let directory = target
      try {
        const entries = await readDir(directory)
        state.current = directory
        state.entries = entries as (Entry & { size?: number })[]
        state.selected = []
        pathEdited = false
      } catch (error) {
        state.message = `打不开这个文件夹：${(error as Error).message}`
        state.entries = []
      }
      render()
    }

    const startDirectory = async () => {
      // 候选起始位置：调用方指定的路径 → 它的上一级 → 默认位置（包内资料库）。
      // 只有全都打不开才退到盘根（那只是最后的兜底）。
      const candidates: string[] = []
      const requested = (options.defaultPath ?? '').trim()
      if (requested && isAbsolutePath(requested)) {
        candidates.push(requested)
        const parent = parentOf(requested)
        if (parent && isAbsolutePath(parent)) candidates.push(parent)
      }
      const preferred = await preferredStartDirectory().catch(() => '')
      if (preferred) candidates.push(preferred)

      for (const candidate of candidates) {
        try {
          const entries = await readDir(candidate)
          state.current = candidate
          state.entries = entries as (Entry & { size?: number })[]
          state.selected = []
          pathEdited = false
          render()
          return
        } catch {
          /* 这个位置打不开，试下一个 */
        }
      }

      const available = await roots()
      const first = available[0] ?? ''
      if (first) {
        await navigate(first)
      } else {
        state.message = '没有可用的磁盘目录。'
        render()
      }
    }

    upButton.addEventListener('click', () => { void navigate(parentOf(state.current)) })
    rootButton.addEventListener('click', () => { void roots().then(list => navigate(list[0] ?? '')) })
    pathInput.addEventListener('keydown', event => {
      if (event.key !== 'Enter') return
      void navigate(pathInput.value)
    })
    cancelButton.addEventListener('click', () => finish({ path: null, paths: [] }))
    backdrop.addEventListener('click', event => {
      if (event.target === backdrop) finish({ path: null, paths: [] })
    })
    document.addEventListener('keydown', function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        document.removeEventListener('keydown', onKey)
        finish({ path: null, paths: [] })
      }
    })
    confirmButton.addEventListener('click', () => {
      if (options.mode === 'save') {
        const name = nameInput.value.trim()
        if (!name) {
          state.message = '请先填写文件名。'
          render()
          return
        }
        const target = joinPath(state.current, name)
        finish({ path: target, paths: [target] })
        return
      }
      if (state.directory) {
        finish({ path: state.current, paths: [state.current] })
        return
      }
      if (state.selected.length === 0) {
        state.message = '请先选择一个文件。'
        render()
        return
      }
      finish({ path: state.selected[0] ?? null, paths: state.selected })
    })

    void startDirectory()
  })
}

/** 选文件或目录。 */
export async function pickPath(options: PickerOptions & { mode: 'open' | 'save' }): Promise<PickerResult> {
  return await pick(options)
}
