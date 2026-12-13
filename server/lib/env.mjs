/**
 * 服务端运行环境：路径常量与跨平台小工具。
 *
 * 职责边界：
 * - 只回答"东西在哪"（软件存储根、内置资源根、用户主目录），不认识任何业务格式。
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))

/** 服务端代码所在目录（程序目录下的 server）。 */
export const serverRoot = path.resolve(here, '..')

/** 程序目录：便携版里叫「程序」，开发目录里是 web-app。 */
export const programRoot = path.resolve(serverRoot, '..')

/** 便携版布局：程序目录叫「程序」时，包根是它的上一级（包根里还放着「资料库」）。 */
export const isPortableLayout = path.basename(programRoot) === '程序'

/** 整个包所在目录：便携版的包根，或开发目录本身。 */
export const packageRoot = isPortableLayout ? path.resolve(programRoot, '..') : programRoot

/** 资料库目录：用户的全部个人数据都落在这里（设置、应用状态、缓存、语言文件、拖放落地文件）。 */
export const libraryRoot = path.join(packageRoot, '资料库')

/**
 * 资料库里的软件存储根：设置、应用状态、缓存、语言文件、拖放落地文件。
 *
 * 目录名沿用上游的 `.opencard`（上游代码写死是 `homeDir()/.opencard`），
 * 便携版把 homeDir 指到资料库，于是这些数据全部落在资料库里面。
 */
export const dataRoot = path.join(libraryRoot, '.opencard')

/**
 * 资料库缺失时的统一提示。
 *
 * 便携版的资料库可能被用户整体拷走或改名。这时应用**不会**自动把它建回来——
 * 悄悄补一个空资料库，会让用户以为自己的数据还在，其实数据躺在旁边那个被改名的目录里。
 */
export const LIBRARY_MISSING_MESSAGE = '没有找到资料库目录，程序不会自动创建它，也不会写入任何个人数据。如果资料库是被拷走或改名的，请把它放回「程序」旁边的「资料库」文件夹；如果确实想在这里从头开始，请点「在这里新建资料库」。'

/** 资料库是否缺失（只有便携版会缺；桌面版没有资料库这个概念）。 */
export function libraryIsMissing() {
  return isPortableLayout && !fs.existsSync(libraryRoot)
}

/** 目标路径是否落在资料库里（含资料库本身）。 */
export function isInsideLibrary(target) {
  return isInside(libraryRoot, path.resolve(String(target)))
}

/** 随应用发布的内置资源（模板、内置资源包）。前端用 resolveResource 取它们。 */
export const resourcesRoot = path.join(serverRoot, 'resources')

/** 前端构建产物目录。 */
export const distRoot = path.join(programRoot, 'app', 'dist')

/** 用户主目录：软件存储 ~/.opencard 就落在这里（仅桌面版布局使用）。 */
export function homeDirectory() {
  return os.homedir()
}

/**
 * 软件存储根：设置、应用状态、缓存、项目索引都落在这里。
 *
 * - 默认与桌面版一致：`~/.opencard`。
 * - 便携版通过环境变量 `OPENCARD_WEB_DATA_DIR` 指向包内目录（相对路径按包根解析），
 *   于是整个文件夹拷走就能带着走；切换只是换一个写入位置，**不会动原来 ~/.opencard 里的数据**。
 */
export function appStorageRoot() {
  const override = String(process.env.OPENCARD_WEB_DATA_DIR ?? '').trim()
  if (override) {
    return path.isAbsolute(override) ? path.resolve(override) : path.resolve(packageRoot, override)
  }
  // 便携版：数据跟着包走，落在资料库里；不写 ~/.opencard，也不在包外留任何个人数据。
  if (isPortableLayout) return dataRoot
  return path.join(homeDirectory(), '.opencard')
}

/** 把任意路径规整成绝对路径并统一分隔符，Windows 上返回反斜杠形式。 */
export function absolutePath(value) {
  return path.resolve(String(value))
}

/** 判断 child 是否位于 parent 之内（用于阻止路径逃逸）。 */
export function isInside(parent, child) {
  const relative = path.relative(path.resolve(parent), path.resolve(child))
  return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative))
}
