export interface SearchResult {
  kind: 'command' | 'recent' | 'file'
  key: string
  title: string
  detail: string
  aliases?: string
}

interface FileEntry {
  key: string
  label: string
  relativePath: string
  isDirectory: boolean
}

function normalize(value: string) {
  return value.toLowerCase().replace(/\\/g, '/')
}

// Only retain the best matches, preserving input order within each rank.
export function quickSearch(query: string, shortcuts: SearchResult[], files: () => Iterable<FileEntry>, limit = 16) {
  const text = normalize(query.trim())
  if (!text) return shortcuts.slice(0, limit)
  const terms = text.split(/\s+/)
  const ranks: SearchResult[][] = [[], [], [], []]
  function consider(title: string, path: string, source: SearchResult | FileEntry) {
    const name = normalize(title)
    const rank = name === text ? 0 : name.startsWith(text) ? 1 : terms.every(term => name.includes(term)) ? 2 : 3
    const bucket = ranks[rank]!
    if (bucket.length >= limit) return
    if (rank === 3) {
      const haystack = name + ' ' + normalize(path)
      if (!terms.every(term => haystack.includes(term))) return
    }
    bucket.push('kind' in source ? source : { kind: 'file', key: source.key, title, detail: path })
  }
  for (const item of shortcuts) consider(item.title, item.aliases ?? item.detail, item)
  for (const entry of files()) {
    if (!entry.isDirectory) consider(entry.label, entry.relativePath, entry)
  }
  return ranks.flat().slice(0, limit)
}
