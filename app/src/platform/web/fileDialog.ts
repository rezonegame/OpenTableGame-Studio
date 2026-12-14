import { readDir, roots, exists, type DirEntry } from './fs'
import { serverEnvironment } from './http'
import './fileDialog.css'

export interface PickerOptions {
  title?: string
  defaultPath?: string
  directory?: boolean
  multiple?: boolean
  filters?: { name: string, extensions: string[] }[]
}

interface PickerResult { path: string | null; paths: string[] }

export function parentOf(directory: string): string {
  if (/^[a-z]:[\\/]?$/i.test(directory) || /^[/\\]$/.test(directory) || /^\\\\[^\\]+\\[^\\]+\\?$/.test(directory)) return directory
  const trimmed = directory.replace(/[\\/]+$/, '')
  const index = Math.max(trimmed.lastIndexOf('\\'), trimmed.lastIndexOf('/'))
  if (index === 2 && /^[A-Za-z]:/.test(trimmed)) return trimmed.slice(0, 3)
  return index > 0 ? trimmed.slice(0, index) : trimmed.slice(0, 1)
}

function element<K extends keyof HTMLElementTagNameMap>(tag: K, text = '', cls = '') {
  const el = document.createElement(tag)
  el.className = cls
  el.textContent = text
  return el
}
function input(label: string) {
  const field = element('input')
  field.placeholder = label
  field.setAttribute('aria-label', label)
  field.autocomplete = 'off'
  return field
}

export async function pickPath(options: PickerOptions & { mode: 'open' | 'save' }): Promise<PickerResult> {
  const env = await serverEnvironment()
  const windows = env.platform === 'win32'
  const slash = windows ? '\\' : '/'
  const saving = options.mode === 'save'
  const folder = options.directory
  const preferred = env.projectRoot || (env.portable && env.libraryRoot) || env.homeDir
  const absolute = (s: string) => windows ? /^(?:[A-Za-z]:[\\/]|\\\\)/.test(s) : s.startsWith('/')
  const drives = roots().catch(() => [] as string[])
  const zh = !document.documentElement.lang.startsWith('en')
  const t = (cn: string, en: string) => zh ? cn : en
  const title = options.title || (saving ? t('保存文件','Save file') : folder ? t('选择文件夹','Select folder') : t('打开文件','Open file'))
  const modal = element('dialog', '', 'oc-web-dialog')
  modal.setAttribute('aria-label', title)
  const heading = element('div', '', 'picker-heading')
  const header = element('header')
  const locations = element('nav')
  const list = element('div', '', 'oc-web-dialog-list')
  const status = element('div', '', 'oc-web-dialog-path')
  status.setAttribute('role', 'status')
  const footer = element('footer')
  const address = input(t('输入路径后回车','Enter a path'))
  const search = input(t('搜索当前文件夹','Search folder'))
  search.type = 'search'
  const name = input(t('文件名','File name'))
  const confirm = element('button', saving ? t('保存','Save') : t('选择','Select'), 'primary')
  const cancel = element('button', t('取消','Cancel'))
  const hidden = element('button', t('隐藏项','Hidden'))
  hidden.setAttribute('aria-pressed','false')
  const requested = options.defaultPath?.trim() || ''
  const custom = requested && absolute(requested)
  if (saving && requested) name.value = requested.split(/[\\/]/).pop() || ''
  heading.append(element('strong', title), search)
  header.append(address)
  locations.append(hidden)
  footer.append(status)
  if (saving) footer.append(name)
  footer.append(cancel,confirm)
  modal.append(heading,header,locations,list,footer)
  let current = ''
  let entries: DirEntry[] = []
  let selected = new Set<string>()
  let revision = 0
  let busy = false
  const full = (file: string) => current + (current.endsWith(slash) ? '' : slash) + file
  const extensions = options.filters?.flatMap(filter => filter.extensions.map(ext => ext.replace(/^\./,'').toLowerCase())) ?? []
  function updateConfirm() {
    confirm.disabled = busy || !current || address.value !== current ||
      (saving ? !name.value.trim() : !folder && !selected.size)
  }
  function render() {
    const needle = search.value.trim().toLowerCase()
    const visible = entries.filter(entry => {
      if (entry.name.startsWith('.') && hidden.getAttribute('aria-pressed') !== 'true' && !needle.startsWith('.')) return false
      const lower = entry.name.toLowerCase()
      return lower.includes(needle) && (entry.isDirectory || (!folder && (!extensions.length || extensions.some(ext => ext === '*' || lower.endsWith('.'+ext)))))
    })
    list.replaceChildren()
    if (!visible.length) list.append(element('div',needle ? t('没有匹配项','No matches') : t('当前文件夹没有可选内容','No items here'),'picker-empty'))
    for (const entry of visible) {
      const target = full(entry.name)
      const row = element('button','','oc-web-dialog-row')
      row.title = entry.name
      row.classList.toggle('folder',entry.isDirectory)
      row.classList.toggle('is-selected',selected.has(target))
      if (!entry.isDirectory) row.setAttribute('aria-pressed',String(selected.has(target)))
      row.append(element('span','','picker-icon'), element('span',entry.name,'name'))
      if (entry.isDirectory) row.append(element('span','›','size'))
      else if (entry.size !== undefined) row.append(element('span',entry.size > 1048576 ? (entry.size/1048576).toFixed(1)+' MB' : Math.ceil(entry.size/1024)+' KB','size'))
      row.onclick = () => {
        if (entry.isDirectory) { void navigate(target); return }
        if (options.multiple && !saving) {
          if (selected.has(target)) selected.delete(target)
          else selected.add(target)
        } else { selected = new Set([target]); name.value = entry.name }
        render()
        list.querySelectorAll('button')[visible.indexOf(entry)]?.focus({preventScroll:true})
      }
      list.append(row)
    }
    status.textContent = selected.size && !saving ? t('已选 ','Selected ') + selected.size : visible.length + t(' 项',' items')
    updateConfirm()
  }
  async function navigate(target: string, initial = false) {
    const seq = ++revision
    const destination = windows ? target.replace(/\//g, '\\') : target
    busy = true
    updateConfirm()
    status.textContent = t('读取中…','Loading…')
    try {
      if (!absolute(destination)) throw Error(t('请输入绝对路径','Enter an absolute path'))
      const result = await readDir(destination)
      if (seq !== revision) return
      current = destination
      entries = result.sort((a,b) => Number(b.isDirectory)-Number(a.isDirectory) || a.name.localeCompare(b.name,undefined,{numeric:true}))
      address.value = current
      selected.clear()
      search.value = ''
      busy = false
      render()
      list.scrollTop = 0
      if (!initial) search.focus()
    } catch (error) {
      if (seq !== revision) return
      if (initial && destination !== preferred) { await navigate(preferred); return }
      busy = false
      status.textContent = (error as Error).message
      status.title = status.textContent
      updateConfirm()
    }
  }
  function shortcut(label: string, destination: () => string, container: HTMLElement = locations) {
    const button = element('button',label)
    button.onclick = () => void navigate(destination())
    if (container === header) header.prepend(button)
    else locations.insertBefore(button,hidden)
  }
  shortcut(t('上一级','Up'),() => parentOf(current || preferred),header)
  if (env.projectRoot) shortcut(t('项目','Projects'),() => preferred)
  if (env.portable && env.libraryRoot) shortcut(t('资料库','Library'),() => env.libraryRoot!)
  shortcut(t('主目录','Home'),() => env.homeDir)
  void drives.then(paths => { for (const drive of paths) shortcut(drive,() => drive) })
  hidden.onclick = () => { hidden.setAttribute('aria-pressed',String(hidden.getAttribute('aria-pressed') !== 'true')); render() }
  address.oninput = () => { revision++; busy = false; updateConfirm() }
  address.onkeydown = event => { if (event.key === 'Enter') void navigate(address.value) }
  search.oninput = render
  search.onkeydown = event => {
    if (event.key === 'Enter' || event.key === 'ArrowDown') {
      event.preventDefault()
      const first = list.querySelector('button')
      if (event.key === 'Enter' && list.childElementCount === 1) first?.click()
      else first?.focus()
    }
  }
  list.onkeydown = event => {
    if (!['ArrowDown','ArrowUp'].includes(event.key)) return
    event.preventDefault()
    const row = event.target as HTMLElement
    const next = event.key === 'ArrowDown' ? row.nextElementSibling : row.previousElementSibling
    if (next instanceof HTMLElement) next.focus()
  }
  name.oninput = updateConfirm
  name.onkeydown = event => { if (event.key === 'Enter') confirm.click() }
  modal.onkeydown = event => {
    event.stopPropagation()
    if ((event.metaKey || event.ctrlKey) && event.key === 'l') { event.preventDefault(); address.select() }
    if (event.altKey && event.key === 'ArrowUp') { event.preventDefault(); void navigate(parentOf(current)) }
  }
  let paths: string[] = []
  confirm.onclick = async () => {
    if (saving) {
      const value = name.value.trim()
      if (/[/\\]/.test(value) || value === '.' || value === '..') { status.textContent = t('文件名无效','Invalid name'); return }
      const target = full(value)
      if (await exists(target) && !window.confirm(t('文件已存在，确认覆盖？','Replace existing file?'))) return
      if (!modal.open || target !== full(name.value.trim())) return
      paths = [target]
    } else paths = folder ? [current] : [...selected]
    modal.close()
  }
  cancel.onclick = () => modal.close()
  modal.onclick = event => {
    if (event.target !== modal) return
    const bounds = modal.getBoundingClientRect()
    if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) modal.close()
  }
  const done = new Promise<PickerResult>(resolve => {
    modal.onclose = () => { revision++; modal.remove(); resolve({path:paths[0] ?? null,paths}) }
  })
  document.body.appendChild(modal)
  modal.showModal()
  void navigate(custom ? (saving ? parentOf(requested) : requested) : preferred,true)
  return done
}
