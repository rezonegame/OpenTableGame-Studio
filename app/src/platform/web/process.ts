/**
 * 进程插件的 Web 等价实现：桌面版的"重启应用"在浏览器里就是刷新页面。
 */
export async function relaunch(): Promise<void> {
  window.location.reload()
}
