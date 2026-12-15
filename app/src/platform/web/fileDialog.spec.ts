import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { pickPath } from './fileDialog'
import { readDir } from './fs'

vi.mock('./http', () => ({ serverEnvironment: async () => ({ homeDir: '/test', platform: 'linux' }) }))
vi.mock('./fs', () => ({ roots: async () => [], exists: async () => false, readDir: vi.fn() }))
const rows = () => document.querySelectorAll<HTMLButtonElement>('.oc-web-dialog-row')
const button = (selector: string) => document.querySelector<HTMLButtonElement>('.oc-web-dialog ' + selector)!
const entries = Array.from({ length: 121 }, (_, i) => ({
  name: 'file' + i + '.txt', isDirectory: false, isFile: true, isSymlink: false,
}))

describe('portable file dialog', () => {
  const proto = HTMLDialogElement.prototype
  const native = Object.getOwnPropertyDescriptors(proto)
  beforeEach(() => {
    vi.mocked(readDir).mockResolvedValue([...entries])
    proto.showModal = function () { this.open = true }
    proto.close = function () {
      this.open = false
      this.dispatchEvent(new Event('close'))
    }
  })
  afterEach(() => {
    document.querySelector('dialog')?.close()
    for (const name of ['showModal', 'close'] as const) {
      if (native[name]) Object.defineProperty(proto, name, native[name])
      else Reflect.deleteProperty(proto, name)
    }
  })

  it('preserves multiple selections across pages and filters without replacing clicked rows', async () => {
    const result = pickPath({ mode: 'open', multiple: true })
    await vi.waitFor(() => expect(rows()).toHaveLength(60))
    const first = rows()[0]!
    first.click()
    expect(rows()[0]).toBe(first)
    button('.picker-pages button:last-child').click()
    rows()[0]!.click()
    const search = document.querySelector<HTMLInputElement>('.oc-web-dialog [type=search]')!
    search.value = '120'
    search.dispatchEvent(new Event('input'))
    expect(rows()).toHaveLength(1)
    rows()[0]!.click()
    button('.primary').click()
    expect((await result).paths).toEqual(['/test/file0.txt', '/test/file60.txt', '/test/file120.txt'])
  })

  it('allows selecting a directory with no subdirectories', async () => {
    vi.mocked(readDir).mockResolvedValue([])
    const result = pickPath({ mode: 'open', directory: true })
    await vi.waitFor(() => expect(document.querySelector('.picker-empty')).toBeTruthy())
    expect(readDir).toHaveBeenCalledWith('/test', { foldersOnly: true })
    button('.primary').click()
    expect((await result).path).toBe('/test')
  })

  it('does not submit a save during input method composition', async () => {
    const result = pickPath({ mode: 'save', defaultPath: '/test/样例.txt' })
    await vi.waitFor(() => expect(rows()).toHaveLength(60))
    const name = document.querySelector<HTMLInputElement>('.oc-web-dialog footer input')!
    name.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', isComposing: true, bubbles: true }))
    await Promise.resolve()
    expect(document.querySelector('dialog')?.open).toBe(true)
    button('.primary').click()
    expect((await result).path).toBe('/test/样例.txt')
  })
})
