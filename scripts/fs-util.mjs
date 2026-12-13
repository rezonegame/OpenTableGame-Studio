/**
 * 文件复制小工具：手写递归复制，不用 fs.cpSync。
 *
 * 为什么不用 fs.cpSync：Node 24.12.0 在 Windows 上只要**源路径含非 ASCII 字符**
 * （比如中文目录名「资料库」「便携版模板」），fs.cpSync 会把进程直接打崩
 * （退出码 0xC0000409），它不抛异常，try/catch 根本拦不住。
 * 手写递归（readdirSync + copyFileSync）没有这个问题，中文路径也稳。
 */
import fs from 'node:fs'
import path from 'node:path'

/**
 * 递归复制一个文件或目录。
 * @param {string} source 源路径
 * @param {string} target 目标路径
 * @param {{ filter?: (source: string) => boolean }} [options] filter 返回 false 的源路径会被跳过
 */
/**
 * 复制单个文件，遇到 EBUSY/EPERM（文件正被占用或同步盘正在改写）时重试。
 * @param {string} source 源文件
 * @param {string} target 目标文件
 */
function copyFileWithRetry(source, target) {
  for (let attempt = 0; attempt < 6; attempt += 1) {
    try {
      fs.copyFileSync(source, target)
      return
    } catch (error) {
      const code = error && error.code
      if (code !== 'EBUSY' && code !== 'EPERM' && code !== 'EACCES') throw error
      pause(250)
    }
  }
  fs.copyFileSync(source, target)
}

export function copyTree(source, target, options = {}) {
  const filter = options.filter ?? (() => true)
  if (!filter(source)) return
  const stat = fs.lstatSync(source)
  if (stat.isDirectory()) {
    fs.mkdirSync(target, { recursive: true })
    for (const entry of fs.readdirSync(source)) {
      copyTree(path.join(source, entry), path.join(target, entry), options)
    }
    return
  }
  fs.mkdirSync(path.dirname(target), { recursive: true })
  copyFileWithRetry(source, target)
}

/** 复制单个文件，顺带建好目标目录。 */
export function copyFile(source, target) {
  fs.mkdirSync(path.dirname(target), { recursive: true })
  copyFileWithRetry(source, target)
}

/**
 * 递归删除一棵目录树。
 *
 * 为什么不用 fs.rmSync({ recursive: true })：在 OneDrive 同步目录里它会**报成功却没删掉**
 * （目录和文件都还在），表现为"重新打包后程序目录里还留着上一版的旧文件"。
 * 逐个文件先删、再删空目录，并对"同步盘把文件又写回来"的情况重试，实测在同步盘里也稳。
 *
 * @param {string} target 要删除的目录或文件
 */
function pause(milliseconds) {
  const shared = new Int32Array(new SharedArrayBuffer(4))
  Atomics.wait(shared, 0, 0, milliseconds)
}

function removeFile(target) {
  for (let attempt = 0; attempt < 6; attempt += 1) {
    try {
      fs.unlinkSync(target)
      return true
    } catch (error) {
      if (error && error.code === 'ENOENT') return true
      pause(120)
    }
  }
  return !fs.existsSync(target)
}

/**
 * 清空一个目录（保留目录本身，只删里面的东西）。
 *
 * 同步盘经常锁住目录本身（rmdir 会 EBUSY），但里面的文件能删；
 * 替换程序目录时用这个更稳。
 * @param {string} target 目录
 */
export function emptyDirectory(target) {
  if (!fs.existsSync(target)) return
  for (const entry of fs.readdirSync(target)) {
    removeTree(path.join(target, entry))
  }
  const remaining = fs.readdirSync(target)
  if (remaining.length > 0) {
    throw new Error('目录没清空：' + target + '（还剩 ' + remaining.join('、') + '）')
  }
}

export function removeTree(target) {
  for (let round = 0; round < 10; round += 1) {
    if (!fs.existsSync(target)) return
    const stat = fs.lstatSync(target)
    if (!stat.isDirectory()) {
      removeFile(target)
      continue
    }
    for (const entry of fs.readdirSync(target)) {
      removeTree(path.join(target, entry))
    }
    try {
      fs.rmdirSync(target)
    } catch (error) {
      const code = error && error.code
      if (code !== 'ENOTEMPTY' && code !== 'ENOENT' && code !== 'EPERM') throw error
      pause(150)
    }
  }
  if (fs.existsSync(target)) {
    throw new Error('没能删除：' + target + '（文件可能被占用，或同步盘正在改写这个目录）')
  }
}
