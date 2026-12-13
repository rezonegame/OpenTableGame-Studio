/**
 * 对话框插件的 Web 等价实现。
 *
 * 桌面版弹系统原生对话框；Web 版弹应用内的文件选择器，
 * 行为保持一致：返回绝对路径，取消返回 null。
 */
import { pickPath, type PickerOptions } from './fileDialog'

export type DialogOptions = PickerOptions

/** 打开文件或目录。 */
export async function open(options: DialogOptions = {}): Promise<string | string[] | null> {
  const result = await pickPath({ ...options, mode: 'open' })
  if (result.paths.length === 0) return null
  if (options.multiple) return result.paths
  return result.path
}

/** 选择保存位置。 */
export async function save(options: DialogOptions = {}): Promise<string | null> {
  const result = await pickPath({ ...options, mode: 'save' })
  return result.path
}
