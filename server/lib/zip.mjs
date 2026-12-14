/**
 * zip.mjs —— 手写的 zip 读写（零第三方依赖，只用 node:zlib 的 raw deflate）。
 *
 * 职责：只管"zip 容器"这一层：
 *   - 从文件尾部定位 EOCD（中央目录结束记录），解析中央目录条目，拿到每个条目的
 *     文件名、压缩方式、压缩前后大小与本地文件头偏移；
 *   - 按本地文件头定位数据区，用 inflateRawSync 解压，并核对大小与 CRC32；
 *   - 生成"本地文件头 + 数据 + 中央目录 + EOCD"的标准 zip。
 *
 * 边界：不认识 .ocpack 的语义（清单、指纹纸条），也不做包内路径的业务校验 ——
 *   那些规则在 ocpack.mjs。这里只保证容器格式本身自洽。
 *
 * 兼容性：ZIP64（中央目录里的 0xFFFFFFFF 尺寸/偏移会回落到 ZIP64 扩展字段）、
 *   data descriptor（本地头里大小为 0，真实大小以中央目录为准）、
 *   Stored(0) 与 Deflate(8) 两种压缩方式、UTF-8 文件名（通用位标记 0x800）。
 */

import zlib from 'node:zlib';

const LOCAL_HEADER_SIGNATURE = 0x04034b50;
const CENTRAL_HEADER_SIGNATURE = 0x02014b50;
const EOCD_SIGNATURE = 0x06054b50;
const ZIP64_EOCD_SIGNATURE = 0x06064b50;
const ZIP64_EOCD_LOCATOR_SIGNATURE = 0x07064b50;

const METHOD_STORED = 0;
const METHOD_DEFLATED = 8;

const FLAG_DATA_DESCRIPTOR = 0x0008;
const FLAG_UTF8_NAME = 0x0800;

const ZIP64_MARKER = 0xffffffff;
const MAX_ZIP_COMMENT = 0xffff;
const MAX_ZIP64_MARKER_UINT16 = 0xffff;

const UTF8_DECODER = new TextDecoder('utf-8', { fatal: true });

/** CRC32（与 zip 使用的多项式一致），用于写出与读回时的一致性核对。 */
const CRC_TABLE = (() => {
  const table = new Int32Array(256);
  for (let index = 0; index < 256; index += 1) {
    let value = index;
    for (let bit = 0; bit < 8; bit += 1) {
      value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
    }
    table[index] = value;
  }
  return table;
})();

function crc32(buffer) {
  let crc = -1;
  for (let index = 0; index < buffer.length; index += 1) {
    crc = CRC_TABLE[(crc ^ buffer[index]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ -1) >>> 0;
}

function decodeUtf8(bytes) {
  try {
    return UTF8_DECODER.decode(bytes);
  } catch {
    // 与桌面版一致：包内路径必须是 UTF-8，坏编码一律拒绝而不是猜。
    throw new Error('zip 里的文件名不是合法的 UTF-8');
  }
}

/**
 * 从尾部往前找 EOCD。优先接受"注释长度刚好对得上"的那条，
 * 找不到严格匹配时退回最后一条签名匹配（有些工具会在 zip 后面追加数据）。
 */
function findEocdOffset(buffer) {
  const lowest = Math.max(0, buffer.length - MAX_ZIP_COMMENT - 22);
  let fallback = -1;
  for (let offset = buffer.length - 22; offset >= lowest; offset -= 1) {
    if (buffer.readUInt32LE(offset) !== EOCD_SIGNATURE) continue;
    if (fallback < 0) fallback = offset;
    const commentLength = buffer.readUInt16LE(offset + 20);
    if (offset + 22 + commentLength === buffer.length) return offset;
  }
  return fallback;
}

/** ZIP64 的中央目录结束记录：条目数与中央目录位置可能是 64 位。 */
function readZip64Eocd(buffer, eocdOffset) {
  const locatorOffset = eocdOffset - 20;
  if (locatorOffset < 0 || buffer.readUInt32LE(locatorOffset) !== ZIP64_EOCD_LOCATOR_SIGNATURE) {
    throw new Error('zip 使用了 ZIP64，但没有找到 ZIP64 定位记录');
  }
  const recordOffset = Number(buffer.readBigUInt64LE(locatorOffset + 8));
  if (recordOffset < 0 || recordOffset + 56 > buffer.length) {
    throw new Error('zip 的 ZIP64 中央目录结束记录越界，文件已损坏');
  }
  if (buffer.readUInt32LE(recordOffset) !== ZIP64_EOCD_SIGNATURE) {
    throw new Error('zip 的 ZIP64 中央目录结束记录签名不正确');
  }
  return {
    entryCount: Number(buffer.readBigUInt64LE(recordOffset + 32)),
    centralSize: Number(buffer.readBigUInt64LE(recordOffset + 40)),
    centralOffset: Number(buffer.readBigUInt64LE(recordOffset + 48)),
  };
}

/** ZIP64 扩展字段（0x0001）：只有被写成 0xFFFFFFFF 的字段才会出现在里面。 */
function readZip64Extra(extra, sizes) {
  let cursor = 0;
  while (cursor + 4 <= extra.length) {
    const id = extra.readUInt16LE(cursor);
    const length = extra.readUInt16LE(cursor + 2);
    const start = cursor + 4;
    if (start + length > extra.length) break;
    if (id === 0x0001) {
      let field = start;
      const result = { ...sizes };
      if (result.size === ZIP64_MARKER && field + 8 <= start + length) {
        result.size = Number(extra.readBigUInt64LE(field));
        field += 8;
      }
      if (result.compressedSize === ZIP64_MARKER && field + 8 <= start + length) {
        result.compressedSize = Number(extra.readBigUInt64LE(field));
        field += 8;
      }
      if (result.localOffset === ZIP64_MARKER && field + 8 <= start + length) {
        result.localOffset = Number(extra.readBigUInt64LE(field));
        field += 8;
      }
      return result;
    }
    cursor = start + length;
  }
  return sizes;
}

/**
 * 带 data descriptor 的条目：本地头里没有大小，数据后面跟着 descriptor。
 * 只有在中央目录也没给出压缩后大小时才用得上这个兜底。
 */
function findDataDescriptorEnd(buffer, dataStart) {
  for (let offset = dataStart; offset + 4 <= buffer.length; offset += 1) {
    if (buffer.readUInt32LE(offset) === 0x08074b50) return offset - dataStart;
  }
  return -1;
}

function makeEntry(context) {
  const { buffer, path, size, compressedSize, method, flags, crc, localOffset, versionMadeBy, externalAttributes } = context;
  let dataStart = -1;
  let resolvedCompressedSize = compressedSize;

  if (localOffset >= 0 && localOffset + 30 <= buffer.length
    && buffer.readUInt32LE(localOffset) === LOCAL_HEADER_SIGNATURE) {
    const localNameLength = buffer.readUInt16LE(localOffset + 26);
    const localExtraLength = buffer.readUInt16LE(localOffset + 28);
    dataStart = localOffset + 30 + localNameLength + localExtraLength;
    if (resolvedCompressedSize === 0) {
      // 本地头里的大小可能是 0（带 data descriptor 的写法），中央目录才是权威值；
      // 中央目录也没有时，才退回到本地头的值。
      resolvedCompressedSize = buffer.readUInt32LE(localOffset + 18);
    }
  }
  if (resolvedCompressedSize === 0 && (flags & FLAG_DATA_DESCRIPTOR) !== 0 && dataStart >= 0) {
    resolvedCompressedSize = findDataDescriptorEnd(buffer, dataStart);
    if (resolvedCompressedSize < 0) throw new Error(`zip 条目 ${path} 找不到数据描述符，文件已损坏`);
  }

  let cached = null;
  const read = () => {
    if (cached) return cached;
    if (dataStart < 0) throw new Error(`zip 条目 ${path} 的本地文件头已损坏`);
    const end = dataStart + resolvedCompressedSize;
    if (end > buffer.length) throw new Error(`zip 条目 ${path} 的数据越界，文件已损坏`);
    const raw = buffer.subarray(dataStart, end);
    let data;
    if (method === METHOD_STORED) {
      data = Buffer.from(raw);
    } else if (method === METHOD_DEFLATED) {
      try {
        data = zlib.inflateRawSync(raw);
      } catch (error) {
        throw new Error(`zip 条目 ${path} 解压失败：${error.message}`);
      }
    } else {
      throw new Error(`zip 条目 ${path} 使用了不支持的压缩方式 ${method}`);
    }
    if (data.length !== size) {
      throw new Error(`zip 条目 ${path} 解压后的大小与目录记录对不上`);
    }
    if (crc !== 0 && crc32(data) !== crc) {
      throw new Error(`zip 条目 ${path} 的校验和不匹配，文件已损坏`);
    }
    cached = data;
    return data;
  };

  return {
    path,
    size,
    compressedSize: resolvedCompressedSize,
    method,
    read,
    // 以下字段供上层做安全判断（目录条目、符号链接），不属于最小接口但保留。
    flags,
    crc,
    versionMadeBy,
    externalAttributes,
  };
}

/**
 * 读一个 zip：返回中央目录里的条目表，顺序与归档一致。
 * 条目里的 read() 是惰性的：只有真的取内容时才解压。
 */
export function readZip(buffer) {
  if (!Buffer.isBuffer(buffer)) throw new TypeError('zip 数据必须是 Buffer');
  if (buffer.length < 22) throw new Error('zip 数据太短，不是有效的 zip 文件');
  const eocdOffset = findEocdOffset(buffer);
  if (eocdOffset < 0) throw new Error('zip 里找不到中央目录结束记录，文件已损坏');

  let entryCount = buffer.readUInt16LE(eocdOffset + 10);
  let centralSize = buffer.readUInt32LE(eocdOffset + 12);
  let centralOffset = buffer.readUInt32LE(eocdOffset + 16);
  if (entryCount === MAX_ZIP64_MARKER_UINT16 || centralSize === ZIP64_MARKER || centralOffset === ZIP64_MARKER) {
    const zip64 = readZip64Eocd(buffer, eocdOffset);
    entryCount = zip64.entryCount;
    centralSize = zip64.centralSize;
    centralOffset = zip64.centralOffset;
  }
  if (centralOffset < 0 || centralOffset + centralSize > buffer.length) {
    throw new Error('zip 的中央目录越界，文件已损坏');
  }

  const entries = [];
  let cursor = centralOffset;
  for (let index = 0; index < entryCount; index += 1) {
    if (cursor + 46 > buffer.length) throw new Error('zip 的中央目录记录不完整，文件已损坏');
    if (buffer.readUInt32LE(cursor) !== CENTRAL_HEADER_SIGNATURE) {
      throw new Error('zip 的中央目录记录签名不正确，文件已损坏');
    }
    const versionMadeBy = buffer.readUInt16LE(cursor + 4);
    const flags = buffer.readUInt16LE(cursor + 8);
    const method = buffer.readUInt16LE(cursor + 10);
    const crc = buffer.readUInt32LE(cursor + 16);
    const nameLength = buffer.readUInt16LE(cursor + 28);
    const extraLength = buffer.readUInt16LE(cursor + 30);
    const commentLength = buffer.readUInt16LE(cursor + 32);
    const nameStart = cursor + 46;
    const extraStart = nameStart + nameLength;
    const sizes = {
      size: buffer.readUInt32LE(cursor + 24),
      compressedSize: buffer.readUInt32LE(cursor + 20),
      localOffset: buffer.readUInt32LE(cursor + 42),
    };
    const resolved = readZip64Extra(buffer.subarray(extraStart, extraStart + extraLength), sizes);
    entries.push(makeEntry({
      buffer,
      path: decodeUtf8(buffer.subarray(nameStart, extraStart)),
      size: resolved.size,
      compressedSize: resolved.compressedSize,
      method,
      flags,
      crc,
      localOffset: resolved.localOffset,
      versionMadeBy,
      externalAttributes: buffer.readUInt32LE(cursor + 38),
    }));
    cursor = extraStart + extraLength + commentLength;
  }
  return entries;
}

/**
 * 写一个 zip：条目按给定顺序写入，不写目录条目，文件名一律按 UTF-8 处理。
 * stored 为 true 时原样存储，否则用 Deflate 压缩。
 */
export function writeZip(entries) {
  if (!Array.isArray(entries)) throw new TypeError('zip 条目必须是数组');
  if (entries.length > MAX_ZIP64_MARKER_UINT16) throw new Error('zip 条目数量超出上限');

  const localChunks = [];
  const centralChunks = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBytes = Buffer.from(String(entry.path), 'utf8');
    const data = Buffer.isBuffer(entry.data) ? entry.data : Buffer.from(entry.data ?? []);
    const stored = entry.stored === true;
    const method = stored ? METHOD_STORED : METHOD_DEFLATED;
    const payload = stored ? data : zlib.deflateRawSync(data);
    const crc = crc32(data);

    // 本地文件头：大小写标志位置 1，保证文件名按 UTF-8 解读。
    const local = Buffer.alloc(30);
    local.writeUInt32LE(LOCAL_HEADER_SIGNATURE, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(FLAG_UTF8_NAME, 6);
    local.writeUInt16LE(method, 8);
    local.writeUInt16LE(0, 10);
    local.writeUInt16LE(0x0021, 12); // 固定时间戳：1980-01-01，输出可复现
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(payload.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(nameBytes.length, 26);
    local.writeUInt16LE(0, 28);

    // 中央目录记录：与本地头一一对应，并记下数据区位置。
    const central = Buffer.alloc(46);
    central.writeUInt32LE(CENTRAL_HEADER_SIGNATURE, 0);
    central.writeUInt16LE(0x0314, 4); // "由 unix 生成，版本 2.0"
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(FLAG_UTF8_NAME, 8);
    central.writeUInt16LE(method, 10);
    central.writeUInt16LE(0, 12);
    central.writeUInt16LE(0x0021, 14);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(payload.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(nameBytes.length, 28);
    central.writeUInt16LE(0, 30);
    central.writeUInt16LE(0, 32);
    central.writeUInt16LE(0, 34);
    central.writeUInt16LE(0, 36);
    central.writeUInt32LE(entry.mode ? (entry.mode * 65536) >>> 0 : 0, 38);
    central.writeUInt32LE(offset, 42);

    localChunks.push(local, nameBytes, payload);
    centralChunks.push(central, nameBytes);
    offset += local.length + nameBytes.length + payload.length;
  }

  const centralDirectory = Buffer.concat(centralChunks);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(EOCD_SIGNATURE, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralDirectory.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localChunks, centralDirectory, eocd]);
}
