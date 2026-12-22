<script setup lang="ts">
import { computed, ref, watch, watchEffect, onMounted, onBeforeUnmount, nextTick } from "vue";
import {editorContext} from "./editorContext";
import { trackPointer } from "./gesture";
import PartStrip from "./PartStrip.vue";
import FreeBoard from "./FreeBoard.vue";
import {
  resized, placedCounts,
  gridFor,
  pages,
  colors,
  geometry,
  shapes,
  tile,
  face,
  type Shape,
} from "./atlas";
import type { Tile } from "./atlas";
import { paint } from "./paint";
import type { Draft } from "./model";
import Qty from "./Qty.vue";
const props = defineProps<{ d: Draft; initial: string }>();
const emit = defineEmits<{
  assets: [id?:string];
  layout: [t: Tile];
  kit: [];
  source: [id: string];
}>();
const a = computed(() => props.d.atlas!);
const saved=editorContext(props.d).atlas;
const brushes=ref({...saved?.brushes});
const partId=ref(props.initial && props.initial!=="@free" ? props.initial : saved?.part);
const shape = ref<Shape>(
  a.value.tiles.find((t) => t.id === props.initial)?.shape ??
    saved?.shape ?? a.value.tiles.find(t=>!t.part)?.shape ??
    "square",
);
const list = computed(() =>
  a.value.tiles.filter((t) => !t.part && t.shape === shape.value),
);
const id = ref(props.initial || brushes.value[shape.value] || ""),
  erase = ref(false);
const selected = computed(
  () => list.value.find((t) => t.id === id.value) ?? list.value[0],
);
const cells = computed(() => a.value[shape.value]);
// A standalone panel or token set has no grid to edit. Keep any explicit
// destination and the user's last view ahead of this first-open default.
const partsOnly = !!a.value.free && a.value.tiles.length > 0 && a.value.tiles.every(t=>t.part);
const free = ref(
  (!props.initial && (saved?.free ?? partsOnly)) || props.initial === "@free" ||
    !!a.value.tiles.find((t) => t.id === props.initial)?.part,
);
const counts=computed(()=>placedCounts(cells.value));
const board=ref<HTMLElement>();
const stroke = ref<string[]>();
const displayed = computed(() => stroke.value ?? cells.value);
let touchStart: number | undefined, suppressClick = false;
function startStroke(e: PointerEvent, index: number) {
  touchStart = e.pointerType === "touch" ? e.timeStamp : undefined;
  suppressClick = !e.isPrimary;
  // Fingers tap to place and can scroll over the board without painting.
  if (touchStart !== undefined || suppressClick || e.button !== 0) return;
  const source = cells.value;
  const brush = erase.value ? "" : selected.value?.id;
  if (brush === undefined) return;
  trackPointer(
    e,
    (m) => {
      if (!stroke.value) {
        suppressClick = true;
        stroke.value = source.slice();
        stroke.value[index] = brush;
      }
      const cell = document.elementFromPoint(m.clientX, m.clientY)?.closest<HTMLElement>("[data-cell]");
      if (cell && cell.parentElement === board.value) stroke.value[Number(cell.dataset.cell)] = brush;
    },
    () => { stroke.value = undefined; },
    () => {
      if (stroke.value && cells.value === source) a.value[shape.value] = stroke.value;
      stroke.value = undefined;
    },
  );
}
function place(e: MouseEvent, index: number) {
  if (e.detail && (suppressClick || (touchStart !== undefined && e.timeStamp - touchStart >= 550))) return;
  if (erase.value) cells.value[index] = "";
  else if (selected.value) cells.value[index] = selected.value.id;
}
function context(e: MouseEvent, index: number) {
  // Mobile browsers can dispatch contextmenu followed by a synthetic click.
  if (touchStart !== undefined || (e as PointerEvent).pointerType === "touch") {
    suppressClick = true;
    return;
  }
  if (e.button === 2) cells.value[index] = "";
}
function changeShape(k:Shape){
  brushes.value[shape.value]=selected.value?.id;
  shape.value=k;
  id.value=brushes.value[k]??"";
  free.value=false;
  erase.value=false;
}
onBeforeUnmount(()=>{
  brushes.value[shape.value]=selected.value?.id;
  editorContext(props.d).atlas={shape:shape.value,free:free.value,brushes:brushes.value,part:partId.value};
});
onMounted(()=>nextTick(()=>{
  if(!props.initial || free.value)return;
  const index=cells.value.indexOf(props.initial);
  if(index<0)return;
  const cell=board.value?.querySelectorAll("button")[index];
  cell?.focus({preventScroll:true});
  cell?.scrollIntoView({block:"center"});
}));
const grid = computed(() => gridFor(a.value, shape.value));
const next = ref({ ...grid.value });
watch(grid, (g) => (next.value = { ...g }));
function track() {
  if (cells.value.length > 200) {
    error.value = "请将轨道缩小到 200 格以内";
    return;
  }
  if (
    cells.value.some(Boolean) &&
    !confirm("替换已放置的格子？原板块仍保留在配件库中。")
  )
    return;
  const row = cells.value.map((_, i) => {
    const t = tile(shape.value);
    t.n = 0;
    t.title = String(i);
    a.value.tiles.push(t);
    return t.id;
  });
  a.value[shape.value] = row;
  id.value = row[0];
}
function resize() {
  const { cells, lost } = resized(a.value, shape.value, next.value);
  if (lost && !confirm("缩小后将移除 " + lost + " 个格位中的内容，继续？"))
    return;
  (a.value.grids ??= {})[shape.value] = { ...next.value };
  a.value[shape.value] = cells;
}
const dim = computed(() => geometry(shape.value, 0, grid.value));
const preview = ref<HTMLCanvasElement>(),
  error = ref("");
watchEffect(() => {
  error.value = "";
  if (!selected.value || !preview.value) return;
  try {
    paint(preview.value, face(props.d, selected.value), props.d.media);
  } catch (e) {
    error.value = (e as Error).message;
  }
});
const cache = new Map<string, { key: string; url: string }>();
const placed = computed(() => {
  const result = new Map<string, string>();
  const used = new Set(displayed.value);
  for (const key of cache.keys()) if (!used.has(key)) cache.delete(key);
  const c = document.createElement("canvas");
  for (const t of list.value)
    if (used.has(t.id)) {
      try {
        const f = face(props.d, t),
          key = JSON.stringify(f);
        let entry = cache.get(t.id);
        if (entry?.key !== key) {
          paint(c, f, props.d.media);
          entry = { key, url: c.toDataURL() };
          cache.set(t.id, entry);
        }
        result.set(t.id, entry.url);
      } catch {
        result.set(t.id, "");
      }
    }
  return result;
});
function style(i: number) {
  const { x, y, width, height, w, h } = geometry(shape.value, i, grid.value);
  return {
    left: (x / width) * 100 + "%",
    top: (y / height) * 100 + "%",
    width: (w / width) * 100 + "%",
    height: (h / height) * 100 + "%",
  };
}
function add(copy = false) {
  const t = tile(shape.value);
  if (copy && selected.value) Object.assign(t, JSON.parse(JSON.stringify(selected.value)), {id:t.id});
  delete t.partLink;
  a.value.tiles.push(t);
  id.value = t.id;
  erase.value = false;
}
const activePart=computed(()=>free.value?
  (a.value.tiles.find(t=>t.id===partId.value)??a.value.tiles[0]):selected.value);
const freeKey=ref(0);
function locate(key:string){
  const t=a.value.tiles.find(t=>t.id===key);
  if(!t)return;
  if(t.part){
    partId.value=t.id;
    free.value=true;
    freeKey.value++;
  }else{
    changeShape(t.shape);
    id.value=t.id;
  }
}
defineExpose({locate});
function remove() {
  const t = selected.value;
  if (!t || !confirm("移除此板块并清空它在版图中的所有位置？")) return;
  a.value[shape.value] = cells.value.map((x) => (x === t.id ? "" : x));
  if (a.value.free)
    a.value.free.objects = a.value.free.objects.filter((o) => o.id !== t.id);
  a.value.tiles = a.value.tiles.filter((x) => x.id !== t.id);
}
</script>
<template>
  <div class="actions">
    <button
      v-for="(name, k) in shapes"
      :key="k"
      :aria-pressed="!free && shape === k" :data-studio="name+'版图'"
      @click="changeShape(k)"
    >
      {{ name }}版图</button
    ><button data-studio="自由版图与配件" :aria-pressed="free" @click="free = true">
      自由版图与配件</button
    ><button data-studio="新建板块" v-if="!free" @click="add()">＋ 新建板块</button
    ><button data-studio="配件资产" @click="emit('assets',activePart?.id)">配件资产<span v-if="activePart?.partLink"> · v{{ activePart.partLink.version }}</span></button
    ><button data-studio="查看制作清单" @click="emit('kit')">查看制作清单 ↗</button>
  </div>
  <FreeBoard :key="freeKey"
    v-if="free"
    :d="d"
    :initial="partId || ''" @selected="partId=$event"
    @layout="(t) => emit('layout', t)"
  />
  <article v-else>
    <details>
      <summary>
        网格设置 · {{ grid.cols }} × {{ grid.rows }} · 格宽 {{ grid.size }} mm
      </summary>
      <div class="actions">
        <Qty v-model="next.cols" :min="1" :max="24">列数</Qty
        ><Qty v-model="next.rows" :min="1" :max="24">行数</Qty
        ><Qty v-model="next.size" :min="15" :max="80">格宽 mm</Qty
        ><button @click="resize">应用网格</button
        ><button @click="track">生成编号轨道</button>
      </div>
    </details>
    <div class="actions">
      <button
        v-for="t in list"
        :key="t.id"
        :style="{ background: t.color }"
        :data-guide="t===list[1]?'sea':undefined"
        :aria-pressed="selected === t && !erase"
        :class="{ active: selected === t && !erase }"
        @click="
          id = t.id;
          erase = false;
        "
      >
        {{ t.title || "未命名" }} · {{counts.get(t.id) || 0}} 格
      </button>
    </div>
    <PartStrip v-if="selected" :d="d" :t="selected" :placed="counts.get(selected.id) || 0" @layout="emit('layout',$event)" />
    <div class="studio">
      <div>
        <div class="gridViewport">
        <div
          class="map" ref="board"
          :class="{ hex: shape === 'hex' }"
          :style="{
            '--map-target': Math.ceil(45 * dim.width / Math.min(dim.w, dim.h)) + 'px',
            maxWidth: Math.max(110, (560 * dim.width) / dim.height) + 'px',
            aspectRatio: dim.width + '/' + dim.height,
          }"
        >
          <button
            v-for="(v, i) in displayed"
            :key="i"
            :data-cell="i"
            :style="style(i)"
            :data-guide="i===0?'port':undefined"
            :aria-label="'格位 ' + (i + 1)"
            @pointerdown="startStroke($event, i)"
            @click="place($event, i)"
            @contextmenu.prevent="context($event, i)"
          >
            <img v-if="v && placed.get(v)" :src="placed.get(v)" draggable="false" alt="" /><span
              v-else
              >{{ v ? "文字溢出" : "+" }}</span
            >
          </button>
        </div>
        </div>
        <p>
          {{ cells.filter(Boolean).length }} / {{ cells.length }} 格 · A4
          {{ pages(dim.width, dim.height).length }} 页 · {{ dim.width }} ×
          {{ dim.height.toFixed(1) }} mm
        </p>
        <button :class="{ primary: erase }" :aria-pressed="erase" @click="erase = !erase">
          {{ erase ? "返回放置" : "擦除模式" }}
        </button>
        <p>
          <button
            v-if="selected"
            @click="a[shape] = cells.map((v) => v || selected!.id)"
          >
            填充空格
          </button>
          点按放置，鼠标可拖动铺设。点「擦除模式」或用右键清除。每种网格各保留一张版图，空白格不打印。
        </p>
      </div>
      <Teleport to="#tileInspector" defer
        ><div v-if="selected">
          <h3>板块属性</h3>
          <button data-studio="视觉排版" class="primary" @click="emit('layout', selected)">
            视觉排版
          </button>
          <canvas ref="preview" aria-label="印刷预览"></canvas>
          <p class="warn" v-if="error">{{ error }}</p>
          <label>板块名称<input v-model="selected.title" /></label>
          <label
            >板块说明<textarea
              v-model="selected.text"
              placeholder="可使用 {价格}"
            ></textarea>
          </label>
          <div class="actions">
            <button
              v-for="(c, i) in colors"
              :key="c"
              :aria-label="'底色 ' + (i + 1)"
              :style="{ background: c }"
              class="swatch"
              :class="{ active: c === selected.color }"
              @click="selected.color = c"
            ></button>
          </div>
          <Qty v-model="selected.n" :max="99">每套散件数量</Qty>
          <p>
            设为 0 仅印版图。{{
              "边长 " + (shape === "hex" ? grid.size / 2 : grid.size) + " mm"
            }}。
          </p>
          <div class="actions">
            <button data-copy data-studio="复制板块" title="复制板块 · Ctrl / ⌘ D" @click="add(true)">复制板块</button
            ><button
              v-if="
                selected.sourceId &&
                d.items.some((p) => p.id === selected?.sourceId)
              "
              @click="emit('source', selected.sourceId)"
            >
              定位来源</button
            ><button class="danger" @click="remove">删除板块</button>
          </div>
        </div>
        <p v-else>新建板块，或在构思画板中通过「快速原型」生成。</p></Teleport
      >
    </div>
  </article>
</template>
<style scoped>
.swatch {
  margin: 0;
}
.map button {
  background: #e2ece6;
}
.map.hex button {
  background: #deebe5;
  transform: scale(0.985);
}
.map.hex button:has(img) {
  transform: none;
}
.studio {
  display: grid;
  grid-template-columns: 1fr;
  gap: 24px;
}
.studio > div { min-width: 0 }
.gridViewport { max-width: 100%; overflow: auto; overscroll-behavior-x: contain }
@media (any-pointer: coarse), (max-width: 900px) {
  .gridViewport .map { min-width: var(--map-target) }
}
.map {
  position: relative;
  width: 100%;
  max-width: min(470px, max(280px, calc((100dvh - 370px) * 0.65)));
  margin: auto;
}
.map button {
  position: absolute;
  -webkit-touch-callout: none;
  user-select: none;
  padding: 0;
  border-radius: 0;
  border: none;
  background: #e2ece6;
  box-shadow: inset 0 0 0 1px white;
  color: #729787;
}
.map button:focus-visible{outline:3px solid #15735c;outline-offset:-4px;z-index:1}
.map button:hover {
  background: #b4d5c9;
  filter: brightness(0.9);
}
.hex button {
  clip-path: polygon(25% 0, 75% 0, 100% 50%, 75% 100%, 25% 100%, 0 50%);
}
.map img {
  width: 100%;
  height: 100%;
  display: block;
}
canvas {
  width: min(100%, 180px);
  display: block;
  margin: auto;
}
.swatch {
  width: 22px;
  height: 22px;
  border-radius: 50%;
  padding: 0;
}
.actions button {
  overflow-wrap: anywhere;
  max-width: 100%;
}
@media (max-width: 960px) {
  .studio {
    grid-template-columns: 1fr;
  }
}
</style>
