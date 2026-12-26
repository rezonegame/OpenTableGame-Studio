<script setup lang="ts">
import { familyCaption, documentLabel, matchesDocument } from "./documentIdentity";
import { computed, ref, watch } from "vue";
import { create, imported, tools, type Draft } from "./model";
import { toolGlyph as glyph, toolTone } from "./catalog";
import { paths } from "./guide";
import { beacons } from "./beacons";
import { expedition } from "./expedition";
import { bridge, forest, workshop } from "./flow";
import council from "../examples/tidal-council-05.json?raw";
import Inventory from "./Inventory.vue";
import Glyph from "./Glyph.vue";

const props = defineProps<{
  docs: readonly Draft[];
  recent?: Draft;
  sessionSize:number;
  status: string;
  problem: boolean;
  storageIssue?: boolean;
  desktop: boolean;
  muted: boolean;
  lessonState: readonly string[];
  completedLessons: readonly boolean[];
}>();
const emit = defineEmits<{
  start: [tool: number];
  "resume-tabs":[];
  "forget-tabs":[];
  open: [draft: Draft];
  learn: [index: number];
  "import-file": [];
  backup: [];
  projects: [];
  resources: [];
  prototype: [];
  assets: [];
  family: [];
  help: [];
  settings: [];
  tools: [];
}>();

const reading = computed(() => props.status === "正在读取");
const unavailable = computed(() => props.storageIssue || props.status === "读取异常");
const warning = computed(() => props.problem || unavailable.value || props.status === "保存失败");
const resume = computed(() => props.recent ?? props.docs[0]);
const fmt = new Intl.DateTimeFormat("zh-CN", { dateStyle: "medium", timeStyle: "short", hour12: false });
function modifiedAt(value: number) {
  return Number.isFinite(new Date(value).getTime()) ? fmt.format(value) : "日期未知";
}

const tasks = [
  { id: 0, label: "灵感画板", hint: "写便签、连线或转成卡牌" },
  { id: 2, label: "写规则", hint: "从游戏目标写到胜负条件" },
  { id: 4, label: "准备纸样", hint: "核对数量，预览与补做" },
  { id: 5, label: "开始试玩", hint: "按轮次记录事件和反馈" },
];
// Each click makes a new editable copy. Do not allocate a draft for a preview.
const examples = [
  { name: "雪线远征", make: expedition },
  { name: "雾港集市", make: () => create(0, true) },
  { name: "雾海灯塔", make: beacons },
  { name: "潮汐议会", make: () => imported(council) },
  { name: "陶器工坊", make: workshop },
  { name: "河谷造桥", make: bridge },
  { name: "林场建房", make: () => forest(true) },
];

const pageSize = 24;
const page = ref(1);
const query = ref("");
const expanded = ref(false);
const normalized = computed(() => query.value.trim().toLowerCase());
const searching = computed(() => expanded.value || !!normalized.value);
const filtered = computed(() => {
  const q = normalized.value;
  if (!q) return props.docs;
  const terms = q.split(/\s+/);
  return props.docs.filter(doc => matchesDocument(doc, terms));
});
const pages = computed(() => Math.max(1, Math.ceil(filtered.value.length / pageSize)));
watch([query, expanded], () => page.value = 1);
watch(pages, (value) => page.value = Math.min(value, page.value));
const displayed = computed(() => {
  if (searching.value) return filtered.value.slice((page.value - 1) * pageSize, page.value * pageSize);
  // Scan only enough rows to fill the first screen. The hero already shows the active draft.
  return props.docs.slice(0, 4).filter(d => warning.value || d.id !== resume.value?.id).slice(0, 3);
});
function toggleList() {
  expanded.value = !searching.value;
  query.value = "";
}
function lessonHint(i: number) {
  const id = props.lessonState[i];
  if (id && id !== "done" && props.docs.some(d => d.id === id)) return "继续上次练习";
  return props.completedLessons[i] ? "已完成 · 再练一次" : paths[i].detail;
}
</script>

<template>
  <div class="launchpad">
    <div class="launchTop">
      <strong>创作启动台</strong>
      <button title="打开单份作品或导入备份与项目" @click="emit('import-file')">打开文件</button>
      <button :disabled="reading || unavailable" @click="emit('backup')">备份与恢复</button>
      <button @click="emit('help')" title="操作指南 · F1">操作指南</button>
      <button @click="emit('settings')">设置</button>
    </div>

    <div v-if="reading" class="splash loading" role="status" aria-busy="true">
      <h1>正在读取本地作品…</h1>
      <p>你可以先从下方新建一份作品。</p>
    </div>
    <div v-else-if="warning" class="splash caution" role="alert">
      <h1>{{ unavailable ? "无法读取完整的草稿库" : "请检查需要恢复的草稿" }}</h1>
      <p>{{ unavailable ? "仍可创作，请先导出 JSON 保留新内容，再检查本地存储。" : "可读取的作品仍然可用。请先处理保存或读取提示，保留原件。" }}</p>
      <button v-if="resume" class="resumeDraft" @click="emit('open', resume)">继续编辑 · {{ documentLabel(resume) }}</button>
    </div>
    <div v-else class="splash">
      <svg v-if="!resume" class="landscape" viewBox="0 0 760 240" preserveAspectRatio="xMaxYMid slice" aria-hidden="true">
        <rect width="760" height="240" fill="#7bb6ac" />
        <circle cx="552" cy="86" r="58" fill="#ffe2a0" />
        <path fill="#b3d3bf" d="M200 135 335 36l62 51 20-12 90 57 74-46 37 13 69-76 90 83v134H200"/>
        <path fill="#42827c" d="M80 160 267 69l52 46L450 17l135 117 54-32L720 46l60 60v147H80"/>
        <path fill="#f1efd9" d="m375 73 75-56 75 65-61-29 5 16-25-19-21 18 4-11z M658 89 720 46l47 46-42-23-32 18 12-16z"/>
        <path fill="#235c56" d="m80 106 140-30 130 67 88-45 117 56 70-12 140-54v152H0z"/>
        <path fill="#91c4b8" d="M246 240 438 151l62 16 75-9 85 82z"/>
        <path v-for="i in 6" :key="'bridge'+i" :transform="'translate(' + (227 + i * 72) + ' 154)'" d="M-8 0h72v100h-8V52a28 28 0 0 0-56 0v48h-8z" fill="#163f3c"/>
        <path d="M285 152H750" stroke="#f7d498" stroke-width="4"/>
        <g v-for="i in 3" :key="'train'+i" :transform="'translate(' + (272 + i * 86) + ' 121)'">
          <rect x="5" y="19" width="70" height="10" rx="5" fill="#143b36"/>
          <rect width="82" height="25" rx="4" fill="#dc6237"/>
          <path stroke="#fff6d9" stroke-width="3" d="M0 18h82"/>
          <path stroke="#153f38" stroke-width="4" d="M1 0h80"/>
          <rect v-for="x in [6,21,36,51,66]" :key="x" :x="x" y="5" width="10" height="8" rx="1" fill="#ffe2a0"/>
        </g>
        <path fill="#f58f4d" d="M616 145v-26h28l25 26z"/><path fill="#133e3b" d="M636 122h9l12 13h-21z"/>
        <path fill="#103a35" d="M0 200 313 155l125 90H0M571 251l107-91 92-14v100z"/>
        <path v-for="(x,i) in [270,312,340,657,685,714,748]" :key="x" :transform="'translate('+x+' '+(180+i%4*10)+') scale('+(i%3*.29+.7)+')'" fill="#103a35" d="M0-96 20-54h-8l16 32H16L38 8H-38L-16-22h-12l16-32h-8z"/>
      </svg>
      <template v-if="resume">
        <div aria-hidden="true" class="cover"><Glyph :i="glyph(resume.tool)" /></div>
        <strong><Glyph :i="12" /> 继续创作 · {{ tools[resume.tool] }}</strong>
        <h1 :title="resume.title">{{ resume.title || "未命名" }}</h1>
        <p>{{ resume.family ? familyCaption(resume) + " · " : "" }}{{ resume.project?.name ? resume.project.name + " · " : "" }}{{ modifiedAt(resume.date) }}</p>
        <div class="resumeRow">
          <button class="resumeDraft" @click="emit('open', resume)">继续编辑 <span aria-hidden="true">→</span></button>
          <button v-if="sessionSize>1" @click="emit('resume-tabs')"><Glyph :i="12"/> 恢复上次会话 · {{sessionSize}} 份</button>
        </div>
      </template>
      <template v-else-if="!muted">
        <strong><Glyph :i="1" /> 新手练习 · 独立草稿</strong>
        <h1>试做第一张卡</h1>
        <p>写个想法，转成卡牌，再调整张数。</p>
        <button @click="emit('learn', 0)">从便签开始 <span aria-hidden="true">→</span></button>
      </template>
      <template v-else>
        <h1>今天想设计什么？</h1>
        <p>选择下方任务开始，也可以打开已有的设计。</p>
        <button @click="emit('import-file')">打开作品</button>
      </template>
    </div>

    <div class="groupTitle">
      <h2 id="newTools" tabindex="-1">开始创作</h2>
      <button class="makeIdea" @click="emit('prototype')" aria-label="创意原型" title="从一个想法做出第一局能玩的游戏"><Glyph :i="9"/>创意原型</button>
      <button @click="emit('tools')">全部工具</button>
    </div>
    <div class="tiles tasks">
      <button v-for="task in tasks.slice(0,2)" :key="task.id" class="task" :aria-label="task.label" @click="emit('start', task.id)">
        <i :data-tone="toolTone(task.id)"><Glyph :i="task.id" /></i>
        <div><b>{{ task.label }}</b><small>{{ task.hint }}</small></div>
      </button>
      <div class="parts">
        <i :data-tone="toolTone(1)"><Glyph :i="1" /></i>
        <b>设计配件</b>
        <small>先选一种，之后可在作品里切换。</small>
        <div>
          <button @click="emit('start', 1)"><Glyph :i="1" /> 卡牌</button>
          <button @click="emit('start', 7)"><Glyph :i="7" /> 板块与版图</button>
        </div>
      </div>
      <button v-for="task in tasks.slice(2)" :key="task.id" class="task" :aria-label="task.label" @click="emit('start', task.id)">
        <i :data-tone="toolTone(task.id)"><Glyph :i="task.id" /></i>
        <div><b>{{ task.label }}</b><small>{{ task.hint }}</small></div>
      </button>
    </div>

    <template v-if="(docs.length > 1 || (docs.length && warning)) && !reading">
      <div class="groupTitle">
        <h2>{{ searching ? "全部草稿" : "最近打开" }}</h2>
        <button v-if="sessionSize>1 && !searching" class="forgetSession" title="仅忘记标签组合，保留全部草稿" @click="emit('forget-tabs')">忘记会话</button>
        <button v-if="docs.length > 3 || searching" @click="toggleList">{{ searching ? "收起" : "查看全部 · " + docs.length }}</button>
        <input v-if="docs.length > 3" type="search" aria-label="查找本地文档" v-model="query" placeholder="搜标题、版号、项目或组件" />
      </div>
      <div v-if="searching && pages > 1" class="paging">
        <button :disabled="page <= 1" @click="page--">上页</button>
        <span>{{ page }} / {{ pages }} · {{ filtered.length }} 份</span>
        <button :disabled="page >= pages" @click="page++">下页</button>
      </div>
      <div v-if="displayed.length" class="recentList">
        <button v-for="draft in displayed" :key="draft.id" class="row" :title="documentLabel(draft)" @click="emit('open', draft)">
          <Glyph :i="glyph(draft.tool)" :data-tone="toolTone(draft.tool)" />
          <b>{{ draft.title || "未命名" }}<em v-if="draft.family">{{ familyCaption(draft) }}</em></b>
          <span>{{ draft.project?.name ? draft.project.name + " · " : "" }}{{ tools[draft.tool] }}</span>
          <small>{{ modifiedAt(draft.date) }}</small>
        </button>
      </div>
      <p v-else-if="searching">没有匹配的草稿。<button @click="query = ''">清除搜索</button></p>
      </template>
    <div class="support">
      <button @click="emit('projects')">项目与素材</button>
      <button @click="emit('family')">游戏家族</button>
      <button @click="emit('resources')">设计资源库</button>
      <button @click="emit('assets')">个人资料库</button>
      <Inventory />
    </div>
    <p class="footnote" v-if="!desktop">草稿保存在此浏览器中。清除站点数据前，请用「备份与恢复」导出整库。</p>
    <p class="footnote" v-else-if="!muted">单份作品用「导出 JSON」。换设备前，请用「备份与恢复」保留项目和历史。</p>
    <div v-if="!muted && !reading" class="firstSteps">
      <strong>跟着做一遍<small>本机已完成 {{ completedLessons.filter(Boolean).length }} / {{ paths.length }}</small></strong>
      <button v-for="(path,i) in paths" :key="path.name" @click="emit('learn', i)">
        <b>{{ path.name }} ↗</b><small>{{ lessonHint(i) }}</small>
      </button>
    </div>
    <div class="examples">
      <strong>打开示例副本</strong>
      <button v-for="ex in examples" :key="ex.name" :aria-label="'示例 · ' + ex.name" :class="{sample: ex.name === '雾港集市'}" @click="emit('open', ex.make())">{{ ex.name }}</button>
    </div>
  </div>
</template>

<style scoped>
.launchpad { max-width: 1120px; margin: 0 auto; color: var(--ink); }
.launchpad button, .launchpad input { min-height: 44px; }
.launchTop, .support, .groupTitle, .examples, .paging {
  display: flex; align-items: center; flex-wrap: wrap; gap: 8px;
}
.launchTop { margin-bottom: 12px; }
.launchTop strong { margin-right: auto; font-size: 18px; }
.launchTop button, .support button, .examples button, .groupTitle button {
  color: #175a48; padding: 6px 12px; font-weight: 500;
}
.launchTop button:nth-last-child(-n+2), .groupTitle button, .examples button {
  background: transparent; border: 1px solid transparent;
}
.launchTop button:hover, .groupTitle button:hover, .examples button:hover { background: #e3ede5; }
.splash {
  display: flex; flex-direction: column; align-items: flex-start; justify-content: center;
  position: relative; overflow: hidden; isolation: isolate; min-height: 214px;
  border-radius: 16px; padding: 26px 36px; color: white; background: #133c36;
}
.splash strong, .splash button { display: flex; align-items: center; gap: 8px; font-weight: 600; }
.splash strong { color: #cce6d9; font-size: 13px; }
.splash h1 { font-size: clamp(24px, 2.6vw, 34px); line-height: 1.3; margin: 10px 0 6px; }
.splash p, .splash h1 { max-width: 65%; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
.splash p { margin: 0; color: inherit; }
.splash button { padding-inline: 18px; margin-top: 18px; max-width: 100%; overflow-wrap: anywhere; }
.landscape, .splash::after, .cover {
  position: absolute; z-index: -2; inset: 0 0 0 auto; height: 100%; width: 68%; pointer-events: none;
}
.splash::after {
  z-index: -1; content: ""; background: linear-gradient(90deg, #133c36, #133c3600 62%);
}
.cover { background: radial-gradient(#ffffff28 1px, transparent 1px) 0 0/19px 19px, #276154; }
.cover .glyph {
  position: absolute; right: 12%; top: 12%; width: 158px; height: 76%;
  padding: 16px; transform: rotate(8deg); color: #d7e8cf; stroke-width: 1;
}
.caution, .loading { background: #e9f0ea; color: #234d42; }
.caution { background: #fff0d8; color: #763819; }
.caution::after, .loading::after { display: none; }
.caution p, .caution h1, .loading p, .loading h1 { max-width: 100%; white-space: initial; }
.groupTitle { margin: 18px 0 8px; }
.groupTitle h2 { margin: 0 auto 0 0; font-size: 19px; }
.groupTitle input { width: min(245px, 100%); }
.groupTitle button.makeIdea {display:flex;align-items:center;justify-content:center;gap:6px;color:#125843;background:#e1f2e9;border:1px solid #a6caba;font-weight:650}
.groupTitle .makeIdea .glyph {width:18px;height:18px}
@media(max-width:420px){.groupTitle button.makeIdea{padding-inline:8px}.groupTitle .makeIdea .glyph{display:none}.groupTitle h2{font-size:17px}.groupTitle{gap:4px}}
.groupTitle small, .footnote, .tasks small, .row small { font-size: 13px; color: #536b62; }
.tiles.tasks {
  display: grid; grid-template-columns: repeat(3,minmax(0,1fr)); gap: 12px; margin-bottom: 0;
}
.tasks .parts {
  display: grid; grid-column: 3; grid-row: 1 / span 2; align-content: space-between;
  padding: 18px; gap: 8px; background: #edf2fa; border: 1px solid #d4e0f0; border-radius: 14px;
}
.parts > div { display: grid; gap: 8px; grid-template-columns: 1fr 1.2fr; }
.tasks .parts button {
  display: flex; gap: 6px; align-items: center; justify-content: center; min-height: 44px;
  font-weight: 600; padding: 6px; border-radius: 9px;
}
.tasks button::after { display: none; }
.tasks .task { display: flex; gap: 14px; padding: 16px; border-radius: 14px; }
.tasks .task:hover, .tasks .parts button:hover { border-color: #73a290; background: #f5fcf6; }
.tasks b { font-size: 16px; }
.tasks small { display: block; margin-top: 4px; }
.tasks i { flex-shrink: 0; width: 40px; height: 40px; border-radius: 11px; }
.tasks i .glyph { height: 23px; width: 23px; }
.recentList { border-radius: 12px; overflow: hidden; border: 1px solid var(--line); }
.recentList .row {
  flex-wrap: nowrap; text-align: left; border: 0; border-bottom: 1px solid var(--line);
  border-radius: 0; padding: 14px 18px; margin: 0;
}
.recentList .row:last-child { border: 0; }
.recentList .row .glyph { flex-shrink: 0; width: 32px; height: 32px; padding: 6px; border-radius: 8px; }
.recentList .row b, .recentList .row span { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.recentList .row b em { display:block; line-height:1.5; font-style:normal; font-weight:500; font-size:12px; margin-top:3px; overflow:hidden; text-overflow:ellipsis; color:#21634e; }
.recentList .row span { max-width: 35%; }
.recentList .row small { flex-shrink: 0; }
.paging { justify-content: center; margin: 8px 0; }
.support { margin-top: 16px; }
.launchpad .support > :deep(button) { min-height: 44px; font-weight: 500; background: transparent; border-color: transparent; color: #275e54; padding-inline: 10px }
.launchpad .support > :deep(button:hover) { background: white; border-color: var(--line) }
.launchpad .support { padding-bottom: 6px; border-bottom: 1px solid var(--line) }
.launchpad .firstSteps { background: #fff; border-color: var(--line); padding: 10px; border-radius: 12px }
.launchpad .firstSteps button { border: 0; box-shadow: inset 1px 0 var(--line); border-radius: 0 }
.launchpad .firstSteps button:hover { background: #eef5f1 }
.launchpad .firstSteps strong { font-size: 15px }
.launchpad .footnote { color: #48645c; line-height: 1.65 }
@media(max-width: 760px) {
 .launchpad .firstSteps button { box-shadow: inset 0 1px var(--line) }
 .launchpad .support { gap: 4px; padding-block: 5px; margin-top: 10px; border-top: 1px solid var(--line) }
 .launchpad .support > :deep(button) { padding-inline: 4px; font-size: 14px }
}
.footnote { margin: 10px 0; }
.examples { margin-top: 16px; border-top: 1px solid var(--line); padding-top: 12px; }
.examples .sample { display: inline-block; height: auto; width: auto; border-radius: 8px; }
@media (max-width: 925px) {
  .tasks .parts { padding: 14px; }
  .tasks .task { gap: 10px; padding: 12px; }
  .tasks .parts button .glyph { display: none; }
  .tasks .parts button { font-size: 13px; }
}
@media (max-width: 760px) {
  .launchTop strong, .groupTitle small, .recentList .row small { display: none; }
  .launchTop { gap: 4px; }
  .launchTop button, .examples button, .groupTitle button { font-size: 13px; padding: 4px 8px; }
  .launchTop button:nth-child(3) { margin-right: auto; }
  .splash { min-height: 166px; padding: 18px; }
  .splash h1, .splash p { max-width: 100%; }
  .splash p { font-size: 13px; }
  .splash::after { background: linear-gradient(90deg, #133c36, #133c36cc 38%, #133c3630); }
  .splash p { white-space: normal; overflow-wrap: anywhere; max-width: min(85%, 20em); text-shadow: 0 1px 2px #133c36; }
  .splash.caution p, .splash.loading p { max-width: 100%; text-shadow: none; }
  .splash button { margin-top: 12px; }
  .splash h1 { max-width: 100% }
  .tiles.tasks { grid-template-columns: repeat(2,minmax(0,1fr)); gap: 8px; }
  .tasks .parts { grid-column: 1/-1; grid-row: 2; padding: 12px; }
  .tasks .parts i, .tasks .parts small { display: none; }
  .tasks .parts button .glyph { display: inline; }
  .tasks .parts button { font-size: 14px; }
  .groupTitle input { width: 100%; }
  .support { display: grid; grid-template-columns: repeat(2,minmax(0,1fr)); }
  .support button { padding: 6px; font-size: 13px; }
  .examples { gap: 6px; }
  .examples strong { width: 100%; }
}
@media (max-width: 510px) {
  .tasks .task { flex-direction: column; align-items: start; gap: 8px; padding: 12px; }
  .tasks i { width: 34px; height: 34px; }
  .tasks b { font-size: 15px; }
  .tasks small { font-size: 12px; }
  .recentList .row { gap: 6px; }
  .launchTop button { padding-inline: 5px; }
}
@media (max-height: 550px) {
  .splash { min-height: 110px; padding: 14px 18px; }
  .splash strong, .splash p { display: none; }
  .splash.caution p { display: block; }
  .splash h1 { margin: 0; }
  .groupTitle { margin: 8px 0; }
}
</style>
