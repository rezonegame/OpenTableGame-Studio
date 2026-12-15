<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import OcIcon from '../../../components/base/OcIcon.vue'
import { useAppStateStore } from '../../app-state/store/appStateStore'
import { notifyError } from '../../notifications/titlebarNotices'
import { useAppPages } from '../composables/useAppPages'
import { useAppProjectActions } from '../services/appProjectActions'
import { quickSearch, type SearchResult } from '../quickSearch'

const props = defineProps<{ projectPath: string }>()
const emit = defineEmits<{ close: []; command: [key: string] }>()
const { locale } = useI18n()
const app = useAppPages()
const store = useAppStateStore()
const dialog = ref<HTMLDialogElement>()
const query = ref('')
const active = ref(0)
const label = (zh: string, en: string) => locale.value.startsWith('zh') ? zh : en
const placeholder = computed(() => props.projectPath
  ? label('输入文件名、路径或命令', 'Search files, paths or commands')
  : label('搜索最近项目或命令', 'Search recent projects or commands'))
const shortcuts = computed(() => {
  const items: SearchResult[] = []
  function action(key: string, zh: string, en: string, keywords = '') {
    items.push({ kind: 'command', key, title: label(zh, en), detail: label('命令','Command'), aliases: [zh,en,keywords].join(' ') })
  }
  if (props.projectPath) {
    action('new-open-card','新建卡牌','New card','文档 document')
    action('export','导出项目','Export project','打印 印刷 print pdf')
    action('show-workbench','返回工作台','Workbench','设计 编辑 editor')
  }
  const recent = store.state.value.projects.recent.filter(path => path !== props.projectPath)
  for (const path of recent.slice(0, query.value.trim() ? recent.length : 3)) {
    items.push({ kind: 'recent', key: path, title: path.split(/[/\\]/).filter(Boolean).pop() || path, detail: path })
  }
  action('new-project','新建项目','New project','创建')
  action('open-project','打开项目文件夹','Open project folder')
  action('open-file','打开文件','Open file')
  if (!props.projectPath) action('new-open-card','新建卡牌','New card','文档 document')
  action('open-settings','设置','Settings','偏好 主题 语言 preferences theme')
  action('toggle-sidebar','切换侧栏','Toggle sidebar','收起 展开')
  action('toggle-fullscreen','切换全屏','Toggle fullscreen','F11')
  action('show-welcome','返回首页','Home','欢迎 welcome')
  return items
})
const results = computed(() => quickSearch(query.value, shortcuts.value, app.search.entries))
watch(results, () => {
  active.value = 0
  const list = dialog.value?.querySelector('[role=listbox]')
  if (list) list.scrollTop = 0
})
watch(() => props.projectPath, () => dialog.value?.close())
onMounted(() => dialog.value?.showModal())

function move(delta: number) {
  const n = results.value.length
  if (!n) return
  active.value = (active.value + delta + n) % n
  document.getElementById('quick-item-' + active.value)?.scrollIntoView({ block: 'nearest' })
}
async function choose(item?: SearchResult) {
  if (!item || !dialog.value?.open || app.application.busy.value) return
  dialog.value.close()
  try {
    if (item.kind === 'file') await app.search.open(item.key)
    else if (item.kind === 'recent') await useAppProjectActions().openRecentProject(item.key)
    else emit('command', item.key)
  } catch (error) { notifyError(String(error)) }
}
function onKey(event: KeyboardEvent) {
  if (event.isComposing) return
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') { event.preventDefault(); return }
  if (event.key === 'ArrowDown' || event.key === 'ArrowUp') move(event.key === 'ArrowDown' ? 1 : -1)
  else if (event.key === 'Enter') void choose(results.value[active.value])
  else return
  event.preventDefault()
}
</script>

<template>
  <dialog ref="dialog" class="quick" :aria-label="placeholder" aria-modal="true"
    @keydown.stop @close="emit('close')" @click.self="dialog?.close()">
    <header>
      <OcIcon name="mdiMagnify" />
      <input v-model="query" autofocus autocomplete="off" spellcheck="false" :placeholder="placeholder"
        role="combobox" aria-expanded="true" aria-controls="quick-list" :aria-label="placeholder"
        :aria-activedescendant="results.length ? 'quick-item-' + active : undefined" @keydown="onKey" />
      <button type="button" :aria-label="label('关闭','Close')" @click="dialog?.close()">Esc</button>
    </header>
    <div id="quick-list" role="listbox" :aria-label="placeholder">
      <div v-for="(item, i) in results" :id="'quick-item-' + i" :key="item.kind + item.key"
        role="option" :aria-selected="active === i" :title="item.detail"
        @pointermove="active = i" @mousedown.prevent @click="choose(item)">
        <OcIcon :name="item.kind === 'file' ? 'mdiFileOutline' : item.kind === 'recent' ? 'mdiFolderOpenOutline' : 'mdiChevronRight'" />
        <div><strong>{{ item.title }}</strong><small v-if="item.kind !== 'command'">{{ item.detail }}</small></div>
        <span>{{ item.kind === 'recent' ? label('最近项目','Recent') : item.kind === 'file' ? label('文件','File') : item.detail }}</span>
      </div>
      <p v-if="!results.length" role="status">{{ label('没有匹配项，试试更短的名称或路径','No matches. Try a shorter name or path.') }}</p>
    </div>
    <footer>{{ label('↑ ↓ 选择　 Enter 打开　 Esc 关闭','↑ ↓ Navigate　 Enter Open　 Esc Close') }}</footer>
  </dialog>
</template>

<style scoped>
.quick {
  padding: 0; margin: min(14vh, 120px) auto auto; width: min(570px, 92vw); max-height: 80dvh;
  color: var(--oc-fg-default); background: var(--oc-bg-surface); font: 14px/1.45 var(--oc-font-sans);
  border: 1px solid var(--oc-border-default); border-radius: 16px; box-shadow: 0 18px 65px #10282436;
}
.quick[open] { display: flex; flex-direction: column; }
.quick::backdrop { background: #0a242c44; }
header, [role=option] { display: flex; gap: 13px; align-items: center; }
.quick header:focus-within { border-bottom-color: var(--oc-accent); }
.quick header input:focus-visible { outline: none; }
.quick header input { padding: 4px; font-size: 16px; border: none; box-shadow: none; }
header { padding: 15px 18px; color: var(--oc-accent); border-bottom: 1px solid var(--oc-border-muted); }
input { flex: 1; min-width: 0; font: inherit; font-size: 16px; color: var(--oc-fg-default); background: transparent; border: 0; outline: none; user-select: text; }
button, small, footer, span, p { color: var(--oc-fg-muted); font-size: 12px; }
button { padding: 3px 7px; border-radius: 6px; border: 1px solid var(--oc-border-default); background: var(--oc-bg-base); cursor: pointer; }
[role=listbox] { overflow: auto; overscroll-behavior: contain; padding: 8px; max-height: 50dvh; }
[role=option] { cursor: pointer; padding: 10px 12px; border-radius: 9px; }
[role=option][aria-selected=true] { color: var(--oc-accent); background: var(--oc-bg-accent-subtle); }
[role=option] > div { flex: 1; min-width: 0; }
strong, small { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
strong { font-weight: 550; }
small { margin-top: 2px; }
footer { border-top: 1px solid var(--oc-border-muted); padding: 11px 20px; }
p { padding: 24px; text-align: center; font-size: 14px; }
</style>
