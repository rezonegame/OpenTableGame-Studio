<script setup lang="ts">
import { ref, shallowRef, computed, nextTick } from "vue";
import {
  tools,
  imported, validateDraft,
  type Draft,
  type Piece,
  resolved,
  piece,
} from "./model";
import {
  presets,
  reference as rawRef,
  changed,
  type Prefs,
  type Snapshot,
} from "./workspace";
import { versions, pin, checkpoint } from "./versions";
import { guides, nextTools } from "./guide";
import Glyph from "./Glyph.vue";
const props = defineProps<{
  enabled:boolean;
  d?: Draft;
  docs: Draft[];
  prefs: Prefs;
}>();
const emit = defineEmits<{
  revealControl: [el:HTMLElement]; properties: []; help: []; review: []; objects: [];
  settings:[];assist:[];
  go: [n: number];
  open: [d: Draft];
  restore: [d: Draft];
  recover: [id: string];
  locate: [p: Piece];
  home: [];
  focus: [];
  save: [];
}>();
const restoring = ref(false);
const opened = ref(false);
const panel = ref<HTMLDialogElement>(),
  screen = ref("命令"),
  query = ref(""),
  search = ref<HTMLInputElement>(),
  message = ref(""),
  name = ref(""),
  label = ref(""),
  index = ref(-1),
  list = ref<Snapshot[]>([]),
  loading = ref(false);
const source = ref(""),
  object = ref("");
const others = computed(() => props.docs.filter((d) => d.id !== props.d?.id));
const origin = computed(() => others.value.find((d) => d.id === source.value));
function reference(d: Draft, item: string) {
  const r = rawRef(d, item);
  if (r)
    r.text = resolved(
      d,
      d.items.find((p) => p.id === item),
    );
  return r;
}
const preview = computed(
  () => origin.value && reference(origin.value, object.value),
);
const refs = computed(
  () =>
    props.d?.items
      .filter((p) => p.reference)
      .map((p) => {
        const d = others.value.find((d) => d.id === p.reference!.doc);
        const latest = d && reference(d, p.reference!.item);
        return {
          p,
          d,
          latest,
          status: !latest
            ? "来源缺失"
            : changed(p.reference!, latest)
              ? "有更新"
              : "已同步",
        };
      }) ?? [],
);
const linkMode = ref("snapshot");
function insert() {
  const d = props.d!,
    r = preview.value!;
  const p = piece(
    r.title,
    "note",
    50,
    d.items.reduce((y, p) => Math.max(y, p.y + 194), 68),
    r.text,
  );
  if (linkMode.value !== "copy")
    p.reference = { ...r, live: linkMode.value === "live" };
  d.items.push(p);
  close();
  emit("locate", p);
}
function refresh(entry: (typeof refs.value)[number]) {
  const { p, latest } = entry;
  if (!latest || !confirm("用来源的名称和内容替换当前便签？将保留布局与连线。"))
    return;
  p.title = latest.title;
  p.text = latest.text;
  p.reference = { ...latest, live: p.reference?.live };
}
function close() {
  panel.value?.close();
}
function onClosed() {
  // WebView can deliver a queued close event after the next showModal().
  if (panel.value?.open) return;
  request++;
  opened.value = false;
  pageActions.value = [];
  list.value = [];
  cursor.value = 0;
}
function act(fn: () => void) {
  close();
  fn();
}
let request = 0;
const readFailed = ref(false);
type Action={title:string;tag:string;run:()=>void;control?:HTMLElement};
const pageOnly=ref(false);
const pageActions=shallowRef<Action[]>([]);
function collectActions():Action[] {
  const result:Action[]=[];
  // Only opted-in controls in the mounted editor. Reuse their normal handlers.
  for(const el of document.querySelectorAll<HTMLElement>(".workspace [data-studio]")) {
    const title=el.dataset.studio;
    if(!title || el.closest("dialog, [inert], [hidden], [style*='display: none']") ||
      el.matches(":disabled") || result.some(a=>a.title===title))continue;
    const field=el.matches("input,textarea,select");
    result.push({title,control:el,tag:field?"填写":el.hasAttribute("data-copy")?"Ctrl / ⌘ D":"本页",run:()=>{
      if(!el.isConnected || el.matches(":disabled"))return;
      for(let parent=el.parentElement;parent;parent=parent.parentElement)
        if(parent instanceof HTMLDetailsElement)parent.open=true;
      if(!el.closest(".plane,aside"))el.scrollIntoView({block:"nearest"});
      if(field)el.focus();
      else el.click();
    }});
  }
  result.push(
    {title:"切换属性栏",tag:"F4",run:()=>emit("properties")},
    {title:"设计对象",tag:"Ctrl ⇧ P",run:()=>emit("objects")},
    {title:"设计检查",tag:"Ctrl ⇧ F",run:()=>emit("review")},
    {title:"操作指南",tag:"F1",run:()=>emit("help")},
  );
  return result;
}
function revealControl(a:Action){
  const el=a.control;
  if(el)act(()=>emit("revealControl",el));
}
const nextStep=computed(()=>props.d && nextTools[props.d.tool]);
function setScope(local:boolean){
  pageOnly.value=local;
  restartSearch();
  search.value?.focus();
}
function show(tab = "命令",local=false) {
  pageOnly.value=local;
  pageActions.value=props.d && tab==="命令" ? collectActions() : [];
  request++;
  readFailed.value = false;
  list.value = [];
  loading.value = false;
  opened.value = true;
  cursor.value = 0;
  screen.value = tab;
  query.value = "";
  message.value = "";
  label.value = "";
  index.value = -1;
  source.value = others.value[0]?.id ?? "";
  object.value = "";
  if (!panel.value?.open) panel.value?.showModal();
  if (tab === "版本历史") fetchList(versions(props.d!.id));
  nextTick(() => search.value?.focus());
}
defineExpose({ show });
async function fetchList(job: Promise<Snapshot[]>) {
  const id=++request;
  loading.value = true;
  message.value = "";
  try {
    const rows = await job;
    if (id!==request || !panel.value?.open) return;
    list.value=rows;
    index.value = -1;
    readFailed.value=false;
  } catch (e) {
    if (id!==request) return;
    message.value = String(e);
    readFailed.value=true;
  } finally {
    if(id===request) loading.value=false;
  }
}
function copySnapshot(s:Snapshot) {
  if(!detail.value)return;
  const copy=imported(s.data);
  copy.title += " · 历史副本";
  act(()=>emit("open",copy));
}
async function restore(s: Snapshot) {
  const d = props.d!;
  if (!confirm("恢复该版本？当前内容会先保存为恢复前版本。")) return;
  loading.value = true;
  try {
    restoring.value = true;
    imported(s.data);
    const next = JSON.parse(s.data) as Draft;
    if (next.id !== d.id) throw Error("版本不属于当前文档");
    await checkpoint(d.id, JSON.stringify(d), "恢复前版本");
    close();
    emit("restore", next);
  } catch (e) {
    message.value = String(e);
  } finally {
    restoring.value = false;
    loading.value = false;
  }
}
const detail = computed(() => {
  try {
    const d=validateDraft(JSON.parse(list.value[index.value].data),true);
    return d.id===props.d?.id ? d : undefined;
  } catch {
    return undefined;
  }
});
const tabs = computed(() =>
  props.d
    ? ["命令", "工作空间", "跨文档引用", "版本历史"]
    : ["命令", "工作空间"],
);
const keywords: Record<string, string> = {
  构思画板: "便签 连线 无限画板 头脑风暴",
  卡牌设计: "卡片 排版 牌背 牌组",
  规则书: "说明书 章节 写规则",
  设计实验室: "概率 骰子 抽牌 分析",
  制作清单: "打印 补打 裁切 PDF 试印 校准 分批 纸样",
  试玩记录: "测试 反馈 复盘",
  开局配置: "人数 初始资源 方案",
  板块与版图: "地图 地块 拼图",
  批量设计: "表格 CSV 导入",
  设计方法: "模板 灵感 资料库",
  虚拟桌面: "摆放 模拟",
  机制编排: "阶段 回合 行动 推演",
};
const actions = computed(() => {
  if (pageOnly.value && !query.value.trim()) return pageActions.value;
  const out: Action[]=[];
  if(pageOnly.value)out.push(...pageActions.value);
  else {
    out.push(...tools.map(
      (title, i) => ({
        title,
        tag: props.d
          ? props.prefs.active.includes(i)
            ? "切换组件"
            : "临时打开"
          : "新建文档",
        run: () => emit("go", i),
      }),
    ));
    if (props.d)
      out.unshift(
        { title: "回到启动台", tag: "", run: () => emit("home") },
        { title: "专注模式", tag: "F8", run: () => emit("focus") },
        { title: "立即保存", tag: "Ctrl / ⌘ S", run: () => emit("save") },
      );
    out.push({title:"设置",tag:"工作台",run:()=>emit("settings")});
    if(props.enabled&&props.d)out.push({title:"设计助手",tag:"AI",run:()=>emit("assist")});
    for (const d of others.value)
      out.push({
        title: d.title || "未命名",
        tag: "打开草稿",
        run: () => emit("open", d),
      });
    out.push(...pageActions.value);
  }
  const terms = query.value.trim().toLowerCase().split(/\s+/);
  return out.filter(v => {
    const aliases = v.tag === "打开草稿" ? "" : keywords[v.title] ?? "";
    const text = (v.title + v.tag + " " + aliases).toLowerCase();
    return terms.every(term => text.includes(term));
  });
});
const cursor = ref(0);
function restartSearch(){
  cursor.value=0;
  const list=panel.value?.querySelector(".results");
  if(list)list.scrollTop=0;
}
function jump(n: number) {
  cursor.value = Math.max(
    0,
    Math.min(actions.value.length - 1, cursor.value + n),
  );
  panel.value
    ?.querySelectorAll(".cmd")
    [cursor.value]?.scrollIntoView({ block: "nearest" });
}
function savePreset() {
  const n = name.value.trim();
  if (!n) return;
  if (props.prefs.saved.some((p) => p.name === n)) {
    message.value = "工作空间名称已存在";
    return;
  }
  props.prefs.saved.push({ name: n, ids: [...props.prefs.active] });
  name.value = "";
  message.value = "工作空间已保存";
}
</script>
<template>
  <dialog
    ref="panel"
    class="manager" aria-label="工作台命令与设置"
    @cancel="restoring && $event.preventDefault()"
    :inert="restoring"
    @close="onClosed"
  >
    <template v-if="opened"
      ><div class="tabs">
        <button
          v-for="t in tabs"
          :key="t"
          :aria-pressed="t === screen"
          @click="show(t)"
        >
          {{ t }}</button
        ><button style="margin-left: auto" aria-label="关闭面板" @click="close">
          ×
        </button>
      </div>
      <p v-if="message" role="status">{{ message }}</p>
      <template v-if="screen === '命令'">
        <div v-if="d" class="commandScope">
          <button :aria-pressed="!pageOnly" @click="setScope(false)">全部命令</button>
          <button :aria-pressed="pageOnly" @click="setScope(true)">{{tools[d.tool]}} · 本页</button>
        </div>
        <div class="actionIntro" v-if="pageOnly && d && !query.trim()">
          <b>{{guides[d.tool][0]}}</b>
          <span>点名称执行，点「定位」只找到控件。键盘可用 Shift + Enter 定位。</span>
        </div>
        <input
          ref="search"
          type="search"
          :placeholder="pageOnly ? '查找本页可用操作' : '查找组件、草稿或操作'"
          v-model="query"
          @input="restartSearch"
          aria-label="搜索命令或草稿"
          @keydown.down="!$event.isComposing && ($event.preventDefault(), jump(1))"
          @keydown.up="!$event.isComposing && ($event.preventDefault(), jump(-1))"
          @keydown.enter="!$event.isComposing && actions[cursor] && ($event.preventDefault(), $event.shiftKey ? revealControl(actions[cursor]) : act(actions[cursor].run))"
        />
        <div class="results">
          <div v-for="(a, i) in actions" :key="i" class="actionLine">
          <button
            class="cmd"
            :class="{ highlight: i === cursor }"
            @click="act(a.run)"
          >
            <b>{{ a.title }}</b
            ><small>{{ a.tag }}</small>
          </button>
          <button v-if="a.control" class="findControl" :aria-label="'定位控件 '+a.title" @click="revealControl(a)">定位</button>
          </div>
          <p v-if="!actions.length && pageOnly">当前没有匹配操作。<button @click="setScope(false)">搜索全部命令</button></p>
          <p v-else-if="!actions.length">没有匹配项。试试「打印」「便签」「回合」或草稿名。</p>
        </div>
        <button v-if="pageOnly && nextStep && !query.trim()" class="nextTool" @click="act(()=>emit('go',nextStep![0]))">
          <span>{{nextStep[1]}}</span><b>{{tools[nextStep[0]]}} →</b>
        </button>
        <small class="cmdHelp">↑ ↓ 选择　Enter 执行　Esc 关闭　{{pageOnly?'Ctrl / ⌘ + / 本页操作':'Ctrl / ⌘ K 全部命令'}}</small>
      </template>
      <template v-if="screen === '工作空间'">
        <button class="settingsLink" @click="act(()=>emit('settings'))">设置</button>
        <h3>选择常用组件</h3>
        <p>隐藏组件不影响文档内容。通过命令或已有草稿仍可临时打开。</p>
        <div class="actions">
          <button
            v-for="p in presets"
            :key="p.name"
            @click="prefs.active = [...p.ids]"
          >
            {{ p.name }}
          </button>
        </div>
        <div class="choices">
          <label v-for="(t, i) in tools" :key="t"
            ><input
              type="checkbox"
              :value="i"
              v-model="prefs.active"
              :disabled="prefs.active.length === 1 && prefs.active.includes(i)"
            /><Glyph :i="i" />{{ t }}</label
          >
        </div>
        <label class="dense"
          ><input type="checkbox" v-model="prefs.compact" />紧凑布局</label
        >
        <div class="line">
          <input placeholder="个人工作空间名称" v-model="name" /><button
            @click="savePreset"
            :disabled="!name.trim()"
          >
            保存组合
          </button>
        </div>
        <div class="actions">
          <span v-for="(p, i) in prefs.saved" :key="p.name"
            ><button @click="prefs.active = [...p.ids]">{{ p.name }}</button
            ><button
              :aria-label="'移除组合 ' + p.name"
              @click="prefs.saved.splice(i, 1)"
            >
              ×
            </button></span
          >
        </div>
        <button class="primary" @click="close">完成</button>
      </template>
      <template v-if="screen === '版本历史' && d">
        <h3>本机版本 · {{ d.title }}</h3>
        <p>
          编辑前自动留存，连续编辑间隔两分钟再记录。最多保留 16
          个自动版本，锁定版本单独保留。
        </p>
        <div class="line">
          <input placeholder="版本名称（可选）" v-model="label" /><button
            class="primary"
            :disabled="loading"
            @click="
              fetchList(
                checkpoint(
                  d.id,
                  JSON.stringify(d),
                  label.trim() || '手动版本',
                  true,
                ),
              )
            "
          >
            保存并锁定
          </button>
        </div>
        <button v-if="readFailed" @click="act(()=>emit('recover',d!.id))">检查可恢复的历史副本</button>
        <p v-else-if="!list.length && !loading">暂无历史版本</p>
        <div class="results">
          <div class="line" v-for="(v, i) in list" :key="i">
            <button
              class="cmd"
              :class="{ highlight: index === i }"
              @click="index = i"
            >
              {{ v.label }}<small>{{ new Date(v.at).toLocaleString() }}</small>
            </button>
            <button :disabled="loading" @click="fetchList(pin(d.id, i, v.at))">
              {{ v.locked ? "解锁" : "锁定" }}
            </button>
          </div>
        </div>
        <section v-if="detail">
          <h3>{{ detail.title }}</h3>
          <p>
            {{ tools[detail.tool] }} · {{ detail.items.length }} 个画板对象 ·
            {{ detail.atlas?.tiles.length || 0 }} 款板块 ·
            {{ detail.plays.length }} 条试玩记录
          </p>
          <p>
            {{
              detail.items
                .slice(0, 5)
                .map((p) => p.title)
                .join("、")
            }}　{{ detail.rules.slice(0, 100) }}
          </p>
          <small>独立副本不会替换当前文档，制作批次归档，不沿用原项目与库存。</small>
          <button :disabled="loading" @click="copySnapshot(list[index])">作为独立副本打开</button>
          <button :disabled="loading" @click="restore(list[index])">
            恢复此版本
          </button>
        </section>
        <p v-else-if="index>=0">这个版本无法安全读取，请选择其他版本。原稿未改动。</p>
      </template>
      <template v-if="screen === '跨文档引用' && d">
        <h3>从本机草稿引用内容</h3>
        <p>
          在当前画板保留文字副本。来源更新后可手动刷新，来源缺失时仍可查看。
        </p>
        <template v-if="origin">
          <label
            >来源文档<select v-model="source" @change="object = ''">
              <option v-for="o in others" :key="o.id" :value="o.id">
                {{ o.title }}
              </option>
            </select></label
          >
          <label
            >引用内容<select v-model="object">
              <option value="">规则书</option>
              <option v-for="p in origin.items" :key="p.id" :value="p.id">
                {{ p.title }}
              </option>
            </select></label
          >
          <p>{{ preview?.text.slice(0, 160) || "内容为空" }}</p>
          <label
            >关联方式<select v-model="linkMode">
              <option value="snapshot">关联快照 · 手动刷新</option>
              <option value="live">动态引用 · 打开时更新未修改的字段组</option>
              <option value="copy">独立副本</option>
            </select></label
          ><button class="primary" @click="insert">引用到画板</button></template
        >
        <p v-else>先创建另一份草稿即可引用。</p>
        <section v-for="r in refs" :key="r.p.id">
          <b>{{ r.p.title }} · {{ r.status }}</b>
          <p>
            {{
              r.latest?.text.slice(0, 120) ?? r.p.reference?.text.slice(0, 120)
            }}
          </p>
          <button @click="act(() => emit('locate', r.p))">定位副本</button>
          <button v-if="r.d" @click="act(() => emit('open', r.d!))">
            打开来源
          </button>
          <button v-if="r.latest" @click="refresh(r)">刷新副本</button>
          <button @click="delete r.p.reference">解除引用</button>
        </section></template
      >
    </template>
  </dialog>
</template>
<style scoped>
.manager {
  width: 610px;
  max-width: 94vw;
  max-height: 84vh;
  overflow: auto;
  border: 0;
  border-radius: 18px;
  color: inherit;
  padding: 22px;
  box-shadow: 0 20px 90px #0c262745;
  overflow-wrap: anywhere;
}
.manager::backdrop {
  background: #102c3366;
}
.tabs {
  margin-bottom: 16px;
}
.manager input:not([type="checkbox"]),
select {
  margin: 0;
  width: 100%;
  padding: 10px;
}
.manager input[type="checkbox"] {
  width: auto;
  margin: 0;
  accent-color: #167262;
}
.choices {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 6px;
}
.choices label,
.dense {
  display: flex;
  align-items: center;
  gap: 12px;
  background: #f1f6f5;
  padding: 10px 14px;
  border-radius: 8px;
  margin: 0;
}
.dense {
  margin: 10px 0;
}
.results {
  max-height: 36vh;
  overflow: auto;
  margin: 10px 0;
}
.cmd {
  display: flex;
  justify-content: space-between;
  width: 100%;
  border: none;
  text-align: left;
  gap: 10px;
  align-items: center;
  overflow-wrap: anywhere;
}
.cmd small,
.line button:not(.cmd) {
  flex: none;
}
.highlight {
  background: #dceee7;
}
section {
  border-top: 1px solid #d8e6e1;
  margin-top: 14px;
  padding: 12px 0;
}
section button {
  margin-right: 6px;
}
.actionIntro{display:grid;gap:4px;margin-bottom:10px}
.actionIntro span{font-size:13px;line-height:1.5;color:#516960}
.actionLine,.nextTool{display:flex;gap:6px;align-items:center}
.actionLine .cmd{min-width:0;flex:1;min-height:40px}
.findControl{color:#176752;background:#f3f8f6;font-size:13px;min-height:36px;flex:none}
.nextTool{width:100%;justify-content:space-between;background:#eff7f2;color:#145841;margin:4px 0 10px;white-space:normal;text-align:left}
.nextTool b{flex:none}
@media(max-width:600px){.actionLine button{min-height:44px}.actionLine .cmd small{display:none}.actionLine b{white-space:normal}.actionIntro span{font-size:12px}}
</style>
