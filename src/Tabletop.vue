<script setup lang="ts">
import {activeRound,observationTags,saveTableMemo} from "./trialLog";
import { tableSnapshot } from "./handoff";
import { trackPointer } from "./gesture";
import { watch, ref, computed, nextTick, onBeforeUnmount } from "vue";
import { editorContext } from "./editorContext";
import type { Draft } from "./model";
import { artwork } from "./diagram";
import { plan, sizeOf } from "./atlas";
import { tableWarnings, type Zone } from "./design";
import { currentSetup } from "./setup";
import Qty from "./Qty.vue";
import { output } from "./io";
const props = defineProps<{ d: Draft }>();
const emit = defineEmits<{ rules: []; checkpoint: []; go: [number] }>();
props.d.table ??= { w: 1200, h: 800, objects: [] };
const previous = editorContext(props.d).table;
const t = computed(() => (props.d.table ??= { w: 1200, h: 800, objects: [] })),
  active = ref(Math.max(0, t.value.objects.findIndex(item => item.id === previous?.selected))),
  zoom = ref(previous?.zoom ?? 100),
  choice = ref(0);
const items = computed(() => t.value.objects),
  sel = computed(() => items.value[active.value]);
const warnings = computed(() => tableWarnings(t.value));
const options = computed(() => [
  { name: "圆形标记", w: 18, h: 18, round: true },
  { name: "槽位", w: 20, h: 20, role: "slot" as const },
  { name: "计分区", w: 200, h: 80, role: "keep" as const },
  ...plan(props.d).boards.map((v) => ({
    name: { square: "方形", hex: "六角", free: "自由" }[v.shape] + "版图",
    w: v.width,
    h: v.height,
    source: v.id,
  })),
  ...props.d.items
    .filter((p) => p.kind === "card")
    .map((p) => ({
      name: p.title,
      w: p.layout?.width ?? 63,
      h: p.layout?.height ?? 88,
      source: p.id,
    })),
  ...(props.d.atlas?.tiles ?? []).map((v) => ({
    name: v.title,
    ...sizeOf(props.d.atlas, v),
    source: v.id,
  })),
  ...(props.d.setup?.supplies ?? []).map((s) => ({
    name: s.name,
    w: 18,
    h: 18,
    round: true,
    source: s.id,
  })),
]);
const fitted = ref(previous?.fitted ?? true),
  pictures = ref(new Map<string, string>()),
  status = ref("");
const sources = computed(
  () =>
    new Map(
      options.value
        .filter((v) => "source" in v)
        .map((v) => ["source" in v ? v.source : "", v]),
    ),
);
const stale = computed(() =>
  items.value.filter((p) => {
    const v = p.source && sources.value.get(p.source);
    return p.source && (!v || v.w !== p.w || v.h !== p.h);
  }),
);
function refresh() {
  for (const p of stale.value) {
    const v = sources.value.get(p.source!);
    if (v) {
      p.w = v.w;
      p.h = v.h;
    }
  }
}
let turn = 0;
watch(
  () => [items.value.map((v) => v.source).join("|"), options.value],
  async () => {
    const id = ++turn;
    try {
      const art = await artwork(t.value, props.d);
      if (turn === id) {
        pictures.value = new Map([...art].map(([k, c]) => [k, c.toDataURL()]));
        status.value = "";
      }
    } catch {
      status.value = "预览图片读取失败，请检查本地素材";
    }
  },
  { immediate: true },
);
function add(v: Partial<Zone>) {
  if (items.value.length >= 500) return;
  active.value =
    items.value.push({
      name: "配件",
      w: 63,
      h: 88,
      role: "piece",
      round: false,
      x: 50,
      y: 50,
      ...v,
      id: crypto.randomUUID(),
    }) - 1;
}
function deal() {
  if (items.value.length && !confirm("按当前人数重排桌面？可撤销。")) return;
  t.value.objects = [];
  const { w, h } = t.value,
    n = currentSetup(props.d)?.players ?? 4;
  t.value.players = n;
  for (let i = 0; i < n; i++)
    add({
      name: "玩家 " + (i + 1),
      w: 150,
      h: 95,
      x: Math.max(
        0,
        Math.round(
          (((i % Math.ceil(n / 2)) + 0.5) * w) / Math.ceil(n / 2) - 75,
        ),
      ),
      y: i < Math.ceil(n / 2) ? 20 : Math.max(0, h - 115),
    });
  add({
    name: "公共市场",
    x: Math.max(0, w / 2 - 100),
    y: Math.max(0, h / 2 - 55),
    w: 200,
    h: 110,
    role: "slot",
  });
  add({ name: "起始牌堆", x: w / 2 + 120, y: Math.max(0, h / 2 - 44) });
}
function center(q: Zone) {
  const p = sel.value;
  p.x = Math.max(0, q.x + (q.w - p.w) / 2);
  p.y = Math.max(0, q.y + (q.h - p.h) / 2);
}
function drag(e: PointerEvent, i: number) {
  if (e.button !== 0 || !e.isPrimary) return;
  active.value = i;
  const p = sel.value,
    { x, y } = p,
    el = e.currentTarget as HTMLElement,
    rect = el.parentElement!.getBoundingClientRect(),
    { w, h } = t.value;
  const px = rect.width / w, py = rect.height / h;
  let left = x, top = y;
  function clearPreview() {
    el.style.removeProperty("transform");
  }

  // Move one button during the gesture. Collision checks and autosave only
  // need a new document position after a successful drop.
  trackPointer(
    e,
    (m) => {
      left = Math.min(w - 1, Math.max(0, Math.round(x + (m.clientX - e.clientX) / px)));
      top = Math.min(h - 1, Math.max(0, Math.round(y + (m.clientY - e.clientY) / py)));
      el.style.transform = `translate(${(left - x) * px}px, ${(top - y) * py}px)`;
    },
    clearPreview,
    () => {
      clearPreview();
      if (items.value[i] === p) Object.assign(p, { x: left, y: top });
    },
  );
}
import { diagram } from "./diagram";
async function download() {
  try {
    const c = await diagram(t.value, props.d);
    const blob = await new Promise<Blob | null>((r) => c.toBlob(r));
    if (blob)
      await output("setup", "png", new Uint8Array(await blob.arrayBuffer()));
  } catch (e) {
    status.value = "导出失败 · " + String(e);
  }
}
const jotDialog = ref<HTMLDialogElement>();
const memo=ref<Draft["tableMemo"]>(props.d.tableMemo);
const quick=ref(false);
watch(memo,note=>{
  if(note?.text.trim())props.d.tableMemo=note;
  else delete props.d.tableMemo;
},{deep:true,flush:"sync"});
onBeforeUnmount(() => {
  editorContext(props.d).table = { selected: sel.value?.id, zoom: zoom.value, fitted: fitted.value };
});
const tags=observationTags;
const recorded = ref(false);
watch(() => props.d, d => {
  jotDialog.value?.close();
  memo.value=d.tableMemo;
  recorded.value = false;
});
async function jot() {
  recorded.value = false;
  memo.value ??= { snapshot: tableSnapshot(props.d, sel.value), text: "", tag: tags[0], round:Math.min(9999,activeRound(props.d)) };
  await nextTick();
  jotDialog.value?.showModal();
}
function pause() {
  if (!memo.value) return;
  if (!memo.value.text.trim()) discard();
}
function discard() {
  delete props.d.tableMemo;
  memo.value = undefined;
  jotDialog.value?.close();
}
function saveMemo() {
  const note = memo.value;
  if (!note?.text.trim() || !jotDialog.value?.open) return;
  emit("checkpoint");
  saveTableMemo(props.d);
  memo.value=undefined;
  emit("checkpoint");
  recorded.value = true;
  discard();
}
function link() {
  const players=currentSetup(props.d)?.players??0;
  if(props.d.chapters?.some(ch=>ch.players===players && ch.body.includes("{{桌面}}"))){
    emit("rules");
    return;
  }
  (props.d.chapters ??= []).push({
    name: "开局布局",
    players: currentSetup(props.d)?.players ?? 0,
    body: "{{桌面}}",
  });
  emit("rules");
}
</script>
<template>
  <div class="actions toolbar">
    <button data-studio="按人数铺设" @click="deal">按人数铺设</button
    ><button data-studio="导出开局图" @click="download">导出开局图</button
    ><button @click="link">关联到规则书</button>
    <button data-studio="随手记" @click="jot">{{ memo?.text.trim() ? "续写记录" : "随手记" }}</button>
    <button @click="emit('go', 5)">查看试玩记录</button>
  </div>
  <p v-if="recorded" role="status">已保存到试玩记录，继续试摆即可。</p>
  <dialog ref="jotDialog" class="jot" aria-label="随手记" @close="pause">
    <template v-if="memo">
      <h2>随手记</h2>
      <p>{{ memo.snapshot.configuration }}</p>
      <Qty v-model="memo.round">试摆轮次 · 0 表示开局</Qty>
      <textarea @keydown="e=>{if(!e.isComposing && (e.metaKey||e.ctrlKey) && e.key==='Enter'){e.preventDefault();saveMemo()}}" aria-label="试摆观察" v-model="memo.text" placeholder="刚才发生了什么？" autofocus></textarea>
      <div class="actions">
        <button v-for="tag in tags" :key="tag" :aria-pressed="tag === memo.tag" @click="memo.tag=tag">
          {{ tag }}
        </button>
      </div>
      <p>随作品自动暂存，保留开始记录时的桌面信息。按 Ctrl / ⌘ Enter 保存到试玩记录。</p>
      <div class="actions">
        <button v-if="memo.text.trim()" @click="discard">放弃</button>
        <button @click="jotDialog?.close()">{{ memo.text.trim() ? "暂存关闭" : "取消" }}</button>
        <button class="primary" :disabled="!memo.text.trim()" @click="saveMemo">保存记录</button>
      </div>
    </template>
  </dialog>
  <div class="actions toolbar">
    <select aria-label="桌面配件" v-model="choice">
      <option v-for="(v, i) in options" :value="i" :key="i">
        {{ v.name }} · {{ v.w }} × {{ +v.h.toFixed(2) }}
      </option></select
    ><button class="primary" @click="add(options[choice])">放上桌面</button>
    <button data-studio="适合窗口"
      @click="
        fitted = true;
        zoom = 100;
      "
    >
      适合窗口</button
    ><small v-if="status">{{ status }}</small>
  </div>
  <p v-if="stale.length">
    来源缺失或尺寸改变 · {{ stale.map((v) => v.name).join("、") }}
    <button @click="refresh">恢复可用原尺寸</button>
  </p>
  <div class="scroll">
    <div
      class="felt"
      :style="{
        width: fitted
          ? 'min(100%, calc((clamp(180px, 100vh - 270px, 54vh) - 24px) * ' +
            t.w / t.h +
            '))'
          : zoom + '%',
        aspectRatio: t.w + '/' + t.h,
      }"
    >
      <button
        v-for="(p, i) in items"
        :key="p.id"
        :aria-label="p.name + ' ' + (i + 1)"
        :title="p.name"
        :class="[p.role, { selected: i === active }]"
        :style="{
          left: (p.x / t.w) * 100 + '%',
          top: (p.y / t.h) * 100 + '%',
          width: (p.w / t.w) * 100 + '%',
          height: (p.h / t.h) * 100 + '%',
          borderRadius: p.round ? '50%' : '3px',
        }"
        @pointerdown.prevent="drag($event, i)"
        @click="active = i"
      >
        <img
          v-if="p.source && pictures.has(p.source)"
          :src="pictures.get(p.source)"
          alt=""
          style="
            width: 100%;
            height: 100%;
            pointer-events: none;
            display: block;
          "
        /><template v-else>{{ p.name }}</template>
      </button>
      <p v-if="!items.length">按人数铺设，或从清单选择配件</p>
    </div>
  </div>
  <section v-if="sel" class="workStrip tableQuick" aria-label="选中摆件">
    <div class="actions">
      <b class="activeTitle">{{sel.name}} · {{sel.w}} × {{sel.h}} mm</b>
      <button :aria-expanded="quick" @click="quick=!quick">{{quick?'完成编辑':'调整摆件'}}</button>
      <button @click="add({...sel,x:sel.x+10})">复制</button>
      <button @click="items.splice(active,1);active=0">移出桌面</button>
    </div>
    <div v-if="quick" class="actions">
      <label>摆件名称<input v-model="sel.name"/></label>
      <Qty v-model="sel.x" :max="t.w">横向位置 mm</Qty>
      <Qty v-model="sel.y" :max="t.h">纵向位置 mm</Qty>
      <Qty v-model="sel.w" :min="1" :max="5000">宽度 mm</Qty>
      <Qty v-model="sel.h" :min="1" :max="5000">高度 mm</Qty>
    </div>
  </section>
  <p v-for="s in warnings" :key="s">{{ s }}</p>
  <p>按毫米测量外框。允许叠放，保留区与桌边单独检查。放置时复制尺寸。</p>
  <div class="actions">
    <Qty v-model="t.w" :min="100" :max="5000">桌宽 mm</Qty
    ><Qty v-model="t.h" :min="100" :max="5000">桌深 mm</Qty
    ><label
      >缩放 {{ zoom }}%<input
        type="range"
        min="50"
        max="500"
        v-model.number="zoom"
        @input="fitted = false"
    /></label>
  </div>
  <Teleport defer to="#tableInspector"
    ><div v-if="sel">
      <h3>桌面摆放</h3>
      <select v-model="active" aria-label="当前摆件">
        <option v-for="(p, i) in items" :value="i" :key="p.id">
          {{ i + 1 }} · {{ p.name }}
        </option>
      </select>
      <label>名称<input v-model="sel.name" /></label>
      <select aria-label="摆放类型" v-model="sel.role">
        <option value="piece">配件</option>
        <option value="slot">槽位</option>
        <option value="keep">保留区</option>
      </select>
      <Qty v-model="sel.x" :max="t.w">X</Qty
      ><Qty v-model="sel.y" :max="t.h">Y</Qty>
      <Qty v-model="sel.w" :min="1" :max="5000">宽 mm</Qty
      ><Qty v-model="sel.h" :min="1" :max="5000">高 mm</Qty>
      <button
        v-for="o in items.filter((o) => o.role === 'slot' && o !== sel)"
        :key="o.id"
        @click="center(o)"
      >
        居中到{{ o.name }}
      </button>
      <button data-copy data-studio="复制摆件" title="复制摆件 · Ctrl / ⌘ D" @click="add({ ...sel, x: sel.x + 10 })">复制摆件</button
      ><button
        @click="
          items.splice(active, 1);
          active = 0;
        "
      >
        移除摆件
      </button>
    </div></Teleport
  >
</template>
<style scoped>
.jot {
  border: 0;
  border-radius: 14px;
  color: var(--ink);
  width: min(520px, 94vw);
  padding: 20px;
  overflow-wrap: anywhere;
}
.jot::backdrop { background: #102d2b66; }
.jot textarea { width: 100%; min-height: 110px; }
.jot button { min-height: 44px; }
.jot button[aria-pressed="true"] { background: #dceee4; color: #10533d; }
.toolbar.actions {
  display: flex;
  gap: 6px;
  align-items: center;
  flex-wrap: wrap;
  margin: 4px 0;
  padding: 0;
}
.toolbar.actions :is(button, select) {
  min-height: 32px;
  height: 32px;
  margin: 0;
  padding: 4px 9px;
  font-size: 13px;
}
.toolbar.actions select {
  flex: 1;
  min-width: 110px;
  max-width: 300px;
}
@media (min-width: 1200px) {
  .toolbar.actions {
    display: inline-flex;
    margin-right: 8px;
  }
}

.scroll {
  overflow: auto;
  max-height: 56vh;
  background: #d9e5df;
  padding: 10px;
  border-radius: 12px;
  margin: 8px 0;
}
.felt {
  margin: auto;
  background: #25594f;
  position: relative;
  border-radius: 6px;
}
.felt p {
  position: absolute;
  top: 44%;
  width: 100%;
  text-align: center;
  color: white;
}
.felt button {
  position: absolute;
  touch-action: none;
  overflow: hidden;
  padding: 0;
  cursor: move;
  font-size: 11px;
  line-height: 1;
  min-height: 0;
}
.felt .slot {
  background: #bae0ce;
  border: 1px dashed #327766;
}
.felt .keep {
  background: #ffe1bf;
}
.selected {
  outline: 2px solid #ffbb4a;
  outline-offset: 2px;
}
select {
  max-width: 100%;
}
</style>
