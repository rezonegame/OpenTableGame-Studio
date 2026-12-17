<script setup lang="ts">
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
import type { Draft } from "./model";
import { draw } from "./draw";
import Qty from "./Qty.vue";
const props = defineProps<{ d: Draft; target: Target }>();
const emit = defineEmits<{ close: [] }>();
const copy = (l: Layout): Layout => JSON.parse(JSON.stringify(l));
const layout = ref(copy(props.target.layout ?? initialLayout()));
const tile = "shape" in props.target,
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
  if (e.button !== 0) return;
  idx.value = i;
  const el = e.currentTarget as HTMLElement,
    rect = el.parentElement!.getBoundingClientRect();
  const p = item.value,
    { x, y, w, h } = p,
    resize = (e.target as HTMLElement).classList.contains("resize");
  el.setPointerCapture(e.pointerId);
  el.onpointermove = (ev) => {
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
  };
  el.onlostpointercapture = () => {
    el.onpointermove = null;
  };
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
function save() {
  for (const l of layers.value)
    if (l.kind === "image" && local[l.text]) {
      props.d.media ??= {};
      props.d.media[l.text] = local[l.text];
    }
  props.target.layout = copy(layout.value);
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
  if (confirm("恢复原始排版并关闭编辑器？")) {
    delete props.target.layout;
    emit("close");
  }
}
</script>
<template>
  <dialog ref="modal" @cancel="emit('close')">
    <div class="line">
      <h2>视觉排版 · {{ target.title || "未命名" }}</h2>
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
        <h3>图层</h3>
        <div class="tools">
          <button :disabled="layers.length >= 64" @click="add('text', '文字')">
            ＋ 文字</button
          ><button :disabled="layers.length >= 64" @click="add('box')">
            ＋ 矩形</button
          ><button :disabled="layers.length >= 64" @click="add('disc')">
            ＋ 椭圆</button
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
          <template v-for="(l, i) in layers" :key="i"
            ><div
              v-if="!l.hidden"
              class="handle"
              :class="{ chosen: idx === i }"
              :style="box(l)"
              @pointerdown="start($event, i)"
            >
              <i v-if="idx === i" class="resize"></i></div
          ></template>
        </div>
        <p v-if="error" class="warn" role="alert">{{ error }}</p>
        <p>拖动右下角缩放 · 按住 Alt 暂停吸附</p>
        <label><input type="checkbox" v-model="snap" /> 吸附中心和边缘</label>
      </div>
      <section>
        <h3>成品尺寸</h3>
        <div class="pair" v-if="!tile">
          <Qty v-model="layout.width" :min="25" :max="190">宽 mm</Qty
          ><Qty v-model="layout.height" :min="25" :max="277">高 mm</Qty>
        </div>
        <p v-else>
          {{ hex ? "六角 · 边长 20 mm，超出轮廓会裁切" : "方形 · 40 × 40 mm" }}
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
          <div class="pair">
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
            <button @click="item.x = Math.round((100 - item.w) / 2)">
              水平居中</button
            ><button @click="item.y = Math.round((100 - item.h) / 2)">
              垂直居中
            </button>
          </div>
        </template>
        <button v-if="target.layout" @click="reset">恢复默认排版</button>
      </section>
    </div>
  </dialog>
</template>
<style scoped>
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
</style>
