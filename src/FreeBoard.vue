<script setup lang="ts">
import { trackPointer } from "./gesture";
import PartStrip from "./PartStrip.vue";
import { computed, ref, watch } from "vue";
import {
  parts,
  part,
  face,
  pages,
  sizeOf,
  type Tile,
  type Part,
  type Placement,
} from "./atlas";
import type { Draft } from "./model";
import Qty from "./Qty.vue";
import { paint } from "./paint";
const props = defineProps<{ d: Draft; initial: string }>();
const emit=defineEmits<{ layout: [t: Tile];selected:[id:string] }>();
const a = computed(() => props.d.atlas!);
a.value.free ??= { width: 320, height: 240, objects: [] };
const f = computed(() => a.value.free!);
const id = ref(props.initial),
  index = ref(-1);
const t = computed(
  () => a.value.tiles.find((v) => v.id === id.value) ?? a.value.tiles[0],
);
watch(id,value=>emit("selected",value));
const current = computed(() => f.value.objects[index.value]);
const bounds = computed(() => ({
  x: Math.max(50, ...f.value.objects.map((o) => Math.ceil(o.x + o.w))),
  y: Math.max(50, ...f.value.objects.map((o) => Math.ceil(o.y + o.h))),
}));
function create(k: Part) {
  const v = part(k);
  a.value.tiles.push(v);
  id.value = v.id;
  index.value = -1;
}
function drop() {
  if (!t.value?.part || !confirm("删除配件和版图上的全部副本？")) return;
  const key = t.value.id;
  f.value.objects = f.value.objects.filter((v) => v.id !== key);
  a.value.tiles = a.value.tiles.filter((v) => v.id !== key);
  index.value = -1;
}
function place() {
  const { width, height, objects } = f.value,
    { w, h } = sizeOf(a.value, t.value);
  const scale = Math.min(1, width / w, height / h);
  const offset = (objects.length % 10) * 6;
  index.value =
    objects.push({
      id: t.value.id,
      w: w * scale,
      h: h * scale,
      x: Math.max(0, Math.min(offset, width - w * scale)),
      y: Math.max(0, Math.min(offset, height - h * scale)),
    }) - 1;
}
const images = computed(() => {
  const urls = new Map<string, string>();
  const used = new Set(f.value.objects.map((o) => o.id));
  if (t.value) used.add(t.value.id);
  const c = document.createElement("canvas");
  for (const v of a.value.tiles)
    if (used.has(v.id)) {
      try {
        paint(c, face(props.d, v), props.d.media, 420);
        urls.set(v.id, c.toDataURL());
      } catch {
        urls.set(v.id, "");
      }
    }
  return urls;
});
function drag(e: PointerEvent, i: number) {
  if (e.pointerType === "touch" && !e.isPrimary) return;
  index.value = i;
  const o = current.value;
  id.value = o.id;
  const el = e.currentTarget as HTMLElement,
    rect = el.parentElement!.getBoundingClientRect();

  const { x, y } = o;
  trackPointer(
    e,
    (m) => {
      o.x = Math.max(
        0,
        Math.min(
          f.value.width - o.w,
          Math.round(
            x + ((m.clientX - e.clientX) * f.value.width) / rect.width,
          ),
        ),
      );
      o.y = Math.max(
        0,
        Math.min(
          f.value.height - o.h,
          Math.round(
            y + ((m.clientY - e.clientY) * f.value.height) / rect.height,
          ),
        ),
      );
    },
    () => {
      Object.assign(o, { x, y });
    },
  );
}
function style(o: Placement) {
  return {
    left: (o.x / f.value.width) * 100 + "%",
    top: (o.y / f.value.height) * 100 + "%",
    width: (o.w / f.value.width) * 100 + "%",
    height: (o.h / f.value.height) * 100 + "%",
  };
}
function front() {
  const [v] = f.value.objects.splice(index.value, 1);
  index.value = f.value.objects.push(v) - 1;
}
</script>
<template>
  <article>
    <div class="actions">
      <button v-for="(name, k) in parts" :key="k" @click="create(k)">
        ＋ {{ name }}
      </button>
    </div>
    <div class="actions">
      <select
        :value="t?.id"
        aria-label="选择配件"
        @change="
          id = ($event.target as HTMLSelectElement).value;
          index = -1;
        "
      >
        <option v-for="v in a.tiles" :value="v.id" :key="v.id">
          {{ v.title || "未命名" }}
        </option></select
      ><button
        class="primary"
        :disabled="!t || f.objects.length >= 600"
        @click="place"
      >
        放到版图
      </button>
    </div>
    <PartStrip v-if="t" :d="d" :t="t" :placed="f.objects.filter(o=>o.id===t?.id).length" @layout="emit('layout',$event)" />
    <div class="actions">
      <Qty v-model="f.width" :min="bounds.x" :max="1200">宽 mm</Qty
      ><Qty v-model="f.height" :min="bounds.y" :max="1200">高 mm</Qty
      ><small>每套 A4 {{ pages(f.width, f.height).length }} 页</small>
    </div>
    <div
      class="board"
      :style="{
        aspectRatio: f.width + '/' + f.height,
        maxWidth: Math.max(120, (540 * f.width) / f.height) + 'px',
      }"
      @pointerdown.self="index = -1"
    >
      <button
        v-for="(o, i) in f.objects"
        :key="i"
        :class="{ chosen: i === index }"
        :aria-label="'摆件 ' + (i + 1)"
        :style="style(o)"
        @pointerdown.prevent="drag($event, i)"
        @click="
          index = i;
          id = o.id;
        "
      >
        <img
          v-if="images.get(o.id)"
          :src="images.get(o.id)"
          draggable="false"
          alt=""
        /><span v-else>!</span>
      </button>
    </div>
    <p>拖动调整位置。版图副本尺寸独立，散件另计。缩小版图前请先移入边界。</p>
    <div v-if="current" class="actions">
      <Qty v-model="current.x" :max="Math.floor(f.width - current.w)">X</Qty
      ><Qty v-model="current.y" :max="Math.floor(f.height - current.h)">Y</Qty>
      <Qty v-model="current.w" :min="1" :max="Math.floor(f.width - current.x)"
        >宽</Qty
      ><Qty v-model="current.h" :min="1" :max="Math.floor(f.height - current.y)"
        >高</Qty
      >
      <button @click="front">置顶</button
      ><button
        @click="
          f.objects.splice(index, 1);
          index = -1;
        "
      >
        移出版图
      </button>
    </div>
  </article>
  <Teleport defer to="#tileInspector"
    ><div v-if="t">
      <h3>{{ t.part ? parts[t.part] : "网格板块" }}</h3>
      <img
        class="sample"
        v-if="images.get(t.id)"
        :src="images.get(t.id)"
        alt="印刷预览"
      />
      <p class="warn" v-else>检查文字溢出或裁切轮廓</p>
      <button class="primary" @click="$emit('layout', t)">视觉排版</button>
      <template v-if="t.part"
        ><p
          v-if="['stand', 'dial', 'box', 'screen', 'stickers'].includes(t.part)"
        >
          沿外框裁切，浅色分隔带中心为折线。骰面沿格线分开，转盘中心可装指针。卡盒按
          66 × 91 × 18 mm 试折，侧边粘接，端盖用胶带固定。
        </p>
        <label>名称<input v-model="t.title" /></label
        ><label>内容<textarea v-model="t.text" /></label>
        <Qty v-model="t.n" :max="99">散件数量</Qty
        ><label
          ><input type="checkbox" v-model="t.perPlayer" />按玩家人数配发</label
        >
        <button class="danger" @click="drop">删除配件</button></template
      >
    </div>
    <p v-else>先添加地形、配件或玩家面板。</p></Teleport
  >
</template>
<style scoped>
.board {
  position: relative;
  background: white;
  box-shadow: 0 0 0 1px #b4ccc1;
  margin: 16px auto;
}
.board button {
  position: absolute;
  padding: 0;
  border: none;
  border-radius: 0;
  background: transparent;
  touch-action: none;
  cursor: move;
}
.board img {
  display: block;
  width: 100%;
  height: 100%;
  pointer-events: none;
}
.chosen {
  outline: 2px dashed #168067;
  outline-offset: 2px;
}
.sample {
  width: 100%;
  max-height: 180px;
  object-fit: contain;
  display: block;
  margin-bottom: 12px;
}
select {
  max-width: 100%;
}
</style>
