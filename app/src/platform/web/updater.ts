/**
 * 自动更新插件的 Web 等价实现。
 *
 * 桌面版从发布服务器拉更新包；Web 版是本地应用，刷新页面就是最新，
 * 所以这里永远报告"没有可用更新"。
 */
export interface UpdateDownloadEvent {
  event: 'Started' | 'Progress' | 'Finished'
  data: { contentLength?: number; chunkLength: number }
}

export interface Update {
  version: string
  currentVersion: string
  date?: string
  body?: string
  download(onEvent: (event: UpdateDownloadEvent) => void): Promise<void>
  install(): Promise<void>
  close(): Promise<void>
}

/** 检查更新：Web 版没有更新通道，永远没有可安装的更新。 */
export async function check(): Promise<Update | null> {
  return null
}
