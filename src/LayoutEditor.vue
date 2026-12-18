<script setup lang="ts">
import { trackPointer } from "./gesture";
import { ref, computed, onMounted, watchEffect } from "vue";
import {
  type Target,
  type Layout,
  type Layer,
  kinds,
  align,
  expand,
  initialLayout,
  layer,
} from "./layout";
import { gridFor } from "./atlas";
import { baseBack, dimensions } from "./press";
import type { Draft, Piece } from "./model";
import { draw } from "./draw";
import Qty from "./Qty.vue";
const props = defineProps<{
  d: Draft;
  target: Target;
  side: "front" | "back" | "shared";
}>();
const emit = defineEmits<{ close: [] }>();
const copy = (l: Layout): Layout => JSON.parse(JSON.stringify(l));
const back = props.side !== "front",
  shared = props.side === "shared";
const card = props.target as Piece;
const existing = back
  ? shared
    ? props.d.back
    : card.back
  : props.target.layout;
const layout = ref(
  copy(
    back
      ? { ...(existing ?? props.d.back ?? baseBack()), ...dimensions(card) }
      : (existing ?? initialLayout()),
  ),
);
const mm = ref(false),
  safe = ref(false);
const fields = { x: "左", y: "上", w: "宽", h: "高" };
type Axis = keyof typeof fields;
const formats = [
  [44, 68, "迷你卡"],
  [63, 88, "标准卡"],
  [70, 120, "大卡"],
  [30, 30, "方形指示物"],
  [120, 80, "玩家面板"],
  [180, 120, "个人版图"],
] as const;
function span(k: Axis) {
  const horizontal = k === "x" || k === "w";
  return tile
    ? horizontal || !hex
      ? gridFor(props.d.atlas, hex ? "hex" : "square").size
      : (gridFor(props.d.atlas, "hex").size / 2) * Math.sqrt(3)
    : horizontal
      ? layout.value.width
      : layout.value.height;
}
function metric(k: Axis) {
  return +((item.value[k] * span(k)) / 100).toFixed(3);
}
function setMetric(k: Axis, e: Event) {
  const el = e.target as HTMLInputElement;
  const v = (el.valueAsNumber * 100) / span(k),
    l = item.value;
  if (Number.isFinite(v)) {
    if (k === "x" || k === "y")
      l[k] = Math.max(0, Math.min(100 - l[k === "x" ? "w" : "h"], v));
    else {
      l[k] = Math.max(1, Math.min(100, v));
      const pos = k === "w" ? "x" : "y";
      l[pos] = Math.min(l[pos], 100 - l[k]);
    }
  }
  el.value = String(metric(k));
}
function setSize(key: "width" | "height", e: Event) {
  const el = e.target as HTMLInputElement,
    v = el.valueAsNumber;
  if (Number.isFinite(v))
    layout.value[key] = Math.max(
      25,
      Math.min(key === "width" ? 190 : 277, Math.round(v * 10) / 10),
    );
  el.value = String(layout.value[key]);
}
function vertex(e: PointerEvent, q: [number, number]) {
  if (e.pointerType === "touch" && !e.isPrimary) return;
  const node = e.currentTarget as HTMLElement,
    box = node.parentElement!.getBoundingClientRect();
  const [prevX, prevY] = q;
  trackPointer(
    e,
    (ev) => {
      q[0] = Math.min(
        100,
        Math.max(
          0,
          Math.round((1000 * (ev.clientX - box.left)) / box.width) / 10,
        ),
      );
      q[1] = Math.min(
        100,
        Math.max(
          0,
          Math.round((1000 * (ev.clientY - box.top)) / box.height) / 10,
        ),
      );
    },
    () => {
      q[0] = prevX;
      q[1] = prevY;
    },
  );
}
function splitEdge() {
  const pts = item.value.points!;
  let best = -1,
    at = 0;
  pts.forEach(([x, y], i) => {
    const next = pts[(i + 1) % pts.length],
      dist = Math.hypot(x - next[0], y - next[1]);
    if (dist > best) {
      best = dist;
      at = i;
    }
  });
  const a = pts[at],
    b = pts[(at + 1) % pts.length];
  pts.splice(at + 1, 0, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]);
}
function nudge(e: KeyboardEvent) {
  if (
    (e.target as Element).closest("input,textarea,select,[contenteditable]") ||
    !item.value ||
    !["ArrowUp", "ArrowLeft", "ArrowDown", "ArrowRight"].includes(e.key)
  )
    return;
  e.preventDefault();
  e.stopPropagation();
  const l = item.value,
    h = ["ArrowRight", "ArrowLeft"].includes(e.key),
    k = h ? "x" : "y";
  l[k] = Math.max(
    0,
    Math.min(
      100 - (h ? l.w : l.h),
      l[k] +
        ((e.shiftKey ? 100 : 10) / span(k)) *
          (["ArrowUp", "ArrowLeft"].includes(e.key) ? -1 : 1),
    ),
  );
}
function duplicate() {
  layers.value.splice(idx.value + 1, 0, JSON.parse(JSON.stringify(item.value)));
  idx.value++;
}

const part = "part" in props.target && props.target.part,
  cut = ref("cut" in props.target && !!props.target.cut);
const tile = "shape" in props.target && !part,
  hex = tile && "shape" in props.target && props.target.shape === "hex";
const modal = ref<HTMLDialogElement>(),
  canvas = ref<HTMLCanvasElement>(),
  file = ref<HTMLInputElement>();
const idx = ref(0),
  snap = ref(true),
  name = ref(""),
  notice = ref(""),
  error = ref(""),
  loading = ref(false);
const layers = computed(() => layout.value.layers),
  item = computed(() => layers.value[idx.value]);
const local: Record<string, string> = {};
const ratio = computed(() =>
  tile
    ? hex
      ? 2 / Math.sqrt(3)
      : 1
    : layout.value.width / layout.value.height,
);
onMounted(() => modal.value!.showModal());
watchEffect(() => {
  if (!canvas.value) return;
  try {
    draw(
      canvas.value,
      expand(props.d, props.target, layout.value)!,
      { ...props.d.media, ...local },
      "color" in props.target ? props.target.color : "#ffffff",
      hex,
      tile,
      Infinity,
      true,
      cut.value,
    );
    error.value = "";
  } catch (e) {
    error.value = (e as Error).message;
  }
});
function add(kind: Layer["kind"], text = "") {
  if (layers.value.length >= 64) return;
  layers.value.push(layer(kind, text));
  idx.value = layers.value.length - 1;
}
function move(i: number) {
  const old = idx.value;
  if (i < 0 || i >= layers.value.length) return;
  layers.value.splice(i, 0, ...layers.value.splice(old, 1));
  idx.value = i;
}
function start(e: PointerEvent, i: number) {
  if (e.pointerType === "touch" && !e.isPrimary) return;
  if (e.button !== 0) return;
  idx.value = i;
  const el = e.currentTarget as HTMLElement,
    rect = el.parentElement!.getBoundingClientRect();
  const p = item.value,
    { x, y, w, h } = p,
    resize = (e.target as HTMLElement).classList.contains("resize");

  trackPointer(
    e,
    (ev) => {
      if (resize) {
        p.w = Math.min(
          100 - x,
          Math.max(
            1,
            Math.round(w + (100 * (ev.clientX - e.clientX)) / rect.width),
          ),
        );
        p.h = Math.min(
          100 - y,
          Math.max(
            1,
            Math.round(h + (100 * (ev.clientY - e.clientY)) / rect.height),
          ),
        );
        return;
      }
      p.x = align(
        x + ((ev.clientX - e.clientX) * 100) / rect.width,
        p.w,
        snap.value && !ev.altKey,
      );
      p.y = align(
        y + ((ev.clientY - e.clientY) * 100) / rect.height,
        p.h,
        snap.value && !ev.altKey,
      );
    },
    () => {
      Object.assign(p, { x, y, w, h });
    },
  );
}
function box(l: Layer) {
  return {
    left: l.x + "%",
    top: l.y + "%",
    width: l.w + "%",
    height: l.h + "%",
  };
}
async function upload() {
  const f = file.value?.files?.[0];
  if (!f) return;
  file.value!.value = "";
  notice.value = "";
  loading.value = true;
  const url = URL.createObjectURL(f);
  try {
    if (
      !["image/png", "image/jpeg", "image/webp"].includes(f.type) ||
      f.size > 12 * 1024 * 1024
    )
      throw Error("请选择 12 MB 以内的 PNG、JPEG 或 WebP");
    const img = new Image();
    img.src = url;
    await img.decode();
    const c = document.createElement("canvas");
    let scale = Math.min(
        1,
        900 / Math.max(img.naturalWidth, img.naturalHeight),
      ),
      data = "";
    do {
      c.width = Math.max(1, Math.round(img.naturalWidth * scale));
      c.height = Math.max(1, Math.round(img.naturalHeight * scale));
      c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
      data = c.toDataURL("image/webp", 0.9);
      scale *= 0.8;
    } while (data.length > 420000);
    const id = crypto.randomUUID();
    local[id] = data;
    add("image", id);
    notice.value = "已嵌入 " + c.width + " × " + c.height + " 像素副本";
  } catch (e) {
    notice.value = String(e);
  } finally {
    URL.revokeObjectURL(url);
    loading.value = false;
  }
}
function shrink() {
  for (const l of layers.value)
    if (l.kind === "text" && !l.hidden) l.size = Math.max(1, l.size - 1);
}
function save() {
  for (const l of layers.value)
    if (l.kind === "image" && local[l.text]) {
      props.d.media ??= {};
      props.d.media[l.text] = local[l.text];
    }
  if (part && "shape" in props.target) props.target.cut = cut.value;
  if (shared) props.d.back = copy(layout.value);
  else if (back) card.back = copy(layout.value);
  else props.target.layout = copy(layout.value);
  if (name.value.trim()) {
    props.d.templates ??= [];
    props.d.templates.push({
      name: name.value.trim(),
      layout: copy(layout.value),
    });
  }
  emit("close");
}
function apply(i: number) {
  const { width, height } = layout.value;
  layout.value = { ...copy(props.d.templates![i].layout), width, height };
  idx.value = 0;
}
function reset() {
  if (confirm("移除当前面的自定义排版并关闭编辑器？")) {
    if (shared) delete props.d.back;
    else if (back) delete card.back;
    else delete props.target.layout;
    emit("close");
  }
}
</script>
<template>
  <dialog @keydown="nudge" ref="modal" @cancel="emit('close')">
    <div class="line">
      <h2>
        {{ shared ? "共用牌背" : back ? "单卡牌背" : "视觉排版" }} ·
        {{ target.title || "未命名" }}
      </h2>
      <button @click="emit('close')">取消</button
      ><button
        class="primary"
        :disabled="!!error || loading || !layers.length"
        @click="save"
      >
        应用排版
      </button>
    </div>
    <div class="work">
      <section>
        <p v-if="back">
          {{
            shared ? "适用于未单独设置牌背的卡牌。" : "仅应用于当前卡牌。"
          }}尺寸跟随正面。隐藏信息游戏请避免使用可识别的卡面变量。
        </p>
        <h3>图层</h3>
        <details class="plainHelp"><summary>怎样调整卡面？</summary><p>每段文字或图片都是一层。点选图层后拖动预览中的内容来移动，拖右下角调整大小。把重要文字留在安全线内，完成后点「应用排版」。</p></details>
        <div class="tools">
          <button :disabled="layers.length >= 64" @click="add('text', '文字')">
            ＋ 文字</button
          ><button :disabled="layers.length >= 64" @click="add('box')">
            ＋ 矩形</button
          ><button :disabled="layers.length >= 64" @click="add('disc')">
            ＋ 椭圆</button
          ><button :disabled="layers.length >= 64" @click="add('poly')">
            ＋ 多边形</button
          ><button
            :disabled="loading || layers.length >= 64"
            @click="file?.click()"
          >
            ＋ 图片
          </button>
          <input
            hidden
            ref="file"
            type="file"
            accept="image/png,image/jpeg,image/webp"
            @change="upload"
          />
        </div>
        <div class="tools" v-if="d.media">
          <button
            v-for="(src, id, i) in d.media"
            :key="id"
            :disabled="layers.length >= 64"
            @click="add('image', String(id))"
          >
            <img
              style="vertical-align: middle; object-fit: contain"
              :src="src"
              alt=""
            />
            图片 {{ i + 1 }}
          </button>
        </div>
        <small>图片按比例缩至最长 900 像素内，副本随文档保存。</small>
        <p v-if="notice">{{ notice }}</p>
        <div class="stack">
          <button
            v-for="(l, i) in layers"
            :key="i"
            :class="{ on: i === idx }"
            @click="idx = i"
          >
            {{ i + 1 }} · {{ kinds[l.kind] }}
            {{ l.kind === "text" ? l.text : "" }}
            {{ l.hidden ? "（隐藏）" : "" }}
          </button>
        </div>
        <div v-if="item" class="tools">
          <small>方向键微调 0.1 mm · Shift 加速</small
          ><button :disabled="layers.length >= 64" @click="duplicate">
            复制图层
          </button>
          <button :disabled="idx === layers.length - 1" @click="move(idx + 1)">
            上移</button
          ><button :disabled="idx === 0" @click="move(idx - 1)">下移</button
          ><button @click="item.hidden = !item.hidden">
            {{ item.hidden ? "显示" : "隐藏" }}</button
          ><button
            @click="
              layers.splice(idx, 1);
              idx = Math.max(0, idx - 1);
            "
          >
            删除
          </button>
        </div>
        <h3>文档模板</h3>
        <select
          v-if="d.templates?.length"
          aria-label="套用模板"
          @change="
            (e) => {
              const el = e.target as HTMLSelectElement;
              if (el.value !== '') apply(+el.value);
              el.value = '';
            }
          "
        >
          <option value="">套用模板…</option>
          <option v-for="(t, i) in d.templates" :key="i" :value="i">
            {{ t.name }}
          </option>
        </select>
        <label
          >另存为模板<input v-model="name" placeholder="留空仅应用到当前配件"
        /></label>
        <small>套用时保留当前尺寸。应用后各自编辑。</small>
      </section>
      <div class="surface">
        <div
          class="paperface"
          :style="{
            aspectRatio: String(ratio),
            width: 'min(90%, ' + ratio * 49 + 'vh)',
          }"
        >
          <canvas ref="canvas"></canvas>
          <div
            v-if="safe && !tile"
            class="safety"
            :style="{
              inset: 300 / layout.height + '% ' + 300 / layout.width + '%',
            }"
          ></div>
          <template v-for="(l, i) in layers" :key="i"
            ><div
              v-if="!l.hidden"
              class="handle"
              :class="{ chosen: idx === i }"
              :style="box(l)"
              @pointerdown="start($event, i)"
            >
              <i v-if="idx === i" class="resize"></i>
              <template v-if="idx === i && l.kind === 'poly'"
                ><i
                  v-for="(q, n) in l.points"
                  :key="n"
                  class="vertex"
                  :style="{ left: q[0] + '%', top: q[1] + '%' }"
                  @pointerdown.stop="vertex($event, q)"
                ></i
              ></template></div
          ></template>
        </div>
        <p v-if="error" class="warn" role="alert">{{ error }}</p>
        <p v-if="item?.kind === 'poly'">拖动金色顶点改变轮廓</p>
        <p>拖动右下角缩放 · 取消下方勾选可自由移动<span class="altHint">，按住 Alt 可临时关闭吸附</span></p>
        <label><input type="checkbox" v-model="snap" /> 吸附中心和边缘</label
        ><label v-if="!tile"
          ><input type="checkbox" v-model="safe" />显示 3 mm 安全线</label
        >
      </div>
      <section>
        <h3>成品尺寸</h3>
        <button v-if="error" @click="shrink">预览文字缩小一级</button>
        <template v-if="part"
          ><label
            ><input style="width: auto" type="checkbox" v-model="cut" />
            异形裁切</label
          ><small v-if="cut"
            >最底层可见多边形为裁切线。拖动顶点改变轮廓。</small
          ></template
        >
        <template v-if="!tile && !back">
          <select
            aria-label="成品预设"
            @change="
              (e) => {
                const el = e.target as HTMLSelectElement;
                if (el.value) {
                  const fmt = formats[+el.value];
                  layout.width = fmt[0];
                  layout.height = fmt[1];
                  el.value = '';
                }
              }
            "
          >
            <option value="">选择配件尺寸…</option>
            <option v-for="(f, i) in formats" :key="i" :value="i">
              {{ f[2] }} · {{ f[0] }} × {{ f[1] }}
            </option>
          </select>
          <div class="pair">
            <label
              >宽 mm<input
                type="number"
                step="0.1"
                min="25"
                max="190"
                :value="layout.width"
                @change="setSize('width', $event)"
            /></label>
            <label
              >高 mm<input
                type="number"
                step="0.1"
                min="25"
                max="277"
                :value="layout.height"
                @change="setSize('height', $event)"
            /></label></div
        ></template>
        <p v-else-if="back">
          {{ layout.width }} × {{ layout.height }} mm · 随正面
        </p>
        <p v-else>
          {{
            hex
              ? "六角 · 边长 " + span("x") / 2 + " mm，超出轮廓会裁切"
              : "方形 · 边长 " + span("x") + " mm"
          }}
        </p>
        <template v-if="item">
          <h3>{{ kinds[item.kind] }}属性</h3>
          <template v-if="item.kind === 'text'">
            <textarea aria-label="图层文字" v-model="item.text"></textarea
            ><small>变量可用 {名称}、{内容}、{价格}</small>
            <Qty v-model="item.size" :min="1" :max="30">字号 · 短边 %</Qty>
          </template>
          <label v-if="item.kind !== 'image'"
            >颜色<input type="color" v-model="item.color"
          /></label>
          <div v-if="item.kind === 'poly'" class="tools">
            <button :disabled="item.points!.length >= 32" @click="splitEdge">
              增加顶点</button
            ><button
              :disabled="item.points!.length <= 3"
              @click="item.points!.pop()"
            >
              移除末点
            </button>
          </div>
          <div class="tools">
            <button @click="mm = false" :aria-pressed="!mm">百分比</button
            ><button @click="mm = true" :aria-pressed="mm">毫米</button>
          </div>
          <div v-if="mm" class="pair">
            <label v-for="(label, k) in fields" :key="k"
              >{{ label }} · mm<input
                type="number"
                step="0.1"
                :value="metric(k)"
                @change="setMetric(k, $event)"
            /></label>
          </div>
          <div class="pair" v-else>
            <Qty v-model="item.x" :max="100 - item.w">左 %</Qty
            ><Qty v-model="item.y" :max="100 - item.h">上 %</Qty>
            <Qty
              :model-value="item.w"
              :min="1"
              :max="100"
              @update:model-value="
                (v) => {
                  item.w = v;
                  item.x = Math.min(item.x, 100 - v);
                }
              "
              >宽 %</Qty
            >
            <Qty
              :model-value="item.h"
              :min="1"
              :max="100"
              @update:model-value="
                (v) => {
                  item.h = v;
                  item.y = Math.min(item.y, 100 - v);
                }
              "
              >高 %</Qty
            >
          </div>
          <div class="tools">
            <button @click="item.x = (100 - item.w) / 2">水平居中</button
            ><button @click="item.y = (100 - item.h) / 2">垂直居中</button>
            <button @click="item.x = 0">靠左</button
            ><button @click="item.x = 100 - item.w">靠右</button>
            <button @click="item.y = 0">靠上</button
            ><button @click="item.y = 100 - item.h">靠下</button>
          </div>
        </template>
        <button v-if="existing && !part" @click="reset">
          {{ shared ? "恢复默认牌背" : back ? "恢复共用牌背" : "恢复默认排版" }}
        </button>
      </section>
    </div>
  </dialog>
</template>
<style scoped>
.safety {
  position: absolute;
  pointer-events: none;
  border: 1px dashed #d46e30;
  z-index: 2;
}
.vertex {
  position: absolute;
  width: 12px;
  height: 12px;
  border-radius: 50%;
  background: #fdc362;
  border: 1px solid #654629;
  transform: translate(-50%, -50%);
  cursor: crosshair;
  touch-action: none;
}
.tools [aria-pressed="true"] {
  background: #d6ece1;
  color: #114639;
}

.resize {
  position: absolute;
  bottom: -6px;
  right: -6px;
  width: 12px;
  height: 12px;
  background: #206551;
  border: 1px solid white;
  border-radius: 3px;
  cursor: nwse-resize;
}
.chosen {
  z-index: 1;
}
dialog {
  width: min(1140px, 96vw);
  max-width: 96vw;
  max-height: 94vh;
  padding: 0;
  border: none;
  border-radius: 16px;
  color: inherit;
}
dialog::backdrop {
  background: #13292388;
}
.line {
  padding: 12px 18px;
  border-bottom: 1px solid #dde6df;
}
h2 {
  margin: 0 auto 0 0;
  font-size: 17px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
button {
  flex: none;
  font-size: 13px;
  padding: 6px 9px;
}
.work {
  display: grid;
  grid-template-columns: clamp(180px, 21vw, 240px) minmax(0, 1fr) clamp(
      186px,
      21vw,
      245px
    );
  height: min(690px, 78vh);
}
section {
  overflow: auto;
  padding: 0 16px 20px;
}
.surface {
  background: #eaf0ec;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-direction: column;
  padding: 10px;
  overflow: auto;
  font-size: 12px;
}
.surface label {
  display: flex;
  align-items: center;
  gap: 6px;
  margin: 0;
}
.surface input {
  width: auto;
}
.paperface {
  position: relative;
  flex: none;
}
canvas {
  width: 100%;
  height: 100%;
  display: block;
}
.handle {
  position: absolute;
  cursor: move;
  touch-action: none;
}
.handle:hover,
.chosen {
  outline: 2px dashed #378b78;
  background: #59968d13;
}
.tools {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
  margin: 10px 0;
}
.stack {
  display: flex;
  flex-direction: column-reverse;
  max-height: 180px;
  overflow: auto;
  margin: 10px 0;
}
.stack button {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  text-align: left;
}
.on {
  background: #d6ece1;
}
select {
  padding: 8px;
  width: 100%;
  border: 1px solid #c2d7cf;
  border-radius: 8px;
  color: inherit;
}
.pair {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 6px;
}
.pair label {
  margin: 5px 0;
}
input[type="color"] {
  height: 34px;
  padding: 3px;
}
textarea {
  height: 64px;
}
@media (any-pointer: coarse) {
  .resize::after,
  .vertex::after {
    content: "";
    position: absolute;
    inset: -9px;
    border-radius: 50%;
    touch-action: none;
  }
  .resize {
    width: 16px;
    height: 16px;
    right: -8px;
    bottom: -8px;
  }
  .vertex {
    width: 16px;
    height: 16px;
  }
}
</style>
