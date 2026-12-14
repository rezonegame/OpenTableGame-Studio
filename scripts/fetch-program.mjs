import fs from 'node:fs'
import path from 'node:path'
import { readZip } from '../server/lib/zip.mjs'

// GitHub archives contain one top-level directory. Only extract program files.
export function unpackProgram(bytes, directory, folders, files) {
  let remaining = 256 * 1024 * 1024
  for (const entry of readZip(bytes)) {
    const parts = entry.path.split('/').slice(1)
    const relative = parts.join('/')
    if (!relative || relative.endsWith('/')) continue
    if (!files.includes(relative) && !folders.some(name => relative.startsWith(name + '/'))) continue
    if (parts.some(p => !p || p === '.' || p === '..' || /[\\:\0]|[. ]$/.test(p))) throw Error('更新包路径无效')
    if ((remaining -= entry.size) < 0) throw Error('更新包超过大小限制')
    const file = path.join(directory, ...parts)
    fs.mkdirSync(path.dirname(file), {recursive:true})
    fs.writeFileSync(file, entry.read(), {flag:'wx', mode:relative.endsWith('.sh') ? 0o755 : 0o644})
  }
}

export async function githubProgram(remote, branch, directory, folders, files) {
  const match = /^https:\/\/github\.com\/([\w.-]+)\/([\w.-]+?)(?:\.git)?\/?$/.exec(remote)
  if (!match) return false
  const url = 'https://codeload.github.com/' + match[1] + '/' + match[2] + '/zip/refs/heads/' + encodeURIComponent(branch)
  const response = await fetch(url, { signal: AbortSignal.timeout(180000) })
  if (!response.ok) throw Error('下载更新失败 HTTP ' + response.status)
  const chunks = []
  let size = 0
  for await (const bytes of response.body) {
    if ((size += bytes.length) > 128 * 1024 * 1024) throw Error('更新包过大')
    chunks.push(bytes)
  }
  unpackProgram(Buffer.concat(chunks), directory, folders, files)
  return true
}
