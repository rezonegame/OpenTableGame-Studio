<script setup lang="ts">
import { familyCaption, documentLabel, matchesDocument } from "./documentIdentity";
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
import { catalog, groups, toolGlyph, toolTone } from "./catalog";
const props = defineProps<{
  enabled:boolean;
  automatic:boolean;
  d?: Draft;
  docs: Draft[];
  prefs: Prefs;
}>();
const emit = defineEmits<{
  revealControl: [el:HTMLElement]; properties: []; help: []; review: []; objects: [];
  settings:[];assist:[];prototype:[];
  workspace:[prefs:Prefs, automatic:boolean];resources:[];inventory:[];library:[];family:[];specialty:[category:"parts"|"behavior"|"strategy"];experiment:[];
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
const auto=ref(false);
const draftSpace = ref<Prefs>({active:[],saved:[],compact:false});
function applySpace(){
  emit("workspace", draftSpace.value,auto.value);
  close();
}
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
type Action={draft?: Draft;tool?:number;title:string;tag:string;run:()=>void;control?:HTMLElement};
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
  if(tab==="工作空间"){
    draftSpace.value=JSON.parse(JSON.stringify(props.prefs));
    name.value="";
    auto.value=props.automatic;
  }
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
const keywords: Record<string,string> = Object.fromEntries(catalog.map(t=>[t.title,t.aliases]));
const directory=computed(()=>!pageOnly.value && !query.value.trim());
const resources=computed<Action[]>(()=>[
  {title:"创意原型",tag:"快速试作 · 灵感",run:()=>emit("prototype")},
  {title:"设计资源库",tag:"知识 · 设计方法",run:()=>emit("resources")},
  {title:"游戏家族",tag:"基础游戏 · 扩展包 · 系列作品 · 组合预演 · 冲突 · 资产更新 · 版本演进 · 制作交付",run:()=>emit("family")},
  {title:"个人资料库",tag:props.d?"卡牌资产 · 整组 · 模板":"卡牌资产 · 整组",run:()=>emit("library")},
  {title:"实体库存",tag:"个人配件库",run:()=>emit("inventory")},
]);
const actions = computed(() => {
  if (pageOnly.value && !query.value.trim()) return pageActions.value;
  const out: Action[]=[];
  if(pageOnly.value)out.push(...pageActions.value);
  else {
    for(const group of groups)for(const i of group.ids)out.push({
      tool:i,title:tools[i],tag:props.d?(props.prefs.active.includes(i)?"切换组件":"临时打开"):"新建文档",
      run:()=>emit("go",i),
    });
    out.push(...resources.value);
    if(query.value.trim()){
      const commands:Action[]=[
        {title:"配件资产",tag:"复用版图 · 标记 · 板块",run:()=>emit("specialty","parts")},
        {title:"策略资产",tag:"玩家决策 · 复用策略 · 自动试玩",run:()=>emit("specialty","strategy")},
        {title:"行为资产",tag:"复用机制 · 行动 · 阶段",run:()=>emit("specialty","behavior")},
      ];
      if(props.d?.sequence)commands.push({title:"行动试验台",tag:"单独验证 · 资源门槛",run:()=>emit("experiment")});
      out.push(...commands.filter(v=>!pageActions.value.some(a=>a.title===v.title)));
    }
    if (props.d)
      out.push(
        { title: "回到启动台", tag: "", run: () => emit("home") },
        { title: "切换极简与标准模式", tag: "专注模式 F8", run: () => emit("focus") },
        { title: "立即保存", tag: "Ctrl / ⌘ S", run: () => emit("save") },
      );
    out.push({title:"设置",tag:"工作台",run:()=>emit("settings")});
    if(props.enabled&&props.d)out.push({title:"设计助手",tag:"AI",run:()=>emit("assist")});
    if(query.value.trim())for (const d of others.value)
      out.push({
        title: d.title || "未命名",
        draft:d, tag: familyCaption(d) || "打开草稿",
        run: () => emit("open", d),
      });
    if(query.value.trim())out.push(...pageActions.value);
  }
  const terms = query.value.trim().toLowerCase().split(/\s+/);
  const draftTerms=terms.filter(t=>t!=="打开草稿");
  return out.filter(v => {
    if (v.draft) return matchesDocument(v.draft,draftTerms);
    const aliases = Object.hasOwn(keywords,v.title) ? keywords[v.title] : "";
    const text = (v.title + v.tag + " " + aliases).toLowerCase();
    return terms.every(term => text.includes(term));
  }).sort((a,b)=>Number(b.title===query.value.trim())-Number(a.title===query.value.trim()));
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
  if ([...presets,...draftSpace.value.saved].some((p) => p.name === n)) {
    message.value = "工作空间名称已存在";
    return;
  }
  draftSpace.value.saved.push({ name: n, ids: [...draftSpace.value.active] });
  name.value = "";
  message.value = "点击完成保存此组合";
}
const headings = computed(()=>{
  const names:Record<number,string>={};
  let i=0;
  for(const g of groups){ names[i]=g.title; i+=g.ids.length; }
  names[i]="资料";
  names[i+resources.value.length]="常用命令";
  return names;
});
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
          :aria-describedby="actions.length ? 'command-selection' : undefined"
          type="search"
          :placeholder="pageOnly ? '查找本页可用操作' : '查找组件、草稿或操作'"
          v-model="query"
          @input="restartSearch"
          @keydown.esc="!$event.isComposing && ($event.preventDefault(),close())"
          aria-label="搜索命令或草稿"
          @keydown.down="!$event.isComposing && ($event.preventDefault(), jump(1))"
          @keydown.up="!$event.isComposing && ($event.preventDefault(), jump(-1))"
          @keydown.enter="!$event.isComposing && actions[cursor] && ($event.preventDefault(), $event.shiftKey ? revealControl(actions[cursor]) : act(actions[cursor].run))"
        />
        <span id="command-selection" class="commandSelection" role="status">{{actions[cursor]?.title}} {{actions[cursor]?.tag}}</span>
        <div class="results" :class="{directory}" aria-label="命令结果" role="group">
          <p v-if="directory" class="scopeNote">{{ d ? '在当前作品中切换 · '+d.title : '选择工具新建作品' }}</p>
          <template v-for="(a, i) in actions" :key="i">
          <b v-if="directory && headings[i]" class="directoryTitle" :data-tone="a.tool===undefined ? undefined : toolTone(a.tool)">{{headings[i]}}</b>
          <div class="actionLine" :class="{ toolAction: a.tool!==undefined }">
          <button
            class="cmd" :aria-current="a.tool!==undefined && d?.tool===a.tool ? 'page' : undefined"
            :class="{ highlight: i === cursor, familyResult: a.draft?.family }"
            @click="act(a.run)"
          >
            <Glyph v-if="a.tool!==undefined" :i="toolGlyph(a.tool)" :data-tone="toolTone(a.tool)"/>
            <b>{{ a.title }}</b
            ><small>{{ a.tag }}</small>
          </button>
          <button v-if="a.control" class="findControl" :aria-label="'定位控件 '+a.title" @click="revealControl(a)">定位</button>
          </div>
          </template>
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
        <h3>{{d?'当前作品的常用组件':'默认工作空间'}}</h3>
        <p>隐藏组件仍可临时打开。点击「完成」后生效，关闭面板放弃本次调整。</p>
        <div class="actions">
          <button
            v-for="p in presets"
            :key="p.name"
            @click="auto=false; draftSpace.active = [...p.ids]"
          >
            {{ p.name }}
          </button>
        </div>
        <label v-if="!d" class="dense"><input type="checkbox" v-model="auto"/>新作品按任务自动选择常用组件</label>
        <div class="choices">
          <label v-for="(t, i) in tools" :key="t"
            ><input
              type="checkbox"
              :value="i"
              v-model="draftSpace.active" @change="auto=false"
              :disabled="draftSpace.active.length === 1 && draftSpace.active.includes(i)"
            /><Glyph :i="toolGlyph(i)" :data-tone="toolTone(i)" />{{ t }}</label
          >
        </div>
        <label class="dense"
          ><input type="checkbox" v-model="draftSpace.compact" />紧凑布局</label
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
          <span v-for="(p, i) in draftSpace.saved" :key="p.name"
            ><button @click="auto=false; draftSpace.active = [...p.ids]">{{ p.name }}</button
            ><button
              :aria-label="'移除组合 ' + p.name"
              @click="draftSpace.saved.splice(i, 1)"
            >
              ×
            </button></span
          >
        </div>
        <div class="actions"><button @click="close">取消</button>
        <button class="primary" @click="applySpace">完成</button></div>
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
                {{ documentLabel(o) }}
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
.results.directory { display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:5px;max-height:52dvh;align-content:start }
.directoryTitle,.scopeNote {grid-column:1/-1;font-size:13px;color:#426557;margin:6px 0 2px;overflow-wrap:anywhere}
.actionLine .cmd.familyResult {align-items:flex-start;flex-direction:column;gap:3px;white-space:normal}
.actionLine .cmd.familyResult small {display:block;color:#21634e;font-size:12px}
.directory .cmd {justify-content:center;padding:8px 4px;min-height:44px;white-space:normal;text-align:center}
.directory .cmd small{display:none}
/* Current component and keyboard cursor are independent states. */
.commandSelection {position:absolute;clip-path:inset(50%);width:1px;height:1px;overflow:hidden}
.manager .directoryTitle{display:flex;align-items:center;gap:10px;color:var(--tone,#47665f);font-weight:650;margin-top:10px}
.directoryTitle::after{content:"";height:1px;flex:1;background:var(--line)}
.manager .toolAction .cmd{justify-content:flex-start;padding-inline:10px;gap:9px;text-align:left}
.toolAction .cmd .glyph{width:27px;height:27px;border-radius:7px;padding:4px;flex:none}
.toolAction .cmd small{margin-left:auto}
.manager .directory .cmd[aria-current]{color:var(--green);background:#e2f1e9;box-shadow:inset 3px 0 var(--green)}
.manager .directory .actionLine:not(.toolAction) .cmd{font-weight:400;justify-content:flex-start;padding-inline:10px}
.manager .directory .actionLine:not(.toolAction) b{font-weight:500}
.manager .directory .cmd:hover{background:#edf4f1}
@media(max-width:400px){
 .manager .toolAction .cmd{padding-inline:5px;gap:5px}
 .toolAction .cmd .glyph{width:24px;height:24px;padding:3px}
}
@media(max-width:550px){.results.directory{grid-template-columns:repeat(2,minmax(0,1fr))}.manager{padding:14px}}
</style>
