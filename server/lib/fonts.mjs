/**
 * 服务端系统字体枚举：扫描本机字体目录，手写解析 sfnt/TTC，产出字面清单与字系清单。
 *
 * 职责边界：
 * - 只回答"本机装了哪些字体"（字面 family/faceName/path/index/weight/italic 与去重字系列表）。
 * - 不复制字体、不写项目目录、不决定项目字体槽位归属，那属于前端导入流程。
 * - 零第三方依赖，所有字体格式解析在本文件内手写完成。
 *
 * 实现要点：
 * - 只读取 name / OS/2 / head 三张表，不整文件读入：字体目录合计有数 GB 体积，
 *   整读会把枚举拖到几十秒，按表读则只需几十 MB。
 * - 任何单个文件的读取或解析失败都只跳过该文件，不影响整体枚举结果。
 */
import { open, opendir } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

/** 只处理这四种扩展名的字体文件，其余一律忽略。 */
const FONT_FILE_EXTENSIONS = new Set(['.ttf', '.otf', '.ttc', '.otc'])

/** 同时打开的字体文件数：控制内存占用与磁盘并发。 */
const READ_CONCURRENCY = 8

/** name 表里的 nameID。 */
const NAME_ID_FAMILY = 1
const NAME_ID_SUBFAMILY = 2
const NAME_ID_POSTSCRIPT = 6
const NAME_ID_TYPO_FAMILY = 16
const NAME_ID_TYPO_SUBFAMILY = 17

/** 简体中文（zh-CN）与英文（en-US）的 Windows 语言 ID。 */
const LANGUAGE_ZH_CN = 0x0804
const LANGUAGE_EN_US = 0x0409

/** 解析这些表各自需要的字节数：OS/2 的 fsSelection 在偏移 62，head 的 macStyle 在偏移 44。 */
const TABLE_READ_SIZE = new Map([['OS/2', 64], ['head', 46]])

/** 字重取值范围，超出范围的值按边界收敛。 */
const MIN_WEIGHT = 100
const MAX_WEIGHT = 900

/** 子族名到字重的映射；顺序即优先级，ExtraBold 必须排在 Bold 之前。 */
const WEIGHT_BY_SUBFAMILY = [
  [/thin|hairline/i, 100],
  [/extralight|ultralight/i, 200],
  [/light/i, 300],
  [/medium/i, 500],
  [/semibold|demibold/i, 600],
  [/extrabold|ultrabold/i, 800],
  [/black|heavy/i, 900],
  [/bold/i, 700]
]

/** 字体目录：系统字体与用户安装字体（后者可能不存在）。 */
export function fontDirectories(platform = process.platform) {
  const home = os.homedir()
  if (platform === 'darwin') return ['/System/Library/Fonts', '/Library/Fonts', path.join(home, 'Library/Fonts')]
  if (platform === 'linux') {
    const roots = (process.env.XDG_DATA_DIRS || '/usr/local/share:/usr/share').split(':').filter(dir => path.isAbsolute(dir))
    return [...new Set([...roots.map(dir => path.join(dir, 'fonts')), path.join(process.env.XDG_DATA_HOME || path.join(home, '.local/share'), 'fonts'), path.join(home, '.fonts')])]
  }
  const windowsRoot = process.env.SystemRoot || process.env.windir || 'C:\\Windows'
  const localAppData = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local')
  return [
    path.join(windowsRoot, 'Fonts'),
    path.join(localAppData, 'Microsoft', 'Windows', 'Fonts')
  ]
}

/** 列出目录下的字体文件；目录不存在或读不到时返回空列表。 */
async function listFontFiles(directory) {
  const files = []
  let dir
  try {
    dir = await opendir(directory)
  } catch {
    return files
  }
  try {
    for await (const entry of dir) {
      if (entry.isDirectory()) {
        for (const file of await listFontFiles(path.join(directory, entry.name))) files.push(file)
        continue
      }
      // Windows 字体目录里存在指向用户字体的重解析点，符号链接也要收
      if (!entry.isFile() && !entry.isSymbolicLink()) continue
      if (!FONT_FILE_EXTENSIONS.has(path.extname(entry.name).toLowerCase())) continue
      files.push(path.join(directory, entry.name))
    }
  } catch {
    // 目录枚举中途失败时保留已收集到的文件
  }
  return files
}

/** 读取一段表数据；越界或读不到时返回 null。 */
async function readTableBytes(handle, fileSize, offset, length, needed) {
  if (offset >= fileSize || length === 0) return null
  const available = Math.min(fileSize - offset, length)
  const size = Math.min(available, needed ?? available)
  if (size <= 0) return null
  const buffer = Buffer.alloc(size)
  const result = await handle.read(buffer, 0, size, offset)
  if (result.bytesRead <= 0) return null
  return result.bytesRead === size ? buffer : buffer.subarray(0, result.bytesRead)
}

/** 按平台编码解码 name 表的字符串。 */
function decodeNameString(slice, platformID) {
  // Macintosh 平台按单字节 latin1 近似读取
  if (platformID === 1 || platformID === 2) return slice.toString('latin1')
  // Windows 与 Unicode 平台统一按 UTF-16BE 存储，转成小端再交给 Node 解码
  const even = slice.length % 2 === 1 ? slice.subarray(0, slice.length - 1) : slice
  const swapped = Buffer.from(even)
  swapped.swap16()
  return swapped.toString('utf16le')
}

/** 解析 name 表的全部记录；损坏的记录直接跳过。 */
function readNameRecords(table) {
  if (table.length < 6) return []
  const count = table.readUInt16BE(2)
  const stringOffset = table.readUInt16BE(4)
  const records = []
  for (let index = 0; index < count; index += 1) {
    const record = 6 + index * 12
    if (record + 12 > table.length) break
    const platformID = table.readUInt16BE(record)
    const encodingID = table.readUInt16BE(record + 2)
    const languageID = table.readUInt16BE(record + 4)
    const nameID = table.readUInt16BE(record + 6)
    const length = table.readUInt16BE(record + 8)
    const offset = table.readUInt16BE(record + 10)
    const start = stringOffset + offset
    const end = start + length
    if (length === 0 || end > table.length) continue
    records.push({
      platformID,
      encodingID,
      languageID,
      nameID,
      value: decodeNameString(table.subarray(start, end), platformID)
    })
  }
  return records
}

/** 名字记录的语言偏好：简体中文 > 英文 > 其它 Windows 记录 > Macintosh。 */
function nameLanguageScore(record) {
  if (record.platformID === 3) {
    if (record.languageID === LANGUAGE_ZH_CN) return 4
    if (record.languageID === LANGUAGE_EN_US) return 3
    return 2
  }
  if (record.platformID === 0) return 1
  return 0
}

/** 在同一 nameID 的多条记录里挑一个名字；中文优先，没有中文再回落英文。 */
function pickName(records, nameID) {
  let picked = ''
  let bestScore = -1
  for (const record of records) {
    if (record.nameID !== nameID) continue
    const value = record.value.trim()
    // 以 @ 开头的名字是 PostScript 私有名，不适合作为展示名
    if (!value || value.startsWith('@')) continue
    const score = nameLanguageScore(record)
    if (score > bestScore) {
      bestScore = score
      picked = value
    }
  }
  return picked
}

/** 家族名：优先 typographic family（nameID 16），其次 nameID 1。 */
function resolveFamily(records) {
  return pickName(records, NAME_ID_TYPO_FAMILY) || pickName(records, NAME_ID_FAMILY)
}

/** 子族名：优先 typographic subfamily（nameID 17），但它写死为 Regular 时用 nameID 2。 */
function resolveSubfamily(records) {
  const typographic = pickName(records, NAME_ID_TYPO_SUBFAMILY)
  const legacy = pickName(records, NAME_ID_SUBFAMILY)
  if (!typographic) return legacy
  if (/^regular$/i.test(typographic) && legacy && !/^regular$/i.test(legacy)) return legacy
  return typographic
}

/** 解析 OS/2 表内容：usWeightClass 在偏移 4，fsSelection 在偏移 62。 */
function readOs2Table(table) {
  if (!table || table.length < 6) return null
  return {
    weight: table.readUInt16BE(4),
    // fsSelection 只在表长足够时存在
    fsSelection: table.length >= 64 ? table.readUInt16BE(62) : 0
  }
}

/** 解析 head 表内容：macStyle 在偏移 44，第 1 位是 Bold。 */
function readHeadTable(table) {
  if (!table || table.length < 46) return null
  return { macStyle: table.readUInt16BE(44) }
}

/** 按子族名推断字重；识别不出时返回 0。 */
function inferWeightFromSubfamily(subfamily) {
  for (const [pattern, weight] of WEIGHT_BY_SUBFAMILY) {
    if (pattern.test(subfamily)) return weight
  }
  return 0
}

/** 定字重：OS/2 的 usWeightClass 优先，缺失时用子族名与 head 的 Bold 位补全。 */
function resolveWeight(os2, head, subfamily) {
  const inferred = inferWeightFromSubfamily(subfamily)
  const bold = head ? (head.macStyle & 0x0002) !== 0 : false
  const declared = os2 ? os2.weight : 0
  if (declared >= MIN_WEIGHT && declared <= 1000) {
    // 个别字体把所有字面的 usWeightClass 都写成 400，用子族名与 Bold 位修正
    if (bold && declared < 600 && /bold/i.test(subfamily)) return 700
    return Math.min(declared, MAX_WEIGHT)
  }
  if (bold && inferred === 0) return 700
  return inferred || 400
}

/** 定斜体：OS/2 的 fsSelection 第 0 位，或子族名里含 Italic/Oblique。 */
function resolveItalic(os2, subfamily) {
  if (os2 && (os2.fsSelection & 0x0001) !== 0) return true
  return /italic|oblique/i.test(subfamily)
}

/** 读取 sfnt 头的表目录，返回 tag 到 { offset, length } 的映射。 */
async function readTableDirectory(handle, base, fileSize) {
  const header = Buffer.alloc(12)
  const headerResult = await handle.read(header, 0, 12, base)
  if (headerResult.bytesRead < 12) return null
  const numTables = header.readUInt16BE(4)
  if (numTables === 0) return null
  const directory = Buffer.alloc(numTables * 16)
  const directoryResult = await handle.read(directory, 0, numTables * 16, base + 12)
  if (directoryResult.bytesRead < 12) return null
  const tables = new Map()
  for (let index = 0; index < numTables; index += 1) {
    const record = index * 16
    const tag = directory.toString('latin1', record, record + 4)
    tables.set(tag, {
      offset: directory.readUInt32BE(record + 8),
      length: directory.readUInt32BE(record + 12)
    })
  }
  return tables
}

/** 解析一个 sfnt 字面；缺关键表时返回 null。 */
async function parseFace(handle, base, index, filePath, fileSize) {
  const tables = await readTableDirectory(handle, base, fileSize)
  if (!tables) return null
  const nameTable = tables.get('name')
  if (!nameTable) return null
  const nameBuffer = await readTableBytes(handle, fileSize, nameTable.offset, nameTable.length)
  if (!nameBuffer) return null
  const records = readNameRecords(nameBuffer)
  const family = resolveFamily(records)
  if (!family) return null
  const subfamily = resolveSubfamily(records)
  const faceName = pickName(records, NAME_ID_POSTSCRIPT) || [family, subfamily].filter(Boolean).join('-')
  const os2Table = tables.get('OS/2')
  const headTable = tables.get('head')
  const os2 = os2Table
    ? readOs2Table(await readTableBytes(handle, fileSize, os2Table.offset, os2Table.length, TABLE_READ_SIZE.get('OS/2')))
    : null
  const head = headTable
    ? readHeadTable(await readTableBytes(handle, fileSize, headTable.offset, headTable.length, TABLE_READ_SIZE.get('head')))
    : null
  return {
    family,
    faceName,
    path: filePath,
    index,
    weight: resolveWeight(os2, head, subfamily),
    italic: resolveItalic(os2, subfamily)
  }
}

/** 解析 TTC/OTC 集合：每个字面一个 sfnt 头，序号即集合内下标。 */
async function parseFontCollection(handle, filePath, fileSize, numFonts) {
  const faces = []
  const offsets = Buffer.alloc(numFonts * 4)
  const result = await handle.read(offsets, 0, numFonts * 4, 12)
  for (let index = 0; index < numFonts; index += 1) {
    if ((index + 1) * 4 > result.bytesRead) break
    const base = offsets.readUInt32BE(index * 4)
    if (base + 12 > fileSize) continue
    const face = await parseFace(handle, base, index, filePath, fileSize)
    if (face) faces.push(face)
  }
  return faces
}

/** 解析一个字体文件；不是可识别字体格式时返回空列表。 */
async function parseFontFile(handle, filePath, fileSize) {
  const header = Buffer.alloc(12)
  const result = await handle.read(header, 0, 12, 0)
  if (result.bytesRead < 12) return []
  const tag = header.toString('latin1', 0, 4)
  if (tag === 'ttcf') {
    const numFonts = header.readUInt32BE(8)
    if (numFonts === 0 || numFonts > 4096) return []
    return parseFontCollection(handle, filePath, fileSize, numFonts)
  }
  // 单字面 sfnt：版本 0x00010000、TrueType 'true'、CFF 'OTTO'、旧式 'typ1'
  if (header.readUInt32BE(0) === 0x00010000 || tag === 'true' || tag === 'OTTO' || tag === 'typ1') {
    const face = await parseFace(handle, 0, 0, filePath, fileSize)
    return face ? [face] : []
  }
  return []
}

/**
 * 枚举本机已安装的字体字面。
 * 返回每个字面的 family/faceName/path/index/weight/italic；读取或解析失败的文件被跳过。
 */
export async function listSystemFonts() {
  const files = []
  for (const directory of fontDirectories()) {
    const found = await listFontFiles(directory)
    for (const file of found) files.push(file)
  }
  // 按文件索引落位，保证并发读取后输出顺序稳定
  const results = new Array(files.length)
  let cursor = 0
  const workerCount = Math.min(READ_CONCURRENCY, files.length)
  const workers = Array.from({ length: workerCount }, async () => {
    while (cursor < files.length) {
      const fileIndex = cursor
      cursor += 1
      const file = files[fileIndex]
      let handle
      try {
        handle = await open(file, 'r')
        const stats = await handle.stat()
        results[fileIndex] = await parseFontFile(handle, file, stats.size)
      } catch {
        // 单个坏文件不影响整体枚举
        results[fileIndex] = []
      } finally {
        // 用完立刻关闭句柄，不留文件描述符
        if (handle) await handle.close().catch(() => {})
      }
    }
  })
  await Promise.all(workers)
  return results.flat()
}

/**
 * 枚举本机字体家族名（去重后按名称排序）。
 * 与桌面版 list_system_font_families 语义一致：同一字系的多个字面只出现一次。
 */
export async function listSystemFontFamilies() {
  const faces = await listSystemFonts()
  const families = new Set()
  for (const face of faces) {
    const name = face.family.trim()
    if (name) families.add(name)
  }
  return [...families].sort((left, right) => left.localeCompare(right))
}
