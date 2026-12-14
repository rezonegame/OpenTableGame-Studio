/**
 * 目录监听：文件变化按批推给前端。
 *
 * 职责边界：
 * - 只报告"哪个路径变了、变了什么"，不解释变化的含义，界面自己决定要不要刷新。
 */
import fs from 'node:fs'
import path from 'node:path'

const BATCH_MS = 120
const BATCH_MAX = 256

let nextId = 1
const watchers = new Map()
const listeners = new Set()

/** 订阅服务端事件流（前端 SSE 用）。 */
export function addEventListener(listener) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** 向所有订阅者广播一个事件。 */
export function emit(event, payload) {
  for (const listener of listeners) {
    try {
      listener(event, payload)
    } catch {
      /* 单个订阅者出错不影响其它人。 */
    }
  }
}

function isIgnored(changedPath) {
  const normalized = changedPath.replace(/\\/g, '/').toLowerCase()
  return normalized.endsWith('/.git') || normalized.includes('/.git/')
}

/** 开始监听一个目录，返回监听 id。 */
export function watchDirectory(root) {
  const id = String(nextId++)
  const pending = new Map()
  const watcher = fs.watch(root, { recursive: true }, (eventType, filename) => {
    if (!filename) return
    const full = path.join(root, String(filename))
    if (isIgnored(full)) return
    const kind = eventType === 'rename' ? 'structure' : 'content'
    const previous = pending.get(full)
    if (previous && previous.kind !== 'content') pending.get(full).kind = 'structure'
    else pending.set(full, { path: full, kind })
    if (pending.size >= BATCH_MAX) flush(id, root, pending)
  })
  watcher.on('error', error => {
    console.warn('[watch]', root, error.message)
    watcher.close()
    watchers.delete(id)
    emit('file-changed', { id, root, changes: [{ path: root, kind: 'structure' }] })
  })
  watchers.set(id, { watcher, root })
  const timer = setInterval(() => flush(id, root, pending), BATCH_MS)
  if (typeof timer.unref === 'function') timer.unref()
  watcher.on('close', () => clearInterval(timer))
  return id
}

function flush(id, root, pending) {
  if (pending.size === 0) return
  const changes = [...pending.values()]
  pending.clear()
  emit('file-changed', { id, root, changes })
}

/** 停止监听。 */
export function stopWatching(id) {
  const entry = watchers.get(id)
  if (!entry) return
  watchers.delete(id)
  try {
    entry.watcher.close()
  } catch {
    /* 已经关闭。 */
  }
}
