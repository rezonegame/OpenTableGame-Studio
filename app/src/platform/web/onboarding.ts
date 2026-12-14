/**
 * 便携版上手引导层。
 *
 * 目标：第一次打开时告诉新手「从哪儿开始、我的数据在哪儿、怎么更新」，
 * 关闭之后不再打扰，但随时能用右下角的小圆钮再翻出来。
 *
 * 规矩：
 *   - 状态文件写在「软件存储根」（便携版里就是 资料库\.opencard\portable-guide.json），
 *     资料库缺失时既不显示也不写任何东西（不重建资料库、不往包外写）。
 *   - 纯 DOM 实现，不改上游组件；图标是内联 SVG，不引任何图标库。
 */
import { appDataDir, join } from './path'
import { serverEnvironment } from './http'
import { exists, readTextFile, writeTextFile } from './fs'
import './onboarding.css'

const GUIDE_FILE_NAME = 'portable-guide.json'

interface GuideState {
  seen?: boolean
  never?: boolean
  dismissedAt?: string
}

interface GuideCopy {
  title: string
  subtitle: string
  steps: string[]
  hints: string[]
  know: string
  fab: string
  close: string
}

const ZH: GuideCopy = {
  title: '第一次用 OpenCard？',
  subtitle: '三步做出第一张卡',
  steps: [
    '在欢迎页点「新建项目」，选个模板就能开始；已有项目用「打开项目文件夹」接进来。',
    '文件树里双击一张卡牌，就进入卡牌设计器：版面、文字、图标都能改。',
    '左边的「导出」页可以出 PNG / JPEG 与拼版 PDF；「协作」页管版本（需要装 Git）。',
  ],
  hints: [],
  know: '知道了',
  fab: '打开上手指引',
  close: '收起指引',
};

const EN: GuideCopy = {
  title: 'First time here?',
  subtitle: 'Three steps to your first card',
  steps: [
    'On the welcome page press "New project" to start from a template, or "Open project folder" to bring your own.',
    'Double click a card in the file tree to open the card designer: layout, text and icons are all editable.',
    'The "Export" page renders PNG / JPEG and print-ready PDFs; "Collaboration" keeps versions (needs Git).',
  ],
  hints: [],
  know: 'Got it',
  fab: 'Open the getting started guide',
  close: 'Hide the guide',
};

const MARK_SVG = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3.5 4 7v5.4c0 4 3.4 7.3 8 8.1 4.6-.8 8-4.1 8-8.1V7l-8-3.5Z"/><path d="M9.2 12.2 11 14l3.8-4"/></svg>';

let mounted = false;

/**
 * 界面语言判断：看应用实际渲染出来的文字，而不是 documentElement.lang
 * （上游用 Vue i18n 切换界面，不会同步改 lang 属性，按 lang 判断会看走眼）。
 */
async function detectCopy(): Promise<GuideCopy> {
  for (let attempt = 0; attempt < 40; attempt += 1) {
    const text = document.body.innerText || '';
    if (text.trim()) return /[\u4e00-\u9fff]/.test(text) ? ZH : EN;
    await new Promise(resolve => setTimeout(resolve, 250));
  }
  return ZH;
}

function make<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}


async function readState(root: string): Promise<GuideState> {
  try {
    const file = await join(root, GUIDE_FILE_NAME);
    // 先问存在不存在：直接读一个不存在的文件会让服务端回 500，控制台就会多一条红色错误。
    if (!(await exists(file))) return {};
    const text = await readTextFile(file);
    const parsed = JSON.parse(text) as GuideState;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

async function persistState(root: string, state: GuideState): Promise<void> {
  try {
    await writeTextFile(await join(root, GUIDE_FILE_NAME), JSON.stringify(state, null, 2));
  } catch {
    // 资料库缺失、写不进去都不打扰用户：引导只是提示，不值得弹错误。
  }
}

export async function mountOnboarding(): Promise<void> {
  if (mounted) return;
  if (typeof document === 'undefined' || typeof window === 'undefined') return;
  if (!document.getElementById('app')) return;
  mounted = true;

  const environment = await serverEnvironment();
  // 资料库缺失：不显示引导，也不写任何状态（更不能顺手把资料库建回来）。
  if (environment.portable && environment.libraryMissing) return;

  const storageRoot = await appDataDir();
  const state = await readState(storageRoot);
  const copy = await detectCopy();
  const update = environment.platform === 'win32' ? '更新-Windows.cmd' : environment.platform === 'darwin' ? '更新-macOS.command' : '更新-Linux.sh'
  copy.hints = copy === ZH ? ['项目可以放在独立的文件夹里。资料库保存偏好、缓存和资源包。', '关闭服务后，运行包根目录的「' + update + '」更新程序。'] : ['Projects may live outside the portable folder. The library stores preferences and cache.', 'Stop the server and run ' + update + ' to update.']

  const card = make('aside', 'oc-guide');
  card.setAttribute('data-oc-guide', 'card');
  card.setAttribute('role', 'dialog');
  card.setAttribute('aria-label', copy.title);

  const head = make('header', 'oc-guide__head');
  const mark = make('span', 'oc-guide__mark');
  mark.innerHTML = MARK_SVG;
  const headText = make('div', 'oc-guide__headtext');
  headText.append(make('strong', 'oc-guide__title', copy.title));
  headText.append(make('span', 'oc-guide__subtitle', copy.subtitle));
  const close = make('button', 'oc-guide__close', '×');
  close.type = 'button';
  close.setAttribute('aria-label', copy.close);
  close.setAttribute('data-oc-guide', 'close');
  head.append(mark, headText, close);

  const list = make('ol', 'oc-guide__steps');
  copy.steps.forEach((text, index) => {
    const item = make('li', 'oc-guide__step');
    item.append(make('span', 'oc-guide__num', String(index + 1)));
    item.append(make('span', 'oc-guide__steptext', text));
    list.append(item);
  });

  const hints = make('ul', 'oc-guide__hints');
  copy.hints.forEach(text => {
    const item = make('li', 'oc-guide__hint');
    item.append(make('span', 'oc-guide__dot'));
    item.append(make('span', 'oc-guide__hinttext', text));
    hints.append(item);
  });


  const actions = make('footer', 'oc-guide__actions');
  const know = make('button', 'oc-guide__btn oc-guide__btn--primary', copy.know);
  know.type = 'button';
  know.setAttribute('data-oc-guide', 'know');
  actions.append(know);

  card.append(head, list, hints, actions);

  const fab = make('button', 'oc-guide-fab');
  fab.type = 'button';
  fab.setAttribute('aria-label', copy.fab);
  fab.setAttribute('data-oc-guide', 'fab');
  fab.textContent = '?';
  fab.title = copy.fab;

  // 挂在 documentElement 上：应用弹窗会给 body 加 inert，挂在 body 里按钮就点不动了。
  document.documentElement.append(card, fab);

  const setExpanded = (expanded: boolean) => {
    card.classList.toggle('is-open', expanded);
    fab.classList.toggle('is-hidden', expanded);
    fab.setAttribute('aria-expanded', expanded ? 'true' : 'false');
  };

  const collapse = () => setExpanded(false);
  close.addEventListener('click', collapse);
  fab.addEventListener('click', () => setExpanded(true));
  know.addEventListener('click', () => {
    collapse();
    void persistState(storageRoot, { ...state, seen: true, dismissedAt: new Date().toISOString() });
  });


  setExpanded(false)
  card.addEventListener('keydown', event => {
    if (event.key === 'Escape') { collapse(); fab.focus() }
  })
  fab.addEventListener('click', () => close.focus())
  document.addEventListener('pointerdown', event => {
    if (card.classList.contains('is-open') && !card.contains(event.target as Node) && !fab.contains(event.target as Node)) collapse()
  }, true)
}
