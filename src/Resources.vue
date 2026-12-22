<script setup lang="ts">
import { localStorage } from "./storage.ts";
import { ref, shallowRef, onMounted, nextTick, computed, watch } from "vue";
import { invoke } from "@tauri-apps/api/core";
import { desktop, output } from "./io";
import {
  checklist, core, empty, parsePack, install, readShelf, catalog, find, categories, template,
  type Pack, type Shelf,
} from "./resources";
import { suggestKnowledge } from "./knowledge";
import { changeSummary, relatedEntries, taskFor, tasks, toolFor, checks, type Task } from "./knowledgePaths";
import { scenario, checkResult, type Scenario } from "./knowledgeChecks";
import { toolByKey } from "./catalog";
import type { Draft, Method } from "./model";
import type { IdeaSeed } from "./ideaLab";

const props = defineProps<{ pairing?: boolean; d?: Draft; initialKey?: string }>();
const emit = defineEmits<{
  close: []; collect:[text:string]; use: [m: Method]; go:[tool:number];
  prototype:[seed:IdeaSeed];
}>();
const dialog = ref<HTMLDialogElement>(), input = ref<HTMLInputElement>();
const results = ref<HTMLElement>(), detail = ref<HTMLElement>();
const shelf = shallowRef(empty()), manage = ref(false), favorite = ref(false);
const selected = ref(props.initialKey ?? ""), task = ref<Task|"">("");
const q = ref(""), kind = ref(""), pack = ref("");
const notice = ref(""), busy = ref(false), failed = ref(false), limit = ref(60);
const pending = shallowRef<Pack>();
const changes = computed(()=> pending.value && changeSummary(shelf.value,pending.value));
const impact = computed(()=>{
  const diff=changes.value;
  if(!diff) return [];
  return [
    {label:"新增",items:diff.added},
    {label:"修改",items:diff.changed},
    {label:"移除",items:diff.removed},
  ].filter(row=>row.items.length);
});
const list = computed(() => catalog(shelf.value));
const byKey = computed(()=>new Map(list.value.map(e=>[e.key,e])));
const recommended = computed(()=>suggestKnowledge(props.d));
const hits = computed(() => {
  const entries=find(list.value,q.value,kind.value,pack.value,favorite.value ? shelf.value.stars : undefined);
  return task.value ? entries.filter(e=>taskFor(e)===task.value) : entries;
});
const current = computed(() => hits.value.find(x=>x.key===selected.value) ?? hits.value[0]);
const target=computed(()=>current.value && toolByKey.get(toolFor(current.value)));
const related=computed(()=>current.value?relatedEntries(current.value,list.value):[]);
const picks=ref<string[]>([]);
const checksTaken=ref(new Map<string,string>());
const chosen=computed(()=>picks.value.flatMap(k=>byKey.value.get(k)??[]));
const listText=computed(()=>checklist(chosen.value,checksTaken.value));
const test=ref<Scenario>();
function resetTest(){
  const key=current.value?.check;
  test.value=key ? scenario(key,props.d) : undefined;
}
watch([()=>current.value?.key,()=>current.value?.check],resetTest,{immediate:true});
const result=computed(()=>test.value && checkResult(test.value));
function pick(key:string) {
  if(picks.value.includes(key)) checksTaken.value.delete(key);
  else if(result.value && current.value?.key===key) checksTaken.value.set(key,result.value);
  picks.value=toggle(picks.value,key);
}
function seed(){
  const e=current.value;
  if(!e)return;
  const hasObservation=e.prompts.length>1;
  emit("prototype",{
    title:e.name, source:"设计资源库 · "+e.name,
    text:hasObservation ? e.prompts.slice(0,-1).join("\n") : e.prompts[0],
    question:hasObservation ? e.prompts.at(-1) : undefined,
  });
}
async function downloadList(){
  try{
    if(await output("桌游设计检查清单","md",listText.value))notice.value="已提交清单导出。";
  }catch(e){notice.value=String(e)}
}

const storage="otgs.resources";
let previous:string|null=null;
onMounted(async () => {
  dialog.value!.showModal();
  busy.value = true;
  try {
    previous = desktop ? await invoke<string>("read_resources") : localStorage.getItem(storage);
    shelf.value = readShelf(previous);
    if (props.initialKey) await select(props.initialKey);
  } catch (e) {
    failed.value = true;
    notice.value = "本地资料加载失败，已暂停写入。" + String(e);
  } finally {
    busy.value = false;
  }
});

watch([q,kind,pack,favorite,task],()=>{
  selected.value="";
  limit.value=60;
  if(results.value) results.value.scrollTop=0;
},{flush:"sync"});
function clear() {
  kind.value=pack.value=q.value=selected.value=task.value="";
  favorite.value=false;
}
function topic(t:Task|""){
  clear();
  task.value=t;
}
function filterTag(t:string) {
  clear();
  q.value=t;
}
async function select(key:string,stayInList=false){
  const index=hits.value.findIndex(e=>e.key===key);
  if(index<0) return;
  limit.value=Math.max(limit.value,index+1);
  selected.value=key;
  await nextTick();
  const listBox=results.value;
  const button=listBox?.querySelector<HTMLElement>("button[aria-pressed=true]");
  if(button && listBox && !stayInList){
    listBox.scrollTop+=button.getBoundingClientRect().top-listBox.getBoundingClientRect().top-10;
  }
  if(detail.value){
    detail.value.scrollTop=0;
    if(window.matchMedia("(max-width:680px)").matches)
      detail.value.scrollIntoView({block:"start"});
  }
}
function snapshot(){
  return {q:q.value,kind:kind.value,pack:pack.value,task:task.value,favorite:favorite.value,
    selected:current.value?.key,trial:test.value};
}
const trail=ref<ReturnType<typeof snapshot>[]>([]);
function follow(key:string){
  trail.value=[...trail.value.slice(-11),snapshot()];
  clear();
  select(key);
}
async function back(){
  const row=trail.value.pop();
  if(!row)return;
  q.value=row.q;
  kind.value=row.kind;
  pack.value=row.pack;
  task.value=row.task;
  favorite.value=row.favorite;
  if(row.selected)await select(row.selected);
  if(row.trial && row.selected===current.value?.key)test.value=row.trial;
}
function switchView(management:boolean){
  manage.value=management;
  if(!failed.value)notice.value="";
  if(!management) nextTick(()=>{if(current.value)select(current.value.key,true)});
}
async function save(next: Shelf, msg = "") {
  if (busy.value || failed.value) return;
  busy.value = true;
  try {
    const data = JSON.stringify(next);
    if (desktop) await invoke("write_resources", { data, expected:previous });
    else {
      const commit=()=>{
        if(localStorage.getItem(storage)!==previous)throw Error("其他窗口已更改资料，请重新打开资料库。");
        localStorage.setItem(storage, data);
      };
      if(navigator.locks?.request)await navigator.locks.request(localStorage.name(storage),commit);
      else commit();
    }
    previous=data;
    const changedPacks=shelf.value.packs!==next.packs || shelf.value.disabled!==next.disabled;
    shelf.value = next;
    notice.value = msg;
    pending.value = undefined;
    if(changedPacks) {
      trail.value=[];
      clear();
      picks.value=picks.value.filter(k=>byKey.value.has(k));
      for(const k of checksTaken.value.keys()) if(!picks.value.includes(k))checksTaken.value.delete(k);
    }
  } catch (e) {
    notice.value = "保存失败，原资料未更改。" + String(e);
  } finally {
    busy.value = false;
  }
}
function toggle(a: string[], k: string) {
  return a.includes(k) ? a.filter((v) => v !== k) : [...a, k];
}
async function load() {
  const f = input.value?.files?.[0];
  if (!f || busy.value || failed.value) return;
  input.value!.value = "";
  pending.value = undefined;
  notice.value = "";
  busy.value = true;
  try {
    if (f.size > 1048576) throw Error("单个资料包不得超过 1 MB");
    const p = parsePack(await f.text());
    install(shelf.value, p);
    pending.value = p;
  } catch (e) {
    notice.value = String(e);
  } finally {
    busy.value = false;
  }
}
function remove(p: Pack) {
  if (!confirm("移除「" + p.title + "」及其收藏？文档中已复制的内容会保留。"))
    return;
  const s = shelf.value;
  save(
    {
      packs: s.packs.filter((x) => x.id !== p.id),
      disabled: s.disabled.filter((x) => x !== p.id),
      stars: s.stars.filter((x) => !x.startsWith(p.id + "/")),
    },
    "已移除",
  );
}
async function download(p: Pack) {
  try {
    await output(p.id + ".resources", "json", JSON.stringify(p, null, 2));
  } catch (e) {
    notice.value = String(e);
  }
}
function take() {
  if (current.value) emit("use", template(current.value));
}
</script>
<template>
  <dialog ref="dialog" class="resources" aria-label="设计资源库"
    @cancel="busy ? $event.preventDefault() : emit('close')">
    <div class="top heading">
      <h2>设计资源库</h2>
      <div class="switcher">
        <button :aria-pressed="!manage" @click="switchView(false)">浏览资料</button>
        <button :aria-pressed="manage" @click="switchView(true)">管理资料包</button>
      </div>
      <button class="closeShelf" aria-label="关闭资料库" :disabled="busy" @click="emit('close')">×</button>
    </div>
    <p v-if="notice" role="status">{{ notice }}</p>
    <section v-if="manage" class="manage">
      <div class="top">
        <h3>本机资料包</h3>
        <input ref="input" hidden type="file" accept=".json" @change="load" />
        <button class="primary" :disabled="busy || failed" @click="input?.click()">导入资料包</button>
      </div>
      <p>离线导入 JSON。相同标识需要更高版本。停用或移除会隐藏相关资料，已创建的文档副本仍可编辑。</p>
      <div v-if="pending && changes" class="preview">
        <b>{{ pending.title }} · {{changes.previous?'v'+changes.previous+' → ':''}}v{{ pending.version }}</b>
        <small>{{ pending.id }} · {{ pending.entries.length }} 条{{shelf.disabled.includes(pending.id)?' · 更新后仍停用':''}}</small>
        <p v-for="{label,items} in impact" :key="label">
          {{ label }} {{ items.length }} 条 · {{ items.slice(0,4).join('、') }}{{ items.length>4?'等':'' }}
        </p>
        <p v-if="changes.favorites">将移除 {{changes.favorites}} 条已收藏的旧资料。</p>
        <div class="top">
          <button class="primary" :disabled="busy"
            @click="save(install(shelf, pending), '已安装 ' + pending.title)">
            {{ changes.previous ? "确认更新" : "确认安装" }}
          </button>
          <button :disabled="busy" @click="pending = undefined">取消导入</button>
        </div>
      </div>
      <div class="pack" v-for="p in [core, ...shelf.packs]" :key="p.id">
        <div>
          <b>{{ p.title }}</b>
          <small>{{ p.id }} · v{{ p.version }} · {{ p.entries.length }} 条{{shelf.disabled.includes(p.id)?' · 已停用':''}}</small>
        </div>
        <button @click="download(p)">导出资料包</button>
        <template v-if="p.id !== 'core'">
          <button :disabled="busy || failed || !!pending"
            @click="save({ ...shelf, disabled: toggle(shelf.disabled, p.id) })">
            {{ shelf.disabled.includes(p.id) ? "启用" : "停用" }}
          </button>
          <button class="danger" :disabled="busy || failed || !!pending" @click="remove(p)">移除资料包</button>
        </template>
      </div>
    </section>
    <div class="browser" v-else>
      <div class="filters">
        <input type="search" aria-label="搜索设计资料" placeholder="搜玩法、场景或问题，如 起手不足" v-model="q"/>
        <select aria-label="资料分类" v-model="kind">
          <option value="">全部分类</option>
          <option v-for="c in categories" :key="c">{{ c }}</option>
        </select>
        <select aria-label="资料来源" v-model="pack">
          <option value="">全部来源</option>
          <option v-for="p in [core, ...shelf.packs].filter(x => !shelf.disabled.includes(x.id))"
            :value="p.id" :key="p.id">{{ p.title }}</option>
        </select>
        <button :aria-pressed="favorite" @click="favorite = !favorite">只看收藏</button>
      </div>
      <div class="topics" aria-label="按任务浏览">
        <button :aria-pressed="!task && !q && !pack && !kind && !favorite" @click="clear">全部资料</button>
        <button v-for="(name,t) in tasks" :key="t" :aria-pressed="task===t" @click="topic(t)">{{name}}</button>
        <button @click="filterTag('纸样')" :aria-pressed="q==='纸样'">纸样</button>
        <button v-if="d" class="recommend" @click="follow(recommended.key)">本稿推荐 · {{recommended.title}}</button>
      </div>
      <details class="bundle" v-if="chosen.length">
        <summary>本次清单 · {{chosen.length}} 项 · 查看与导出</summary>
        <p>清单会随资料库关闭。请先保存为文档或导出。</p>
        <button v-for="e in chosen" :key="e.key" @click="pick(e.key)" :aria-label="'从清单移除'+e.name">{{e.name}} ×</button>
        <div class="topics">
          <button v-if="!pairing" class="primary" @click="emit('collect',listText)">{{d?'写入规则书':'新建检查文档'}}</button>
          <button @click="downloadList">导出清单 Markdown</button>
        </div>
      </details>
      <div class="split">
        <section ref="results" class="results" aria-label="资料结果">
          <small>找到 {{ hits.length }} 条</small>
          <button v-for="e in hits.slice(0, limit)" :key="e.key"
            :aria-pressed="current?.key === e.key" @click="select(e.key,true)">
            <span>{{ e.kind }}</span><b>{{ e.name }}</b>{{ picks.includes(e.key) ? " ✓" : "" }}{{ shelf.stars.includes(e.key) ? " ★" : "" }}
          </button>
          <button v-if="limit < hits.length" @click="limit += 60">显示更多</button>
        </section>
        <section ref="detail" v-if="current" class="detail" :key="current.key">
          <div class="top">
            <small>{{ current.source }} · {{ current.kind }}</small>
            <button class="back" v-if="trail.length" @click="back">← 返回上条</button>
          </div>
          <div class="top">
            <h2>{{ current.name }}</h2>
            <button :disabled="busy || failed" @click="save({ ...shelf, stars: toggle(shelf.stars, current.key) })">
              {{ shelf.stars.includes(current.key) ? "取消收藏" : "☆ 收藏" }}
            </button>
          </div>
          <p class="when" v-if="current.when || (d && current.key===recommended.key)">
            {{ d && current.key===recommended.key ? recommended.reason : current.when }}
          </p>
          <div class="tools">
            <button v-if="!pairing" class="primary" @click="seed">带入快速原型</button>
            <button :class="{primary:pairing}" @click="take">{{ pairing ? "与此资料组合" : "用作构思模板" }}</button>
            <button v-if="d && !pairing && target" @click="emit('go',target.id)">去{{target.title}} ↗</button>
          </div>
          <div v-if="test && current.check" class="experiment">
            <div class="top"><h4>{{checks[current.check]}}</h4><button @click="resetTest">重置试算</button></div>
            <small>{{test.source}} · 试算不修改作品</small>
            <div class="fields">
              <label v-for="f in test.fields" :key="f.label">{{f.label}}
                <input v-model.number="f.value" type="number" :step="f.step" :min="f.min" :max="f.max" />
              </label>
            </div>
            <strong role="status">{{result || '请检查数值范围和小数位。'}}</strong>
          </div>
          <div v-for="(p, i) in current.prompts" :key="i" class="step">
            <h4>{{ current.prompts.length===3
              ? (current.kind==="机制"?["基本玩法","可试变体","试玩观察"]:["准备","尝试","核对"])[i]
              : "步骤 "+(i+1) }}</h4>
            <p>{{ p }}</p>
          </div>
          <div class="tools checklist">
            <button @click="pick(current.key)">{{picks.includes(current.key)?"移出本次清单":"加入本次清单"}}</button>
            <small v-if="test">{{checksTaken.has(current.key)?'已记录加入时的试算，重新加入可刷新。':'可把当前试算结果一起带走。'}}</small>
          </div>
          <div v-if="related.length" class="related">
            <h4>相关资料</h4>
            <button v-for="{entry,reason} in related" :key="entry.key" @click="follow(entry.key)">
              <span>{{reason}}</span><b>{{entry.name}} →</b>
            </button>
          </div>
          <div class="topics tags">
            <button v-for="t in current.tags" :key="t" @click="filterTag(t)">#{{t}}</button>
          </div>
        </section>
        <section v-else class="detail">
          <p>没有匹配的资料。试试更短的词，或清除来源与任务限制。</p>
          <button @click="clear">清除筛选</button>
        </section>
      </div>
    </div>
  </dialog>
</template>
<style scoped>
#app .resources {
  width:min(944px,96vw); height:min(738px,92dvh); max-height:92dvh;
  padding:0; border:1px solid var(--line); border-radius:16px;
  color:var(--ink); overflow:hidden; font-size:14px; line-height:1.6; overflow-wrap:anywhere
}
#app .resources[open],.browser {display:flex;flex-direction:column}
.resources::backdrop {background:rgb(10 33 34 / 35%)}
#app .resources :is(input,select,button,summary) {min-height:38px;min-width:0;max-width:100%;font-size:14px}
#app .resources button {white-space:normal}
#app .resources :is(input,select) {margin:0;border:1px solid #bdceca;border-radius:8px;padding:8px;color:inherit;background:white}
#app .resources button[aria-pressed=true] {background:#deefe9;color:#104738;font-weight:650}
#app .resources button:focus-visible {outline:2px solid #96521a;outline-offset:-2px}
.top,.topics,.tools,.pack,.switcher,.fields {display:flex;align-items:center;flex-wrap:wrap;gap:8px}
.top {justify-content:space-between}
.heading {padding:12px 18px 10px;border-bottom:1px solid var(--line);flex:none}
#app .resources h2 {font-size:20px;margin:0;line-height:1.35}
h3,h4,p {margin:0}
h3 {font-size:17px}
h4 {color:var(--green);font-size:14px}
small {color:var(--muted);font-size:13px;display:block}
#app .resources .closeShelf {font-size:21px;border:none;min-width:44px;margin-left:auto}
.switcher {gap:3px;background:#edf2f0;border-radius:10px;padding:3px;margin-left:14px}
.switcher button {background:transparent;border:0}
#app .resources .switcher [aria-pressed=true] {background:white;box-shadow:0 1px 3px #14282322}
.resources>p[role=status] {padding:8px 18px;background:#fff6e4;color:#734415;max-height:20dvh;overflow:auto}
.browser,.manage {flex:1;min-height:0;overflow:auto;overscroll-behavior:contain}
.filters {display:grid;grid-template-columns:minmax(180px,1fr) 136px 164px auto;gap:8px;padding:15px 18px 8px}
#app .resources .filters input {font-size:15px}
.topics {gap:4px;padding:0 18px 10px}
#app .resources .topics button {border:0;padding:4px 10px;color:var(--muted);font-size:13px}
#app .resources .topics .recommend {color:var(--green);margin-left:auto}
.bundle {flex:none;max-height:28dvh;overflow:auto;padding:2px 18px;background:#edf6f2}
.bundle summary {cursor:pointer;font-weight:600;color:var(--green);align-content:center}
.bundle p {margin:0 0 6px}
.bundle button {margin:0 5px 6px 0}
.bundle .topics {padding:0}
#app .bundle .topics button.primary {color:white}
.split {display:grid;grid-template-columns:minmax(190px,30%) minmax(0,1fr);border-top:1px solid var(--line);flex:1;min-height:245px}
.split>section {overflow:auto;overscroll-behavior:contain;min-width:0;scrollbar-width:thin}
.results {background:#f6f8f7;border-right:1px solid var(--line);padding:10px 12px}
.results small {padding:0 8px;margin-bottom:6px}
#app .resources .results button {
  width:100%;font-size:14px;text-align:left;border:none;padding:9px 10px;margin-bottom:2px;background:transparent
}
#app .resources .results button[aria-pressed=true] {box-shadow:inset 3px 0 var(--green);background:#dcefe7}
#app .resources .results button:hover {background:#e5eeea}
.results b {font-weight:500}
.results button[aria-pressed=true] b {font-weight:670}
.results span {font-size:12px;color:var(--muted);margin-right:10px;font-weight:400}
.detail {padding:16px 24px 20px}
.detail .top + .top {margin:4px 0 6px}
.detail .top h2 {flex:1;min-width:96px}
#app .detail .back {border:0;color:var(--green)}
.when {line-height:1.6;font-size:15px;margin:0 0 10px}
.tools {margin:12px 0 17px}
.step {display:grid;grid-template-columns:72px minmax(0,1fr);gap:10px;margin:12px 0}
.step p {white-space:pre-wrap}
.checklist {margin-bottom:12px}
.related {border-top:1px solid var(--line);padding-top:12px}
#app .resources .related button {
  width:100%;display:flex;gap:6px 12px;justify-content:space-between;align-items:center;
  flex-wrap:wrap;text-align:left;border:none;padding:5px 0
}
.related span {color:var(--muted);font-size:13px}
.related b {font-weight:600;color:var(--green)}
.tags {padding:8px 0 0}
#app .resources .tags button {background:#f0f5f2;padding-inline:8px}
.experiment,.preview {background:#eef5f2;border-radius:10px;padding:12px 16px;margin:12px 0}
#app .experiment button {border:0;color:var(--green);background:transparent;font-size:13px}
.experiment strong {display:block;margin-top:10px;color:var(--green);font-weight:650}
.fields {align-items:start;margin-top:8px}
#app .experiment label {flex:1;min-width:58px;display:grid;gap:4px;color:var(--muted);font-size:13px;margin:0}
.manage {padding:18px 20px}
.manage p {margin:8px 0}
.pack {padding:14px 0;border-top:1px solid var(--line)}
.pack>div {min-width:130px;flex:1}
.pack small {margin-top:4px}
@media (any-pointer:coarse),(max-width:900px) {
  #app .resources :is(button,input,select,summary) {min-height:44px}
  #app .resources button {min-width:44px}
}
@media(max-width:680px) {
  #app .resources {width:100vw;max-width:100vw;height:100dvh;max-height:100dvh;border:0;border-radius:0}
  #app .resources h2 {font-size:18px}
  #app .resources button {font-size:13px;padding-inline:8px}
  .heading {padding:6px 10px;gap:3px}
  #app .resources .heading h2 {font-size:16px}
  .switcher {margin-left:auto;padding:2px;gap:0}
  #app .resources .switcher button {padding-inline:6px}
  #app .resources .closeShelf {margin-left:0}
  .filters {grid-template-columns:1fr 1fr auto;padding:10px 12px 4px;gap:6px}
  .filters input {grid-column:1/-1}
  #app .resources .filters select {width:100%;padding-inline:4px}
  .topics {padding:0 10px 6px}
  #app .resources .topics button {padding-inline:7px}
  .bundle {padding-inline:12px;max-height:none}
  .split {display:block;min-height:0;flex:none}
  .results {max-height:23dvh;padding:6px 10px;border:0;border-bottom:1px solid var(--line)}
  .split .detail {overflow:visible;padding:14px}
  .step {display:block}
  .experiment {padding:10px}
  .tags {padding-left:0}
  .pack>div {flex-basis:100%}
  .manage {padding:12px}
}
</style>
