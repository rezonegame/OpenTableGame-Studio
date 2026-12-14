import type { ServerEnvironment } from './http'

type Roots = Pick<ServerEnvironment, 'libraryRoot' | 'projectRoot'>
const normalized = (path: string) => path.replace(/\\/g, '/').replace(/\/+$/, '')

// Never guess a mount point from the last folder name. Only rebase known roots.
export function rebasePath(path: string, before: Roots, after: Roots): string {
  const value = normalized(path)
  const roots = [before.projectRoot, before.libraryRoot]
    .map((root, i) => [root, i === 0 ? after.projectRoot : after.libraryRoot])
    .filter(([old, current]) => old && current && normalized(old))
    .sort(([a], [b]) => b!.length - a!.length)
  for (const [old, current] of roots) {
    const previous = normalized(old!)
    const windows = /^(?:[A-Za-z]:|\/\/)/.test(previous)
    const prefix = value.slice(0, previous.length)
    if ((windows ? prefix.toLowerCase() !== previous.toLowerCase() : prefix !== previous)
        || (value.length > previous.length && value[previous.length] !== '/')) continue
    const suffix = value.slice(previous.length)
    if (suffix.split('/').some(part => part === '..' || part === '.')) return path
    return normalized(current!) + suffix
  }
  return path
}

export function restoreRoots(values: Record<string, unknown>, env: Roots) {
  const previous = values.portableRoots as Roots | undefined
  const state = values['app-state'] as { projects?: { recent?: string[], lastParentPath?: string, workspaces?: Record<string, unknown> } } | undefined
  const projects = state?.projects
  if (!projects || !previous || [previous.libraryRoot, previous.projectRoot].some(p => p != null && typeof p !== 'string')) return
  const move = (p: string) => typeof p === 'string' ? rebasePath(p, previous, env) : p
  if (projects.lastParentPath) projects.lastParentPath = move(projects.lastParentPath)
  if (Array.isArray(projects.recent)) projects.recent = projects.recent.map(move)
  if (projects.workspaces) projects.workspaces = Object.fromEntries(Object.entries(projects.workspaces).map(([p, v]) => [move(p), v]))
}
