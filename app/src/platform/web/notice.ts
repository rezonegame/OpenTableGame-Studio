/**
 * 页面内的提示条。
 *
 * 用途：某些能力在 Web 版里受限（例如机器上没装 git、便携版的资料库不见了），
 * 服务端会把原因写在命令结果里，适配层据此在界面上给一句人话，而不是让用户对着空白面板猜。
 *
 * 这是适配层自己的界面元素，不改动上游业务代码。
 */
const STYLE_ID = 'oc-web-notice-style'
const HOST_ID = 'oc-web-notice-host'

const STYLE = [
  '.oc-web-notice-host{position:fixed;left:50%;transform:translateX(-50%);bottom:24px;z-index:2147483001;display:flex;flex-direction:column;gap:8px;max-width:min(720px,92vw);font-family:system-ui,"Segoe UI",sans-serif}',
  '.oc-web-notice{display:flex;gap:12px;align-items:flex-start;background:#2b2118;color:#f6e3c5;border:1px solid #7a5a2e;border-radius:8px;padding:12px 14px;font-size:13px;line-height:1.6;box-shadow:0 12px 32px rgba(0,0,0,.45)}',
  '.oc-web-notice.is-danger{background:#2b1a1a;color:#f6d9d9;border-color:#7a2e2e}',
  '.oc-web-notice .text{flex:1}',
  '.oc-web-notice button{background:transparent;border:1px solid rgba(255,255,255,.35);color:inherit;border-radius:4px;padding:2px 8px;cursor:pointer;font-size:12px;white-space:nowrap}',
  '.oc-web-notice button.is-primary{background:#f6e3c5;color:#2b2118;border-color:#f6e3c5;font-weight:600}',
].join('')

function ensureHost(): HTMLElement {
  if (!document.getElementById(STYLE_ID)) {
    const style = document.createElement('style')
    style.id = STYLE_ID
    style.textContent = STYLE
    document.head.appendChild(style)
  }
  let host = document.getElementById(HOST_ID)
  if (!host) {
    host = document.createElement('div')
    host.id = HOST_ID
    host.className = 'oc-web-notice-host'
    // 挂在 documentElement 上而不是 body：应用打开弹窗时会给 body 加 inert，
    // 那样提示条里的按钮就点不动了（「在这里新建资料库」必须一直能点）。
    document.documentElement.appendChild(host)
  }
  return host
}

export interface NoticeAction {
  /** 按钮文字。 */
  label: string
  /** 点击后要做的事（通常是去服务端做一个明确的操作）。 */
  onClick: () => void | Promise<void>
}

export interface NoticeOptions {
  tone?: 'warning' | 'danger'
  /** 自动消失时间（毫秒）；0 表示一直留着，直到用户处理。 */
  timeoutMs?: number
  /** 可选的主动作按钮（例如「在这里新建资料库」）。 */
  action?: NoticeAction
}

/**
 * 弹一条提示。同样的文字不会重复弹（避免刷屏）。
 * @param {string} message 提示正文
 * @param {NoticeOptions} [options] 样式、自动消失时间与主动作
 */
export function showNotice(message: string, options: NoticeOptions = {}): void {
  if (typeof document === 'undefined' || !message) return
  const host = ensureHost()
  if (Array.from(host.children).some(node => node.getAttribute('data-message') === message)) return
  const tone = options.tone ?? 'warning'
  const box = document.createElement('div')
  box.className = `oc-web-notice${tone === 'danger' ? ' is-danger' : ''}`
  box.setAttribute('data-message', message)
  box.setAttribute('role', 'status')
  const text = document.createElement('span')
  text.className = 'text'
  text.textContent = message
  const close = document.createElement('button')
  close.type = 'button'
  close.textContent = '知道了'
  close.addEventListener('click', () => box.remove())
  box.append(text, close)

  if (options.action) {
    const action = document.createElement('button')
    action.type = 'button'
    action.className = 'is-primary'
    action.textContent = options.action.label
    action.addEventListener('click', () => {
      void Promise.resolve()
        .then(() => options.action?.onClick())
        .catch(error => {
          console.error('[OpenCard/Web] 提示条动作失败', error)
          showNotice('操作失败：' + String(error?.message ?? error), { tone: 'danger', timeoutMs: 0 })
        })
    })
    box.insertBefore(action, close)
  }

  host.appendChild(box)
  const timeout = options.timeoutMs ?? 15000
  if (timeout > 0) setTimeout(() => box.remove(), timeout)
}
