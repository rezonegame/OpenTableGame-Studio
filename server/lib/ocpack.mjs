/**
 * ocpack.mjs —— .ocpack 资源包的读取、解开、打包与缓存维护。
 *
 * 职责：把 zip 容器翻译成"资源包"的语义：
 *   - 清单（.opencard/manifest.json）与指纹纸条（.opencard/fingerprint.txt）；
 *   - 内容指纹：包内所有文件（纸条自己除外）按包内路径排序后算出的 sha256；
 *   - 解包缓存：<缓存根>/<指纹>/，先解到临时目录再改名，保证目录要么完整要么不存在；
 *   - 使用印记（.used.<指纹>）与缓存回收（清临时目录、清无主印记、按最久未用淘汰）。
 *
 * 边界：不碰项目存储、索引与界面；zip 格式本身的细节见 zip.mjs。
 *
 * 与桌面版（Rust）的字节级兼容约定：
 *   - 内容指纹 = sha256(域标签 + 每条"路径长度 u64 BE | 路径 | 内容长度 u64 BE | 内容")，
 *     路径按 UTF-8 字节升序排序，指纹纸条自己排除在外；
 *   - 清单 JSON 是紧凑格式（无空格），对象键按字典序递归排序（serde_json 的 BTreeMap 行为）；
 *   - 打包时条目按包内路径 UTF-8 字节升序排序后写入，指纹纸条最后写。
 */

import { createHash } from 'node:crypto';
import path from 'node:path';
import fsp from 'node:fs/promises';
import { randomBytes } from 'node:crypto';

import { readZip, writeZip } from './zip.mjs';

/** 清单：包对外的全部自述（我是谁、公开哪些字体与图标）。 */
export const MANIFEST_PATH = '.opencard/manifest.json';
/** 指纹纸条：一行裸的 64 位十六进制。它自己必须排除在内容哈希之外。 */
export const FINGERPRINT_PATH = '.opencard/fingerprint.txt';

/** 内容哈希的域分隔标签。末尾的版本位随哈希输入集合变化而递增，这里是 v3。 */
const CONTENT_HASH_TAG = Buffer.from('opencard-resource-package-content\0v3\n', 'utf8');

/** 缓存根下的两类内部文件：使用印记与解包临时目录。 */
const USED_PREFIX = '.used.';
const STAGING_PREFIX = '.unpack-';

const MAX_ENTRY_BYTES = 100 * 1024 * 1024;
const MAX_UNPACKED_BYTES = 512 * 1024 * 1024;
const MAX_MANIFEST_BYTES = 1024 * 1024;
const MAX_FINGERPRINT_BYTES = 4096;
const MAX_PATH_BYTES = 512;

/** 大小写不敏感比较：与 Rust 的 eq_ignore_ascii_case 对齐。 */
function asciiLower(value) {
  let result = '';
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index);
    result += code >= 65 && code <= 90 ? String.fromCharCode(code + 32) : value[index];
  }
  return result;
}

/** 按 UTF-8 字节比较：与 Rust 的 str::cmp（逐字节）一致。 */
function compareUtf8(left, right) {
  return Buffer.compare(Buffer.from(left, 'utf8'), Buffer.from(right, 'utf8'));
}

function isFingerprint(value) {
  return typeof value === 'string' && value.length === 64 && /^[0-9a-fA-F]{64}$/.test(value);
}

function parseFingerprint(text) {
  if (typeof text !== 'string') return null;
  const value = text.trim();
  return isFingerprint(value) ? asciiLower(value) : null;
}

/**
 * 包内路径的安全规则：不为空、不以 / 开头、不含反斜杠、每段都不是 . 或 ..、
 * 也不含控制字符与冒号（Windows 上是路径陷阱）。目录条目（以 / 结尾）直接拒绝。
 */
function validateArchivePath(value) {
  if (typeof value !== 'string' || value.length === 0) throw new Error('资源包里的路径为空');
  if (value.endsWith('/')) throw new Error(`资源包里不能有目录条目：${value}`);
  if (value.startsWith('/')) throw new Error(`资源包里的路径不安全：${value}`);
  if (value.includes('\\')) throw new Error(`资源包里的路径不安全：${value}`);
  if (Buffer.byteLength(value, 'utf8') > MAX_PATH_BYTES) throw new Error(`资源包里的路径太长：${value}`);
  for (const segment of value.split('/')) {
    if (segment === '' || segment === '.' || segment === '..') {
      throw new Error(`资源包里的路径不安全：${value}`);
    }
    if (segment.includes(':') || /[\u0000-\u001f\u007f]/.test(segment)) {
      throw new Error(`资源包里的路径不安全：${value}`);
    }
  }
  return value;
}

/** 解析后必须仍在 root 之内：解包时防止路径逃逸。 */
function resolveInside(root, entryPath) {
  const resolved = path.resolve(root, entryPath);
  const prefix = root.endsWith(path.sep) ? root : root + path.sep;
  if (!resolved.startsWith(prefix)) throw new Error(`资源包里的路径越界：${entryPath}`);
  return resolved;
}

/**
 * 内容哈希里一条条目的开头：路径长度 u64 BE | 路径 | 内容长度 u64 BE。
 * 打包与校验共用这一份，规则不会两边各写一遍。
 */
function hashEntryPreamble(digest, pathBytes, size) {
  const pathLength = Buffer.alloc(8);
  pathLength.writeBigUInt64BE(BigInt(pathBytes.length), 0);
  digest.update(pathLength);
  digest.update(pathBytes);
  const contentLength = Buffer.alloc(8);
  contentLength.writeBigUInt64BE(BigInt(size), 0);
  digest.update(contentLength);
}

/**
 * 包内所有文件内容的哈希：域标签 + 按包内路径排序的逐条前导与内容。
 * 指纹纸条按路径排除在外 —— 它记录的就是这个值。
 */
function computeContentFingerprint(items) {
  const hashed = items
    .filter((item) => asciiLower(item.archivePath) !== FINGERPRINT_PATH)
    .sort((left, right) => compareUtf8(left.archivePath, right.archivePath));
  const digest = createHash('sha256');
  digest.update(CONTENT_HASH_TAG);
  for (const item of hashed) {
    const pathBytes = Buffer.from(item.archivePath, 'utf8');
    hashEntryPreamble(digest, pathBytes, item.data.length);
    digest.update(item.data);
  }
  return digest.digest('hex');
}

/** 打开一个包：读 zip、做路径与重复检查、取出清单与纸条，并重算指纹对账。 */
async function openPackage(sourcePath) {
  if (typeof sourcePath !== 'string' || sourcePath.length === 0) throw new Error('资源包路径不能为空');
  let buffer;
  try {
    buffer = await fsp.readFile(sourcePath);
  } catch (error) {
    throw new Error(`无法读取资源包：${error.message}`);
  }

  const zipEntries = readZip(buffer);
  if (zipEntries.length === 0) throw new Error('资源包里没有任何条目');

  const identities = new Set();
  const entries = [];
  let manifestEntry = null;
  let fingerprintEntry = null;
  let totalBytes = 0;

  for (const entry of zipEntries) {
    // 显式目录条目与符号链接一律拒绝：解包时它们要么写不出，要么会写出链接。
    if (entry.path.endsWith('/')) throw new Error('资源包里不能有目录条目');
    if ((entry.versionMadeBy >> 8) === 3) {
      const unixMode = entry.externalAttributes >>> 16;
      if ((unixMode & 0o170000) === 0o120000) throw new Error('资源包里不能有符号链接条目');
    }
    validateArchivePath(entry.path);
    const identity = asciiLower(entry.path);
    if (identities.has(identity)) throw new Error(`资源包里出现了重复的路径：${entry.path}`);
    identities.add(identity);
    if (entry.size > MAX_ENTRY_BYTES) throw new Error(`资源包里的文件太大：${entry.path}`);
    totalBytes += entry.size;
    if (totalBytes > MAX_UNPACKED_BYTES) throw new Error('资源包解开后的总大小超过上限');

    const item = { archivePath: entry.path, entry };
    entries.push(item);
    if (identity === MANIFEST_PATH) {
      if (entry.size > MAX_MANIFEST_BYTES) throw new Error('资源包的清单太大');
      manifestEntry = item;
    } else if (identity === FINGERPRINT_PATH) {
      if (entry.size > MAX_FINGERPRINT_BYTES) throw new Error('资源包的指纹纸条太大');
      fingerprintEntry = item;
    }
  }

  if (!manifestEntry) throw new Error('资源包缺少清单');
  if (!fingerprintEntry) throw new Error('资源包缺少指纹纸条');

  const manifestJson = manifestEntry.entry.read().toString('utf8');
  const declared = parseFingerprint(fingerprintEntry.entry.read().toString('utf8'));
  if (!declared) throw new Error('资源包的指纹纸条格式不对');

  // 纸条是声明，重算是核对：这一步才让"指纹 = 内容"成立。
  const items = entries.map((item) => ({ archivePath: item.archivePath, data: item.entry.read() }));
  const recomputed = computeContentFingerprint(items);
  if (recomputed !== declared) throw new Error('资源包内容与指纹不符');

  return { entries, items, manifestJson, fingerprint: declared, manifestEntry, fingerprintEntry };
}

/**
 * 读一个包：只给出"包是谁、指纹是什么"，不解开归档。
 * 指纹纸条在这里被重算核对过，所以它是证明而不只是声明。
 */
export async function readPackage(sourcePath) {
  const pkg = await openPackage(sourcePath);
  return { manifestJson: pkg.manifestJson, fingerprint: pkg.fingerprint };
}

/** 读清单里自述的封面：只多读封面那一个条目。 */
export async function readPackageCover(sourcePath) {
  const pkg = await openPackage(sourcePath);
  let manifest;
  try {
    manifest = JSON.parse(pkg.manifestJson);
  } catch {
    throw new Error('资源包的清单不是合法的 JSON');
  }
  const cover = typeof manifest?.cover === 'string' ? manifest.cover.trim() : '';
  // 桌面版在找不到封面时返回空字节（前端据此显示"没有封面"），这里保持一致。
  if (!cover) return Buffer.alloc(0);
  const target = pkg.entries.find((item) => asciiLower(item.archivePath) === asciiLower(cover));
  if (!target) return Buffer.alloc(0);
  return target.entry.read();
}

/** 记下"这个包刚被用到"：写在文件内容里，非空写入才一定会刷新修改时间。 */
async function markUsed(root, fingerprint) {
  try {
    await fsp.writeFile(path.join(root, `${USED_PREFIX}${fingerprint}`), String(Date.now()), 'utf8');
  } catch {
    // 写不进去不算失败 —— 最坏只是清理时先删它。
  }
}

/** 已经解开的目录是否完整可用。 */
async function inspectUnpacked(target, pkg) {
  let stats;
  try {
    stats = await fsp.stat(target);
  } catch {
    return 'missing';
  }
  if (!stats.isDirectory()) return 'conflict';
  let manifestText;
  try {
    manifestText = await fsp.readFile(path.join(target, '.opencard', 'manifest.json'), 'utf8');
  } catch {
    return 'incomplete';
  }
  if (manifestText !== pkg.manifestJson) return 'conflict';
  let noteText;
  try {
    noteText = await fsp.readFile(path.join(target, '.opencard', 'fingerprint.txt'), 'utf8');
  } catch {
    return 'incomplete';
  }
  return parseFingerprint(noteText) === pkg.fingerprint ? 'complete' : 'incomplete';
}

/**
 * 解开一个包到 <缓存根>/<指纹>/。
 * 已存在且完整时直接复用（幂等）；否则先解到 .unpack-* 临时目录，全部写完再改名。
 */
export async function unpackPackage({ sourcePath, fingerprint, snapshotsRoot }) {
  if (!isFingerprint(fingerprint)) throw new Error('资源包指纹格式不对');
  if (typeof snapshotsRoot !== 'string' || !path.isAbsolute(snapshotsRoot)) {
    throw new Error('资源包缓存根必须是绝对路径');
  }
  const root = path.resolve(snapshotsRoot);
  const pkg = await openPackage(sourcePath);
  // 调用方读到的指纹来自另一次读取：归档在读取之后被换掉的话，这里就对不上了。
  if (pkg.fingerprint !== asciiLower(fingerprint)) throw new Error('资源包在读取之后被换掉了');

  await fsp.mkdir(root, { recursive: true });
  const target = path.join(root, pkg.fingerprint);
  const state = await inspectUnpacked(target, pkg);
  if (state === 'complete') {
    await markUsed(root, pkg.fingerprint);
    return { rootPath: target };
  }
  if (state === 'conflict') {
    // 清单对不上说明有另一个内容不同的包自称同一个指纹 —— 那不是一个包。
    throw new Error('资源包内容与指纹不符');
  }
  if (state === 'incomplete') await fsp.rm(target, { recursive: true, force: true });

  const staging = path.join(root, `${STAGING_PREFIX}${pkg.fingerprint}-${randomBytes(6).toString('hex')}`);
  await fsp.rm(staging, { recursive: true, force: true });
  await fsp.mkdir(staging, { recursive: true });
  try {
    let totalBytes = 0;
    for (const item of pkg.entries) {
      const data = item.entry.read();
      totalBytes += data.length;
      if (totalBytes > MAX_UNPACKED_BYTES) throw new Error('资源包解开后的总大小超过上限');
      const destination = resolveInside(staging, item.archivePath);
      await fsp.mkdir(path.dirname(destination), { recursive: true });
      await fsp.writeFile(destination, data);
    }
    // 解出来的清单必须与源包一致：解到一半写坏的文件不能当成已解开的包。
    const extracted = await fsp.readFile(path.join(staging, '.opencard', 'manifest.json'), 'utf8');
    if (extracted !== pkg.manifestJson) throw new Error('资源包内容与指纹不符');
    await fsp.rename(staging, target);
  } catch (error) {
    await fsp.rm(staging, { recursive: true, force: true });
    throw error;
  }
  await markUsed(root, pkg.fingerprint);
  return { rootPath: target };
}

/** 递归量一个目录占用的字节数。 */
async function directoryBytes(root) {
  let total = 0;
  const stack = [root];
  while (stack.length > 0) {
    const current = stack.pop();
    let items;
    try {
      items = await fsp.readdir(current, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const item of items) {
      const full = path.join(current, item.name);
      if (item.isDirectory()) {
        stack.push(full);
      } else {
        try {
          total += (await fsp.lstat(full)).size;
        } catch {
          // 刚被删掉的文件不算数。
        }
      }
    }
  }
  return total;
}

/**
 * 盖使用印记。淘汰按"最后一次用到"从旧到新排序，而"用到"发生在项目加载环境那一次 ——
 * 已经解开的包不会再走 unpack，所以印记只能在这里补。
 */
export async function markPackagesUsed(snapshotsRoot, fingerprints) {
  if (typeof snapshotsRoot !== 'string' || !path.isAbsolute(snapshotsRoot)) {
    throw new Error('资源包缓存根必须是绝对路径');
  }
  const root = path.resolve(snapshotsRoot);
  let stats;
  try {
    stats = await fsp.stat(root);
  } catch {
    return;
  }
  if (!stats.isDirectory()) return;
  for (const value of fingerprints ?? []) {
    if (!isFingerprint(value)) continue;
    await markUsed(root, asciiLower(value));
  }
}

/**
 * 启动维护：删掉中断留下的半个解压目录，清掉没有对应目录的印记，
 * 并在占用超过上限时按"最后一次用到"从旧到新淘汰整个指纹目录。
 */
export async function recoverPackageCache(snapshotsRoot, maxBytes) {
  if (typeof snapshotsRoot !== 'string' || !path.isAbsolute(snapshotsRoot)) {
    throw new Error('资源包缓存根必须是绝对路径');
  }
  const root = path.resolve(snapshotsRoot);
  let items;
  try {
    items = await fsp.readdir(root, { withFileTypes: true });
  } catch {
    // 还没有任何包被解开过：没有东西要清，这不是错误。
    return;
  }

  const packages = [];
  const usedAt = new Map();
  for (const item of items) {
    const full = path.join(root, item.name);
    if (item.isDirectory()) {
      // 半个解压目录以 . 开头，不是包。
      if (item.name.startsWith('.')) continue;
      packages.push({ name: item.name, path: full, bytes: await directoryBytes(full) });
    } else if (item.name.startsWith(USED_PREFIX)) {
      let modified = 0;
      try {
        modified = (await fsp.stat(full)).mtimeMs;
      } catch {
        modified = 0;
      }
      usedAt.set(item.name.slice(USED_PREFIX.length), modified);
    }
  }

  // 半个解压目录是进程被中断时留下的，直接删。
  for (const item of items) {
    if (!item.name.startsWith(STAGING_PREFIX)) continue;
    await fsp.rm(path.join(root, item.name), { recursive: true, force: true });
  }

  // 目录已经不在的印记留着只会攒垃圾，顺手清掉。
  for (const fingerprint of [...usedAt.keys()]) {
    if (!packages.some((item) => item.name === fingerprint)) {
      await fsp.rm(path.join(root, `${USED_PREFIX}${fingerprint}`), { force: true });
      usedAt.delete(fingerprint);
    }
  }

  const limit = Number.isFinite(maxBytes) ? Number(maxBytes) : Number.MAX_SAFE_INTEGER;
  let total = packages.reduce((sum, item) => sum + item.bytes, 0);
  if (total <= limit) return;

  // 没有印记的按最旧算（刚解开就盖了印记，所以没有印记只意味着印记被删了）。
  packages.sort((left, right) => (usedAt.get(left.name) ?? 0) - (usedAt.get(right.name) ?? 0));
  for (const item of packages) {
    if (total <= limit) break;
    try {
      await fsp.rm(item.path, { recursive: true, force: true });
    } catch {
      continue;
    }
    total -= item.bytes;
    await fsp.rm(path.join(root, `${USED_PREFIX}${item.name}`), { force: true });
  }
}

/** 对象键按 UTF-8 字节升序排序（与 serde_json 的 BTreeMap 输出一致）。 */
function sortKeysDeep(value) {
  if (Array.isArray(value)) return value.map(sortKeysDeep);
  if (value && typeof value === 'object') {
    const result = {};
    for (const key of Object.keys(value).sort(compareUtf8)) result[key] = sortKeysDeep(value[key]);
    return result;
  }
  return value;
}

/**
 * 清单内容：紧凑 JSON、键按字典序递归排序。
 * 它参与内容哈希，所以里面不能写任何由内容推导出来的值 —— 指纹不在这里，
 * 而是单独那张纸条。
 */
function buildManifestJson(request) {
  const publicFonts = (request.publicFonts ?? []).map((font) => ({
    key: String(font.key ?? ''),
    title: String(font.title ?? ''),
  }));
  const publicIconSeries = (request.publicIconSeries ?? []).map((series) => ({
    key: String(series.key ?? ''),
    title: String(series.title ?? ''),
    count: Number(series.count ?? 0),
  }));
  const publicBlockCollections = (request.publicBlockCollections ?? []).map((collection) => ({
    key: String(collection.key ?? ''),
    title: String(collection.title ?? ''),
    count: Number(collection.count ?? 0),
  }));

  const manifest = {
    type: 'opencard-resource-package',
    author: String(request.author ?? ''),
    name: String(request.name ?? ''),
    version: String(request.version ?? ''),
    title: String(request.title ?? ''),
    public: {
      fonts: publicFonts,
      iconSeries: publicIconSeries,
    },
  };
  // 三个公开索引恒定写出来（哪怕是空数组），与桌面版 Rust 的清单逐字节一致，
  // 这样两端构建出来的同一个包指纹相同、可以互认。
  manifest.public.blockCollections = publicBlockCollections;
  if (typeof request.cover === 'string' && request.cover.length > 0) manifest.cover = request.cover;

  return JSON.stringify(sortKeysDeep(manifest));
}

/**
 * 打包一个 .ocpack：清单 + 文本条目 + 文件条目合成一张表，按包内路径排序后写入，
 * 指纹纸条最后写。指纹纸条自己不参与哈希。
 */
export async function buildPackage(request, onProgress) {
  if (!request || typeof request !== 'object') throw new Error('打包请求不能为空');
  const outputPath = request.outputPath;
  if (typeof outputPath !== 'string' || outputPath.length === 0) throw new Error('资源包输出路径不能为空');

  const planned = [];
  planned.push({
    archivePath: MANIFEST_PATH,
    data: Buffer.from(buildManifestJson(request), 'utf8'),
    stored: false,
  });

  for (const text of request.texts ?? []) {
    planned.push({
      archivePath: validateArchivePath(text.archivePath),
      data: Buffer.from(String(text.text ?? ''), 'utf8'),
      stored: false,
    });
  }

  for (const file of request.files ?? []) {
    const archivePath = validateArchivePath(file.archivePath);
    let data;
    try {
      data = await fsp.readFile(file.sourcePath);
    } catch (error) {
      throw new Error(`无法读取 ${archivePath}：${error.message}`);
    }
    if (data.length > MAX_ENTRY_BYTES) throw new Error(`资源包里的文件太大：${archivePath}`);
    planned.push({ archivePath, data, stored: file.stored === true });
  }

  for (const item of planned) {
    if (asciiLower(item.archivePath) === FINGERPRINT_PATH) {
      throw new Error('资源包里不能自带指纹纸条');
    }
  }

  // 重复路径会让归档自相矛盾（大小写不敏感地算重复）。
  const seen = new Set();
  for (const item of planned) {
    const identity = asciiLower(item.archivePath);
    if (seen.has(identity)) throw new Error(`资源包里出现了重复的路径：${item.archivePath}`);
    seen.add(identity);
  }

  // 排序后的顺序就是哈希的顺序：读的那侧也按包内路径排序后算哈希。
  planned.sort((left, right) => compareUtf8(left.archivePath, right.archivePath));
  const fingerprint = computeContentFingerprint(planned);

  // 进度回报：与桌面版一样按条目数报，前端的进度条据此走动。
  const total = planned.length + 1;
  if (typeof onProgress === 'function') onProgress(0, total);
  const zipEntries = planned.map((item) => ({ path: item.archivePath, data: item.data, stored: item.stored }));
  zipEntries.push({
    path: FINGERPRINT_PATH,
    data: Buffer.from(`${fingerprint}\n`, 'utf8'),
    stored: true,
  });
  if (typeof onProgress === 'function') onProgress(planned.length, total);
  const buffer = writeZip(zipEntries);

  const target = path.resolve(outputPath);
  await fsp.mkdir(path.dirname(target), { recursive: true });
  const partPath = `${target}.part`;
  await fsp.writeFile(partPath, buffer);
  await fsp.rename(partPath, target);
  if (typeof onProgress === 'function') onProgress(total, total);
  // 与桌面版一致：回显调用方给的路径本身，而不是解析后的绝对路径。
  return { outputPath, fingerprint };
}
