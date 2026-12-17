<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { inks, maxPoints, maxStrokes, type Stroke } from "./network";
import type { Draft } from "./model";
const props = defineProps<{
  d: Draft;
  x: number;
  y: number;
  z: number;
  region: { left: number; right: number; top: number; bottom: number };
}>();
const mode = ref<"pen" | "erase" | "pan">("pan");
const color = ref(inks[0]),
  size = ref(4),
  show = ref(true),
  expanded = ref(false);
const preview = ref<SVGPolylineElement>(),
  message = ref("");
let pending: Stroke | undefined,
  id = -1;
const cache = new WeakMap<
  Stroke,
  { minX: number; minY: number; maxX: number; maxY: number; path: string }
>();
function geometry(s: Stroke) {
  const known = cache.get(s);
  if (known) return known;
  let minX = Infinity,
    minY = Infinity,
    maxX = -Infinity,
    maxY = -Infinity;
  for (const [x, y] of s.points) {
    minX = Math.min(x, minX);
    minY = Math.min(y, minY);
    maxX = Math.max(x, maxX);
    maxY = Math.max(y, maxY);
  }
  const g = { minX, minY, maxX, maxY, path: s.points.join(" ") };
  cache.set(s, g);
  return g;
}
const visible = computed(() => {
  const r = props.region;
  return show.value
    ? (props.d.ink ?? []).flatMap((s, i) => {
        const g = geometry(s);
        return g.minX > r.right ||
          g.minY > r.bottom ||
          g.maxX < r.left ||
          g.maxY < r.top
          ? []
          : [{ s, i, path: g.path }];
      })
    : [];
});
function cancel() {
  pending = undefined;
  id = -1;
  preview.value?.removeAttribute("points");
}
watch(() => props.d, cancel);
function point(e: PointerEvent): [number, number] {
  const rect = (e.currentTarget as SVGSVGElement).getBoundingClientRect();
  return [
    Math.round(((e.clientX - rect.left - props.x) * 10) / props.z) / 10,
    Math.round(((e.clientY - rect.top - props.y) * 10) / props.z) / 10,
  ];
}
function start(e: PointerEvent) {
  if (mode.value !== "pen" || e.button !== 0 || pending) return;
  if ((props.d.ink?.length ?? 0) >= maxStrokes) {
    message.value = "笔迹已满，请擦除部分线条";
    return;
  }
  id = e.pointerId;
  (e.currentTarget as SVGSVGElement).setPointerCapture(id);
  pending = { points: [point(e)], color: color.value, size: size.value };
}
function move(e: PointerEvent) {
  if (!pending || e.pointerId !== id) return;
  const p = point(e),
    a = pending.points.at(-1)!;
  if (Math.hypot(a[0] - p[0], a[1] - p[1]) * props.z < 1.6) return;
  if (pending.points.length >= maxPoints) {
    message.value = "单笔已达上限，请松开后续画";
    return;
  }
  pending.points.push(p);
  const el = preview.value!;
  let q = el.ownerSVGElement!.createSVGPoint();
  if (el.points.length === 0) {
    q.x = a[0];
    q.y = a[1];
    el.points.appendItem(q);
    q = el.ownerSVGElement!.createSVGPoint();
  }
  q.x = p[0];
  q.y = p[1];
  el.points.appendItem(q);
}
function finish(e: PointerEvent) {
  if (!pending || id !== e.pointerId) return;
  move(e);
  const a = pending.points[0];
  if (pending.points.length === 1) pending.points.push([a[0] + 0.1, a[1]]);
  if (pending.points.some((q) => q.some((n) => Math.abs(n) > 1e8)))
    message.value = "超出绘制区域";
  else {
    props.d.ink ??= [];
    props.d.ink.push(pending);
  }
  cancel();
}
function tool(v: typeof mode.value) {
  mode.value = v;
  show.value = true;
  message.value = "";
  cancel();
}
function toggle() {
  expanded.value = !expanded.value;
  tool(expanded.value ? "pen" : "pan");
}
</script>
<template>
  <svg
    class="ink"
    :class="{ pen: mode === 'pen', erase: mode === 'erase' }"
    @pointerdown.stop="start"
    @pointermove.stop="move"
    @pointerup.stop="finish"
    @pointercancel.stop="cancel"
    @lostpointercapture.stop="cancel"
    @dblclick.stop
  >
    <g
      :transform="'translate(' + x + ' ' + y + ') scale(' + z + ')'"
      fill="none"
      stroke-linecap="round"
      stroke-linejoin="round"
    >
      <polyline
        v-for="{ s, i, path } in visible"
        :key="i"
        :points="path"
        :stroke="s.color"
        :stroke-width="s.size"
        @pointerdown="mode === 'erase' && d.ink?.splice(i, 1)"
      />
      <polyline
        v-if="mode === 'pen'"
        ref="preview"
        :stroke="color"
        :stroke-width="size"
      />
    </g>
  </svg>
  <div class="pens" @pointerdown.stop @dblclick.stop>
    <button :aria-pressed="expanded" @click="toggle">
      {{ expanded ? "结束手绘" : "手绘" }}
    </button>
    <template v-if="expanded">
      <button
        title="移动画板"
        :aria-pressed="mode === 'pan'"
        @click="tool('pan')"
      >
        平移
      </button>
      <button
        v-for="(c, i) in inks"
        :key="c"
        class="swatch"
        :aria-pressed="mode === 'pen' && color === c"
        :aria-label="['松绿笔', '砖红笔', '紫色笔', '墨色笔'][i]"
        @click="
          tool('pen');
          color = c;
        "
      >
        <i :style="{ background: c }" />
      </button>
      <select aria-label="笔触粗细" v-model.number="size" @change="tool('pen')">
        <option :value="2">细</option>
        <option :value="4">中</option>
        <option :value="8">粗</option>
      </select>
      <button @click="tool('erase')" :aria-pressed="mode === 'erase'">
        整笔擦除
      </button>
      <small v-if="message">{{ message }}</small>
    </template>
    <button
      v-if="d.ink?.length"
      @click="
        mode = 'pan';
        show = !show;
        cancel();
      "
    >
      {{ show ? "隐藏笔迹" : "显示笔迹" }}
    </button>
  </div>
</template>
<style scoped>
.ink {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  pointer-events: none;
}
.pen,
.erase {
  pointer-events: auto;
  cursor: crosshair;
  touch-action: none;
}
.erase polyline {
  cursor: pointer;
  pointer-events: visibleStroke;
}
.erase polyline:hover {
  stroke: #e47336;
  stroke-width: 10;
}
.pens {
  position: absolute;
  left: 10px;
  top: 10px;
  display: flex;
  flex-wrap: wrap;
  gap: 3px;
  align-items: center;
  background: white;
  border-radius: 11px;
  padding: 4px;
  max-width: calc(100% - 20px);
  box-shadow: 0 2px 10px #28453614;
}
.pens button,
.pens select {
  padding: 5px 7px;
  border: 0;
  font-size: 12px;
  width: auto;
  color: #23453c;
}
.pens button[aria-pressed="true"] {
  background: #d6eee3;
}
.swatch i {
  display: block;
  border-radius: 50%;
  width: 14px;
  height: 14px;
}
.swatch[aria-pressed="true"] i {
  outline: 1px solid currentColor;
  outline-offset: 2px;
}
</style>
