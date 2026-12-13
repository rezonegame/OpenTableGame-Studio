/**
 * 导入旧设置：把旧版（~/.opencard）里的设置与应用状态搬进「资料库」的「应用数据」目录。
 *
 * 只复制、不删除：旧目录里的文件一律原样保留；资料库里已有同名文件时跳过，不覆盖。
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { copyTree } from './fs-util.mjs'

const programRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const packageRoot = path.resolve(programRoot, '..')
const legacyRoot = path.join(os.homedir(), '.opencard')
const targetRoot = path.join(packageRoot, '资料库', '.opencard')
const FILES = ['settings.json', 'app-state.json', 'update-state.json', 'feedback-receipts.json', 'locales']

if (!fs.existsSync(legacyRoot)) {
  console.log(`[导入] 没有找到旧目录：${legacyRoot}，无需导入。`)
  process.exit(0)
}
fs.mkdirSync(targetRoot, { recursive: true })
let copied = 0
let skipped = 0
for (const name of FILES) {
  const source = path.join(legacyRoot, name)
  const target = path.join(targetRoot, name)
  if (!fs.existsSync(source)) continue
  if (fs.existsSync(target)) {
    console.log(`[导入] 跳过（资料库里已有）：${name}`)
    skipped += 1
    continue
  }
  copyTree(source, target)
  console.log(`[导入] 已复制：${name}`)
  copied += 1
}
console.log(`[导入] 完成：复制 ${copied} 项，跳过 ${skipped} 项。旧目录 ${legacyRoot} 未被改动。`)
