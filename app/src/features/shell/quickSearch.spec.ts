import { describe, expect, it, vi } from 'vitest'
import { quickSearch, type SearchResult } from './quickSearch'

const commands: SearchResult[] = [
  { kind: 'command', key: 'settings', title: '设置', aliases: 'preferences settings', detail: '命令' },
  { kind: 'command', key: 'export', title: '导出项目', aliases: 'pdf 印刷', detail: '命令' },
]
const file = (label: string, folder = 'cards') => ({
  key: '/project/' + folder + '/' + label, label, relativePath: folder + '/' + label, isDirectory: false,
})

describe('quickSearch', () => {
  it('does not traverse the project on empty queries', () => {
    const entries = vi.fn(() => [])
    expect(quickSearch(' ', commands, entries)).toEqual(commands)
    expect(entries).not.toHaveBeenCalled()
  })
  it('ranks names above path and alias hits and skips directories', () => {
    const entries = () => [file('cat','pdf'), file('card.pdf'), file('pdf note'), file('PDF'), { ...file('pdf'), isDirectory: true }]
    expect(quickSearch('pdf', commands, entries).map(item => item.title))
      .toEqual(['PDF', 'pdf note', 'card.pdf', '导出项目', 'cat'])
  })
  it('supports Chinese aliases and multi-word path queries across platforms', () => {
    expect(quickSearch('印刷', commands, () => [])[0]?.key).toBe('export')
    expect(quickSearch('Cards\\ 12', commands, () => [file('Card 12'), file('Card 13')])[0]?.title).toBe('Card 12')
  })
  it('finds late exact matches after thousands of partial matches', () => {
    const entries = Array.from({ length: 2000 }, (_, n) => file('test-' + n))
    const result = quickSearch('test', [], () => [...entries, file('test')])
    expect(result).toHaveLength(16)
    expect(result[0]?.title).toBe('test')
  })
})
