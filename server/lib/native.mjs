/**
 * 原生动作：回收站、资源管理器定位、用默认程序打开。
 *
 * 职责边界：
 * - 只做"把一个路径交给操作系统"这三件事，不碰文件内容，不解释路径含义。
 */
import { promisify } from 'node:util'
import { spawn, execFile } from 'node:child_process'
import fs from 'node:fs/promises'
import path from 'node:path'

import { appStorageRoot, libraryIsMissing } from './env.mjs'

const run = promisify(execFile)

export function openCommand(platform, target, reveal = false) {
  if (platform === 'darwin') return ['open', reveal ? ['-R', target] : [target]]
  return ['xdg-open', [reveal ? path.dirname(target) : target]]
}

function runDetached(command, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { detached: true, stdio: 'ignore', windowsHide: true })
    child.once('error', reject)
    child.once('spawn', () => { child.unref(); resolve() })
  })
}

async function runPowerShell(script) {
  return new Promise((resolve, reject) => {
    const child = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', script], {
      windowsHide: true,
    })
    let stderr = ''
    child.stderr.on('data', chunk => { stderr += String(chunk) })
    child.on('error', reject)
    child.on('close', code => {
      if (code === 0) resolve('')
      else reject(new Error(stderr.trim() || `powershell exited with code ${code}`))
    })
  })
}

/**
 * 移到回收站。桌面版用 Rust 的 trash crate，Web 版走 Windows 回收站 API；
 * 失败时退回到"移到临时目录"，不直接删除用户文件。
 */
export async function trashPath(target) {
  const absolute = path.resolve(target)
  await fs.lstat(absolute)
  const script = [
    "Add-Type -AssemblyName Microsoft.VisualBasic",
    "$item = Get-Item -LiteralPath '" + absolute.replace(/'/g, "''") + "' -Force",
    "if ($item.PSIsContainer) {",
    "  [Microsoft.VisualBasic.FileIO.FileSystem]::DeleteDirectory('" + absolute.replace(/'/g, "''") + "', 'OnlyErrorDialogs', 'SendToRecycleBin')",
    "} else {",
    "  [Microsoft.VisualBasic.FileIO.FileSystem]::DeleteFile('" + absolute.replace(/'/g, "''") + "', 'OnlyErrorDialogs', 'SendToRecycleBin')",
    "}",
  ].join('\n')
  try {
    if (process.platform === 'darwin') {
      await run('osascript', ['-e', 'on run argv', '-e', 'set itemPath to POSIX file (item 1 of argv) as alias', '-e', 'tell application "Finder" to delete itemPath', '-e', 'end run', absolute])
    } else if (process.platform === 'linux') {
      await run('gio', ['trash', absolute])
    } else await runPowerShell(script)
    return
  } catch (error) {
    // 回收站 API 不可用时的兜底：移到数据目录里的 trash（仍在包内，不往 %TEMP% 写用户数据）。
    // 资料库缺失时不能建这个兜底目录——那会把空资料库变出来。
    if (libraryIsMissing()) {
      throw new Error('系统回收站不可用，且资料库目录不存在，无法在包内暂存这个文件：' + String(error?.message ?? error))
    }
    const fallback = path.join(appStorageRoot(), 'trash', `${Date.now()}-${path.basename(absolute)}`)
    await fs.mkdir(path.dirname(fallback), { recursive: true })
    await fs.rename(absolute, fallback).catch(async error => {
      throw new Error(`无法把 "${absolute}" 移到回收站：${error.message}`)
    })
  }
}

/** 在系统文件管理器里定位到该文件。 */
export async function revealPath(target) {
  const absolute = path.resolve(target)
  await fs.lstat(absolute)
  if (process.platform === 'win32') {
    await runDetached('explorer.exe', ['/select,', absolute])
    return
  }
  const [command, args] = openCommand(process.platform, absolute, true)
  await runDetached(command, args)
}

/** 用系统默认程序打开该文件。 */
export async function openPath(target) {
  const absolute = path.resolve(target)
  await fs.lstat(absolute)
  if (process.platform === 'win32') {
    await runPowerShell(`Start-Process -FilePath '${absolute.replace(/'/g, "''")}'`)
    return
  }
  const [command, args] = openCommand(process.platform, absolute)
  await runDetached(command, args)
}

/** 统计若干目录占用的字节数（递归）。目录不存在按 0 计。 */
export async function measureDirectories(directories) {
  const result = []
  for (const directory of directories) {
    result.push(await measureDirectory(directory))
  }
  return result
}

async function measureDirectory(directory) {
  let total = 0
  let entries
  try {
    entries = await fs.readdir(directory, { withFileTypes: true })
  } catch {
    return 0
  }
  for (const entry of entries) {
    const full = path.join(directory, entry.name)
    if (entry.isDirectory()) {
      total += await measureDirectory(full)
      continue
    }
    try {
      const stat = await fs.stat(full)
      total += stat.size
    } catch {
      /* 文件在遍历途中消失：按 0 计。 */
    }
  }
  return total
}
