<script setup lang="ts">
import { computed, ref, watch, nextTick, onMounted, onBeforeUnmount } from "vue";
import {
  names,
  kind,
  createTarget,
  targets,
  csv,
  preview,
  commit,
  bind,
  overridden,
  followers,
  publish,
  type Kind,
} from "./batch";
import type { Target } from "./layout";
import { runCount } from "./setup";
import { countResult } from "./variables";
import type { Draft, Piece } from "./model";
import { output } from "./io";
import Library from "./Library.vue";
import {editorContext} from "./editorContext";
import {planCounts,reviewCounts,type QuantityPlan} from "./quantityPlan";
const props = defineProps<{ d: Draft; libraryRevision?:number; activeId?:string; plan?:QuantityPlan }>();
const emit=defineEmits<{ sets:[ids:string[]]; assets:[p?:Piece]; inspect:[id:string]; edit: [t: Target]; kit: []; card:[p:Piece]; stage:[plan?:QuantityPlan]; confirm:[plan:QuantityPlan] }>();
const all = computed(() => targets(props.d));
const groupName = ref("");
function assignGroup() {
  const name = groupName.value.trim();
  if (!name || name.includes("]")) {
    notice.value = "请输入不含右方括号的牌堆名称";
    return;
  }
  const cards = selection.value.filter((t) => !("shape" in t));
  for (const t of cards) if (!("shape" in t)) t.pile = name;
  notice.value = "已将 " + cards.length + " 种卡牌归入 " + name;
}
const saved=editorContext(props.d).batch;
const filter = ref(saved?.filter ?? ""),
  page = ref(saved?.page ?? 0),
  size = 20;
const editingId = ref("");
function inspectRow(t:Target) {
  if (!("shape" in t) && props.activeId !== undefined) emit("inspect",t.id);
}
// Reuse the existing list for an unfiltered library. Editing a title must
// not subscribe the list to every card's text or rebuild all search strings.
const rows = computed(() => {
  const query = filter.value.trim().toLowerCase();
  if (!query) return all.value;
  const editing = editingId.value;
  return all.value.filter(t => t.id === editing ||
    t.title.toLowerCase().includes(query) || t.text.toLowerCase().includes(query) ||
    names[kind(t)].includes(query) || (!("shape" in t) &&
      (t.pile || "主牌堆").toLowerCase().includes(query)));
});
const grid = ref<HTMLElement>();
const origin = ref(saved?.origin);
const pages = computed(() => Math.max(1, Math.ceil(rows.value.length / size)));
const shown = computed(() =>
  rows.value.slice(page.value * size, (page.value + 1) * size),
);
function setPage(n:number) {
  page.value = Math.max(0, Math.min(pages.value - 1, Math.trunc(n) || 0));
  if (grid.value) grid.value.scrollTop = 0;
}
function jump(input:HTMLInputElement) {
  setPage(input.valueAsNumber-1);
  input.value=String(page.value+1);
}
async function locate(id:string, focus = true) {
  let i = rows.value.findIndex(t => t.id === id);
  if (i < 0 && !focus) return;
  if (i < 0) {
    i = all.value.findIndex(t => t.id === id);
    if (i < 0) return;
    const previous = { filter:filter.value, page:page.value, top:grid.value?.scrollTop ?? 0 };
    filter.value = "";
    origin.value = previous;
  }
  if (page.value !== Math.floor(i / size)) setPage(Math.floor(i / size));
  await nextTick();
  if (shown.value[i % size]?.id !== id) return;
  const el = grid.value?.querySelectorAll<HTMLInputElement>('input[aria-label="配件名称"]')[i % size];
  if (!el || !el.getClientRects().length) return;
  if (focus) el.focus({preventScroll:true});
  el.scrollIntoView({block:"center",inline:"nearest"});
}
function returnToFilter() {
  const previous = origin.value;
  if (!previous) return;
  filter.value = previous.filter;
  setPage(previous.page);
  origin.value = undefined;
  nextTick(() => {if(grid.value) grid.value.scrollTop=previous.top});
}
defineExpose({locate});
const chosen = ref(new Set<string>(saved?.ids)),
  selection = computed(() => all.value.filter((t) => chosen.value.has(t.id)));
page.value=Math.min(page.value,pages.value-1);
onMounted(()=>{ if(grid.value && saved?.top) grid.value.scrollTop=saved.top });
onBeforeUnmount(()=>{
  editorContext(props.d).batch={filter:filter.value,page:page.value,ids:[...chosen.value],
    top:grid.value?.scrollTop ?? 0,origin:origin.value};
});
const selectedCards=computed(()=>selection.value.filter((p):p is Piece=>!("shape" in p)));
const review=computed(()=>props.plan && reviewCounts(props.d.items,props.plan));
function stage(delta:number, cards=selectedCards.value){
  const plan=planCounts(cards,delta);
  notice.value=plan.rows.length?"":"没有可调整的卡牌。已绑定公式或超过 1 至 99 张的卡牌会跳过。";
  emit("stage",plan.rows.length?plan:undefined);
}
function rebase(){
  if(props.plan && review.value)stage(props.plan.delta,review.value.rows.flatMap(r=>r.p?[r.p]:[]));
}
const formula=ref("");
const replaceLinks=ref(false);
const countPlan=computed(()=>{
  const n=countResult(props.d,formula.value.trim());
  const cards=selection.value.filter((t):t is Piece=>!("shape" in t));
  const rows=cards.filter(p=>replaceLinks.value || !p.countLink);
  return {n,rows,skipped:cards.length-rows.length,
    old:rows.reduce((sum,p)=>sum+runCount(props.d,p),0),
    next:n===undefined?0:rows.reduce((sum,p)=>sum+runCount(props.d,{...p,n}),0)};
});
function bindSelected(){
  const {n,rows}=countPlan.value;
  if(n===undefined||!rows.length)return;
  for(const p of rows){
    p.countLink={formula:formula.value.trim()};
    p.n=n;
  }
  notice.value="已绑定 "+rows.length+" 种卡牌，原排版不变";
  replaceLinks.value=false;
  formula.value="";
}
const tplIdx = ref(0),
  tpl = computed(() => props.d.templates?.[tplIdx.value]);
const notice = ref(""),
  file = ref<HTMLInputElement>(),
  pending = ref<ReturnType<typeof preview>>();
const same = computed(
  () => pending.value?.filter((r) => !r.changed).length ?? 0,
);
const edits = computed(() => pending.value?.filter((r) => r.old).length ?? 0);
const dialog = ref<HTMLDialogElement>(),
  type = ref<Kind>("card");
watch(filter, () => {setPage(0); origin.value=undefined}, {flush:"sync"});
watch(pages, (n) => (page.value = Math.min(page.value, n - 1)));
function add() {
  const p = createTarget(
    props.d,
    type.value,
    4 *
      Math.ceil(
        props.d.items.reduce((m, p) => Math.max(m, p.y + 180), 0) / 180,
      ),
  );
  filter.value = "";
  page.value = pages.value - 1;
  chosen.value = new Set([p.id]);
}
function numeric(e: Event, t: Target, price = false) {
  const el = e.target as HTMLInputElement;
  if (price && !el.value) t.price = null;
  else {
    const n = Math.round(+el.value);
    if (price) t.price = Math.max(1, Math.min(9999, n));
    else if ("countLink" in t && t.countLink) { t.countLink.override = true; t.n = Math.max(1, Math.min(99,n)); }
    else t.n = Math.max(kind(t) === "card" ? 1 : 0, Math.min(99, n));
  }
  el.value = String(price ? (t.price ?? "") : t.n);
}
const importPage=ref(0), accepted=ref(new Set<number>());
const changes=computed(()=>(pending.value??[]).flatMap((r,i)=>r.changed?[i]:[]));
const showing=computed(()=>changes.value.slice(importPage.value*20,(importPage.value+1)*20));
function fields(i:number){
 const r=pending.value![i],old=r.old;
 if(!old)return ["内容 · "+(r.values.text||"空白"),"单价 · "+(r.values.price??"共享价格"),...(r.k==="card"?["牌堆 · "+(r.values.pile||"主牌堆")]:[])];
 const diff:string[]=[];
 function add(name:string,from:string|number,to:string|number){
  if(from!==to)diff.push(name+" · "+(from||"空白")+" → "+(to||"空白"));
 }
 add("名称",old.title,r.values.title);
 add("内容",old.text,r.values.text);
 add("数量",String(old.n),String(r.values.n));
 if("countLink" in old && old.countLink && old.n!==r.values.n)diff.push("保留公式 "+old.countLink.formula+"，改为局部覆盖");
 add("价格",old.price??"共享价格",r.values.price??"共享价格");
 if(!("shape" in old))add("牌堆",old.pile||"主牌堆",r.values.pile||"主牌堆");
 return diff;
}
async function read() {
  const f = file.value?.files?.[0];
  if (!f) return;
  file.value!.value = "";
  try {
    if (f.size > 5000000) throw Error("请分批导入小于 5 MB 的 CSV");
    pending.value = preview(
      props.d,
      new TextDecoder("utf-8", { fatal: true }).decode(await f.arrayBuffer()),
    );
    importPage.value=0;
    accepted.value=new Set(changes.value);
    dialog.value!.showModal();
  } catch (e) {
    notice.value = String(e);
  }
}
function apply() {
  if (!pending.value) return;
  const selected=pending.value.filter((r,i)=>r.changed&&accepted.value.has(i));
  if(!selected.length)return;
  const rows = commit(props.d, selected);
  chosen.value = new Set(rows.map((t) => t.id));
  filter.value = "";
  page.value = Math.floor(
    all.value.indexOf(all.value.find((t) => t.id === rows[0].id)!) / size,
  );
  notice.value = "已写入并选中 " + rows.length + " 项";
  dialog.value!.close();
}
async function download() {
  try {
    const list = selection.value.length ? selection.value : rows.value;
    if (await output(props.d.title + "-配件", "csv", csv(list)))
      notice.value = list.length
        ? "已导出 " + list.length + " 项"
        : "已导出 CSV 表头";
  } catch (e) {
    notice.value = String(e);
  }
}
function link() {
  if (!tpl.value) return;
  if (
    !confirm(
      "为选中的 " +
        selection.value.length +
        " 项套用并关联模板？已有排版将被替换，尺寸和数据保留。",
    )
  )
    return;
  for (const t of selection.value) bind(t, tpl.value);
  notice.value = "已关联 " + selection.value.length + " 项";
}
function update() {
  const source = selection.value[0],
    model = tpl.value;
  if (!source?.layout || !model) return;
  const { auto, custom } = followers(props.d, model);
  if (
    !confirm(
      "用「" +
        source.title +
        "」更新模板「" +
        model.name +
        "」并关联来源？同步其他 " +
        auto.filter((t) => t !== source).length +
        " 项，保留 " +
        custom.filter((t) => t !== source).length +
        " 项局部修改。",
    )
  )
    return;
  publish(props.d, model, source);
  notice.value = "已更新模板，保留其他单件修改";
}
function linked(t: Target) {
  return props.d.templates?.find((v) => v.id && v.id === t.templateId);
}
function restore(t: Target) {
  const v = linked(t);
  if (v && confirm("放弃这件配件的排版修改，恢复跟随模板？")) bind(t, v);
}
</script>
<template>
  <div class="actions batchTools">
    <select aria-label="新增配件类型" v-model="type">
      <option v-for="(n, k) in names" :key="k" :value="k">{{ n }}</option>
    </select>
    <button data-studio="新增行" class="primary" @click="add">＋ 新增行</button>
    <button data-studio="导入 CSV" @click="file?.click()">导入 CSV</button
    ><input
      ref="file"
      hidden
      type="file"
      accept=".csv,text/csv"
      @change="read"
    />
    <button :data-studio="selection.length ? '导出选中 CSV' : '导出 CSV'" @click="download">
      {{ selection.length ? "导出选中 CSV" : "导出 CSV" }}
    </button>
    <button @click="$emit('kit')">制作清单 ↗</button>
  </div>
  <details>
    <summary>CSV 格式与更新规则</summary>
    <p>
      UTF-8
      表头可用「类型,名称,内容,数量,价格,ID,牌堆」，仅名称必填。类型可填卡牌、方形板块或六角板块。ID
      匹配时仅更新文件提供的列，其他行新增。卡牌可选填牌堆，省略整列保留原归属。价格留空跟随共享值。数量为每套基础数量，开局方案可另行指定用牌数。改动已绑定的数量会成为局部例外，公式保留在 JSON 中。
    </p>
  </details>
  <div class="actions batchFilters">
    <input
      class="search"
      type="search"
      v-model="filter"
      aria-label="搜索批量配件" placeholder="搜名称、牌堆、内容或类型"
    />
    <button @click="chosen = new Set(rows.map((t) => t.id))">全选结果</button
    ><button @click="chosen.clear()">清空选择</button>
    <small>{{selection.length ? '已选 '+selection.length+' / '+all.length : filter ? '匹配 '+rows.length+' / '+all.length : '勾选后可批量调整'}}</small>
    <template v-if="selection.some((t) => !('shape' in t))"
      ><input
        aria-label="批量牌堆名"
        placeholder="输入牌堆名"
        v-model="groupName"
      /><button @click="assignGroup">选中卡牌归堆</button></template
    >
  </div>
  <section v-if="plan || selectedCards.length" class="workStrip" aria-label="批量张数">
    <template v-if="plan && review">
      <b>基础张数预览 · {{review.rows.length}} 款 · {{review.from}} → {{review.to}} 张</b>
      <small>仅本次打开期间暂存，开局和制作仍用已确认值。{{plan.skipped ? '跳过绑定或到达上限、下限的 '+plan.skipped+' 款。' : ''}}</small>
      <div class="countDiff">
        <div v-for="r in review.rows" :key="r.id" :class="{warn:r.conflict}">
          <span>{{r.p?.title || '未命名'}}{{r.conflict ? (!r.p?' · 已移除':r.p.countLink?' · 已绑定':' · 现为 '+r.p.n+' 张') : ''}}</span>
          <b>{{r.from}} → {{r.to}}</b>
        </div>
      </div>
      <div class="actions">
        <template v-if="review.conflicts">
          <strong role="alert">{{review.conflicts}} 款已变化，请重新计算</strong>
          <button @click="rebase">重新计算</button>
        </template>
        <button v-else class="primary" @click="emit('confirm',plan); notice='已应用整批调整，可撤销'">确认调整</button>
        <button @click="emit('stage')">放弃调整</button>
      </div>
    </template>
    <div v-else class="actions">
      <small>选中 {{selectedCards.length}} 款卡牌 · 先预览，跳过公式绑定</small>
      <button @click="stage(-1)">各减 1 张</button>
      <button @click="stage(1)">各加 1 张</button>
      <button v-if="selectedCards.length===1" @click="emit('card',selectedCards[0])">编辑单卡</button>
      <button v-if="selectedCards.length===1" @click="emit('assets',selectedCards[0])">存入或更新资产</button>
      <button v-if="selectedCards.length" @click="emit('sets',selectedCards.map(p=>p.id))">整组复用</button>
    </div>
  </section>
  <details v-if="selection.some(t=>!('shape' in t))">
    <summary>批量绑定制作张数</summary>
    <div class="actions">
      <label>批量张数公式<input maxlength="64" v-model="formula" placeholder="如 人数*2+1" /></label>
      <label><input type="checkbox" v-model="replaceLinks" />替换已有公式和局部例外</label>
    </div>
    <p>选择中可更新 {{countPlan.rows.length}} 种卡牌，保护 {{countPlan.skipped}} 种已绑定卡牌。跳过板块，不改排版。</p>
    <p v-if="countPlan.n!==undefined">每种 {{countPlan.n}} 张 · 这些卡牌的制作总量 {{countPlan.old}} → {{countPlan.next}} 张</p>
    <p v-else>使用已有变量或人数，结果为 1 至 99。开局单独设置优先。</p>
    <button class="primary" :disabled="countPlan.n===undefined || !countPlan.rows.length" @click="bindSelected">确认批量绑定</button>
  </details>
  <details><summary>排版模板与关联</summary><section class="actions group">
    <select
      v-model="tplIdx"
      aria-label="批量模板"
      :disabled="!d.templates?.length"
    >
      <option v-if="!d.templates?.length" :value="0">暂无模板</option>
      <option v-for="(t, i) in d.templates" :key="i" :value="i">
        {{ t.name }}
      </option>
    </select>
    <button :disabled="!tpl || !selection.length" @click="link">
      关联模板
    </button>
    <button
      :disabled="!tpl || selection.length !== 1 || !selection[0]?.layout"
      @click="update"
    >
      用选中排版更新模板
    </button>
    <button
      :disabled="!selection.some((t) => t.templateId)"
      @click="selection.forEach((t) => delete t.templateId)"
    >
      解除关联
    </button>
  </section></details>
  <p role="status" v-if="notice">{{ notice }}</p>
  <div class="batchNav" v-if="pages>1 || origin">
    <button v-if="origin" class="returnFilter" :title="origin.filter" @click="returnToFilter">← 返回原筛选</button>
    <template v-if="pages>1">
      <small>{{page*size+1}}–{{page*size+shown.length}} / {{rows.length}} 项</small>
      <div class="pageStepper">
        <button aria-label="上一页" :disabled="!page" @click="setPage(page-1)">‹</button>
        <input aria-label="批量表页码" title="输入页码，按回车跳转" type="number" min="1" :max="pages" :value="page+1"
          @change="jump($event.target as HTMLInputElement)" @keydown.enter="($event.target as HTMLInputElement).blur()"/>
        <span>/ {{pages}} 页</span>
        <button aria-label="下一页" :disabled="page+1>=pages" @click="setPage(page+1)">›</button>
      </div>
    </template>
  </div>
  <div class="scroll batchGrid" ref="grid" v-if="shown.length">
    <table>
      <thead>
        <tr>
          <th>选择</th>
          <th>名称</th>
          <th>内容</th>
          <th>数量</th>
          <th>价格</th>
          <th>排版</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="(t, i) in shown" :key="t.id" :class="{ previewRow:activeId===t.id }"
          @click="inspectRow(t)" @focusin="editingId=t.id; inspectRow(t)"
          @focusout="!($event.currentTarget as HTMLElement).contains($event.relatedTarget as Node|null) && (editingId='')">
          <td>
            <label class="pickRow"><input
              type="checkbox"
              v-model="chosen"
              :value="t.id"
              :aria-label="'选择第 ' + (i + 1) + ' 行'"
            /></label>
          </td>
          <td>
            <small v-if="!('shape' in t) && t.pile">{{ t.pile }}</small
            ><input v-model="t.title" aria-label="配件名称" /><small>{{
              names[kind(t)]
            }}</small>
          </td>
          <td>
            <textarea v-model="t.text" placeholder="输入效果或说明" aria-label="配件内容"></textarea>
          </td>
          <td>
            <input
              type="number"
              aria-label="基础数量"
              :title="'countLink' in t && t.countLink ? '改数值将局部覆盖 ' + t.countLink.formula : undefined"
              :value="t.n"
              @change="numeric($event, t)"
            />
            <small v-if="'countLink' in t && t.countLink">{{ t.countLink.formula }} · {{ t.countLink.override ? '单独设置' : countResult(d,t.countLink.formula)===undefined ? '超界，保留旧值' : '跟随' }}</small>
          </td>
          <td>
            <input
              type="number"
              aria-label="局部价格"
              :value="t.price ?? ''"
              placeholder="共享"
              @change="numeric($event, t, true)"
            />
          </td>
          <td>
            <button @click="$emit('edit', t)">排版</button>
            <template v-if="linked(t)"
              ><small>{{ linked(t)!.name }}</small
              ><button
                v-if="overridden(t, linked(t)!)"
                class="warn"
                @click="restore(t)"
              >
                局部 · 恢复
              </button></template
            >
          </td>
        </tr>
      </tbody>
    </table>
  </div>
  <p v-else-if="filter">未找到匹配的配件。<button @click="filter=''">清除筛选</button></p>
  <p v-else>新增一行，或导入 CSV 开始制作。已有卡牌和板块会自动出现在这里。</p>
  <dialog ref="dialog" @close="pending = undefined">
    <template v-if="pending"
      ><h3>导入预览</h3>
      <p>
        新增 {{ pending.length - edits }} 项 · 更新 {{ edits - same }} 项 · 跳过
        {{ same }} 项 · 未列出的配件不变
      </p>
      <div class="actions">
        <button @click="accepted=new Set(changes)">全选变更</button>
        <button @click="accepted.clear()">取消全选</button>
        <b>将写入 {{accepted.size}} / {{changes.length}} 项</b>
      </div>
      <div class="preview" :key="importPage">
        <label v-for="i in showing" :key="i" class="diffRow">
          <input type="checkbox" v-model="accepted" :value="i" :aria-label="'导入第 '+(i+2)+' 行'"/>
          <span><b>第 {{i+2}} 行 · {{ pending[i].old ? "更新" : "新增" }} ·
          {{ names[pending[i].k] }} · {{ pending[i].values.title }} × {{ pending[i].values.n }}</b>
          <small v-for="line in fields(i)" :key="line">{{line}}</small>
          <small v-if="pending[i].old?.layout">保留已有排版，导入后请检查文字溢出。</small></span>
        </label>
        <p v-if="!changes.length">所有内容与当前设计一致，无需写入。</p>
      </div>
      <div class="actions" v-if="changes.length>20">
       <button :disabled="!importPage" @click="importPage--">上一组</button>
       {{importPage+1}} / {{Math.ceil(changes.length/20)}}
       <button :disabled="(importPage+1)*20>=changes.length" @click="importPage++">下一组</button>
      </div>
      <div class="actions">
        <button @click="dialog?.close()">取消</button
        ><button class="primary" :disabled="!accepted.size" @click="apply">确认导入</button>
      </div></template
    >
  </dialog>
  <Teleport to="#batchLibrary" defer><Library :key="libraryRevision" :d="d"><button @click="emit('assets')">打开卡牌资产库</button></Library></Teleport>
</template>
<style scoped>
select,
.search {
  border: 1px solid #d6dfd8;
  border-radius: 8px;
  padding: 8px;
  color: inherit;
  background: white;
  font: inherit;
  max-width: 180px;
}
summary {
  cursor: pointer;
}
.actions {
  margin: 10px 0;
  gap: 7px;
}
.actions button {
  padding: 7px 10px;
  font-size: 13px;
}
.group {
  background: #e5eee6;
  border-radius: 10px;
  padding: 9px;
}
.scroll,
.preview {
  overflow: auto;
  max-height: 52vh;
  border-radius: 10px;
}
table {
  table-layout: fixed;
  background: white;
  width: 100%;
  border-collapse: collapse;
  min-width: 580px;
}
td,
th {
  padding: 6px;
  border-bottom: 1px solid #e4e9e5;
}
th {
  text-align: left;
  font-size: 12px;
  background: #edf3ef;
  position: sticky;
  top: 0;
}
th:first-child {
  width: 44px;
  text-align: center;
}
th:nth-child(2) {
  width: 23%;
}
th:nth-child(4) {
  width: 66px;
}
th:nth-child(5) {
  width: 80px;
}
th:last-child {
  width: 96px;
}
td input,
td textarea {
  width: 100%;
  min-width: 0;
  margin: 0;
  padding: 5px;
}
td input[type="checkbox"] {
  width: 16px;
  accent-color: #236551;
}
td textarea {
  min-height: 48px;
  height: 60px;
}
td small {
  display: block;
  overflow-wrap: anywhere;
}
td button {
  padding: 4px 6px;
  font-size: 12px;
}
tr:has(:checked) {
  background: #eff7ee;
}
dialog {
  border: none;
  border-radius: 14px;
  padding: 24px;
  color: inherit;
  max-width: min(560px, 90vw);
  overflow-wrap: anywhere;
}
dialog::backdrop {
  background: #172c2866;
}
td .pickRow{display:grid;place-items:center;min-height:44px;margin:0;cursor:pointer}
.batchNav,.pageStepper {display:flex; align-items:center; gap:7px; flex-wrap:wrap}
.batchNav {margin:8px 0; font-size:13px; color:var(--muted)}
.pageStepper {margin-left:auto;white-space:nowrap}
.pageStepper input {margin:0; width:56px; padding:4px; text-align:center; font-variant-numeric:tabular-nums}
.pageStepper button {font-size:18px;min-width:32px;padding:2px 6px}
.pageStepper input::-webkit-inner-spin-button {appearance:none}
.returnFilter {font-weight:600;color:var(--green)}
.batchNav small {font-variant-numeric:tabular-nums}
@media(max-width:900px),(pointer:coarse) {
  .batchNav button,.pageStepper input {min-width:44px;min-height:44px}
  .pageStepper input {font-size:16px}
}
@media(max-width:420px) {
  .batchNav,.pageStepper {gap:4px}
  .batchNav small {font-size:12px}
  .pageStepper input {width:47px}
}
.batchGrid{container-type:inline-size}
@container (max-width:579px){
 .batchGrid table,.batchGrid tbody{display:block;min-width:0;background:transparent}
 .batchGrid thead{position:absolute;clip-path:inset(100%);width:1px;height:1px;overflow:hidden}
 .batchGrid tr{display:grid;grid-template-columns:44px minmax(0,1fr) minmax(0,1fr) auto;gap:7px;padding:10px;margin-bottom:8px;border:1px solid var(--line);border-radius:12px;background:white}
 .batchGrid tr:has(:checked){background:#f0faf5;border-color:#79b29f}
 .batchGrid td{min-width:0;padding:0;border:0}
 .batchGrid td:nth-child(2){grid-column:2/-1}
 .batchGrid td:nth-child(3){grid-column:1/-1}
 .batchGrid td:nth-child(4){grid-column:1/3}
 .batchGrid td:nth-child(4)::before,.batchGrid td:nth-child(5)::before{display:block;font-size:12px;margin-bottom:4px}
 .batchGrid td:nth-child(4)::before{content:"基础数量"}
 .batchGrid td:nth-child(5)::before{content:"局部价格"}
 .batchGrid td:last-child{align-self:end;max-width:80px}
 .batchGrid td :is(button,input:not([type=checkbox])){min-height:44px}
 .batchGrid td :is(input,textarea){font-size:16px}
}
.diffRow{display:flex;align-items:flex-start;gap:10px;padding:12px 6px;border-top:1px solid var(--line);cursor:pointer;overflow-wrap:anywhere;font-size:14px}
.diffRow input{width:18px;height:18px;flex:none}
.diffRow small{display:block;white-space:pre-wrap;margin-top:5px}
dialog{max-height:92dvh;overflow:auto;width:min(680px,95vw)}
</style>
