<script setup lang="ts">
import { computed, ref, onMounted, onUnmounted, shallowRef, watch } from "vue";
import type { Draft, Piece } from "./model";
import { frames, visiblePieces } from "./stage";
import { direction } from "./flow";
import { resolved, roles } from "./model";
const props = defineProps<{
  d: Draft;
  focus: boolean;
  selected: Piece | undefined;
}>();
const emit = defineEmits<{
  focused: [];
  prototype: [];
  select: [p: Piece];
  add: [x: number, y: number];
  connect: [a: string, b: string];
}>();
const x = ref(0),
  y = ref(0),
  z = ref(1),
  link = ref(""),
  surface = ref<HTMLElement>();
const width = ref(0),
  height = ref(0);
let observer: ResizeObserver;
onMounted(() => {
  observer = new ResizeObserver(([e]) => {
    width.value = e.contentRect.width;
    height.value = e.contentRect.height;
  });
  width.value = surface.value!.clientWidth;
  height.value = surface.value!.clientHeight;
  observer.observe(surface.value!);
  if (!props.focus && zones.value.length) fit();
  if (props.focus) {
    center();
    emit("focused");
  }
});
watch(
  () => props.focus,
  (active) => {
    if (active) {
      center();
      emit("focused");
    }
  },
);
onUnmounted(() => observer.disconnect());
// Cache plain geometry so panning does not traverse reactive documents.
const shown = computed(() => visiblePieces(props.d));
const zones = computed(() => frames(shown.value));
const bounds = computed(() => shown.value.map((p) => ({ p, x: p.x, y: p.y })));
const region = computed(() => ({
  left: (-x.value - 300) / z.value,
  top: (-y.value - 200) / z.value,
  right: (width.value - x.value + 300) / z.value,
  bottom: (height.value - y.value + 200) / z.value,
}));
const visible = computed(() => {
  const r = region.value;
  return bounds.value
    .filter(
      (b) =>
        b.x + 220 > r.left &&
        b.x < r.right &&
        b.y + 148 > r.top &&
        b.y < r.bottom,
    )
    .map((b) => b.p);
});
const byId = computed(() => new Map(shown.value.map((p) => [p.id, p])));
const segments = computed(() =>
  props.d.links.flatMap(([s, t]) => {
    const a = byId.value.get(s),
      b = byId.value.get(t);
    if (!a || !b) return [];
    return [
      {
        a,
        b,
        dir: direction(a, b),
        l: Math.min(a.x, b.x),
        r: Math.max(a.x, b.x) + 220,
        t: Math.min(a.y, b.y),
        bott: Math.max(a.y, b.y) + 148,
      },
    ];
  }),
);
const edges = computed(() => {
  const r = region.value;
  return segments.value.filter(
    (s) => s.r > r.left && s.l < r.right && s.bott > r.top && s.t < r.bottom,
  );
});
watch(byId, (map) => {
  if (!map.has(link.value)) link.value = "";
});
const preview = shallowRef<{ p: Piece; x: number; y: number }>();
function pos(p: Piece) {
  return preview.value?.p === p ? preview.value : p;
}
function arrow(a: Piece, b: Piece) {
  const s = pos(a),
    t = pos(b);
  return [
    s.x + 110,
    s.y + 74,
    (s.x + t.x) / 2 + 110,
    (s.y + t.y) / 2 + 74,
    t.x + 110,
    t.y + 74,
  ].join(" ");
}
function finish() {
  const v = preview.value;
  if (v) {
    v.p.x = v.x;
    v.p.y = v.y;
  }
  preview.value = undefined;
  drag = undefined;
}
onUnmounted(finish);
let drag: { x: number; y: number; p?: Piece } | undefined;
function start(e: PointerEvent, p?: Piece) {
  if (e.button !== 0 || drag) return;
  if (p) {
    emit("select", p);
    if (link.value) {
      if (link.value !== p.id) emit("connect", link.value, p.id);
      link.value = "";
      return;
    }
  }
  surface.value?.setPointerCapture(e.pointerId);
  drag = { x: e.clientX, y: e.clientY, p };
}
function move(e: PointerEvent) {
  if (!drag) return;
  const dx = e.clientX - drag.x,
    dy = e.clientY - drag.y;
  if (drag.p) {
    // Commit one document mutation per gesture, independent of pointer frequency.
    const v = pos(drag.p);
    preview.value = { p: drag.p, x: v.x + dx / z.value, y: v.y + dy / z.value };
  } else {
    x.value += dx;
    y.value += dy;
  }
  drag.x = e.clientX;
  drag.y = e.clientY;
}
function zoom(e: WheelEvent) {
  const rect = surface.value!.getBoundingClientRect(),
    mx = e.clientX - rect.left,
    my = e.clientY - rect.top;
  const k = Math.max(0.2, Math.min(3, z.value * Math.exp(-e.deltaY * 0.001)));
  x.value = mx - ((mx - x.value) * k) / z.value;
  y.value = my - ((my - y.value) * k) / z.value;
  z.value = k;
}
function fit() {
  if (!bounds.value.length) return;
  let l = Infinity,
    t = Infinity,
    r = -Infinity,
    b = -Infinity;
  for (const p of bounds.value) {
    l = Math.min(l, p.x - 24);
    t = Math.min(t, p.y - 48);
    r = Math.max(r, p.x + 244);
    b = Math.max(b, p.y + 172);
  }
  const w = surface.value!.clientWidth,
    h = surface.value!.clientHeight - 68;
  z.value = Math.max(0.2, Math.min(1, w / (r - l), h / (b - t)));
  x.value = (w - (l + r) * z.value) / 2;
  y.value = (h - (t + b) * z.value) / 2;
}
const visibleZones = computed(() => {
  const r = region.value;
  return zones.value.filter(
    (a) =>
      a.right > r.left && a.x < r.right && a.bottom > r.top && a.y < r.bottom,
  );
});
function center() {
  const p = props.selected;
  z.value = 1;
  x.value = p ? (surface.value!.clientWidth - 220) / 2 - p.x : 0;
  y.value = p ? (surface.value!.clientHeight - 148) / 2 - p.y : 0;
}
</script>
<template>
  <div
    class="plane"
    ref="surface"
    @wheel.prevent="zoom"
    @pointerdown="start($event)"
    @pointermove="move"
    @pointerup="finish"
    @lostpointercapture="finish"
    @pointercancel="finish"
    @dblclick.self="
      emit('add', ($event.offsetX - x) / z, ($event.offsetY - y) / z)
    "
    :style="{
      backgroundPosition: x + 'px ' + y + 'px',
      backgroundSize: 22 * z + 'px ' + 22 * z + 'px',
    }"
  >
    <div
      class="world"
      :style="{
        transform: 'translate(' + x + 'px,' + y + 'px) scale(' + z + ')',
      }"
    >
      <div
        v-for="a in visibleZones"
        :key="a.name"
        class="zone"
        :style="{
          left: a.x + 'px',
          top: a.y + 'px',
          width: a.right - a.x + 'px',
          height: a.bottom - a.y + 'px',
        }"
      >
        {{ a.name }}
      </div>
      <svg width="1" height="1" style="overflow: visible; pointer-events: none">
        <defs>
          <marker
            id="flow"
            markerWidth="6"
            markerHeight="6"
            refX="3"
            refY="3"
            orient="auto"
          >
            <path fill="#186654" d="M0 0L6 3L0 6Z" />
          </marker>
        </defs>
        <g v-for="({ a, b, dir }, i) in edges" :key="i">
          <polyline
            v-if="dir"
            :points="arrow(dir === 1 ? a : b, dir === 1 ? b : a)"
            fill="none"
            stroke="#186654"
            stroke-width="3"
            marker-mid="url(#flow)"
          />
          <line
            v-else
            :x1="pos(a).x + 110"
            :y1="pos(a).y + 70"
            :x2="pos(b).x + 110"
            :y2="pos(b).y + 70"
            stroke="#7b998b"
            stroke-width="3"
          />
        </g>
      </svg>
      <button
        v-for="p in visible"
        :key="p.id"
        class="memo"
        :class="{ active: selected === p, isCard: p.kind === 'card' }"
        :style="{ left: pos(p).x + 'px', top: pos(p).y + 'px' }"
        @pointerdown.stop="start($event, p)"
        @click.prevent="emit('select', p)"
      >
        <small v-if="p.flow" class="role"
          >{{ roles[p.flow.role] }} · {{ p.flow.amount ?? "待填写" }}</small
        ><small v-else>{{ p.kind === "card" ? "▤　卡牌" : "✦　便签" }}</small
        ><b>{{ p.title || "未命名" }}</b
        ><span>{{ resolved(d, p) }}</span>
      </button>
    </div>
    <div class="floating" @pointerdown.stop>
      <button @click="fit">全览</button
      ><button @click="center">{{ Math.round(z * 100) }}% · 定位</button
      ><button
        @click="
          emit(
            'add',
            (surface!.clientWidth / 2 - 110 - x) / z,
            (surface!.clientHeight / 2 - 75 - y) / z,
          )
        "
      >
        ＋ 便签</button
      ><button :disabled="!selected" @click="link = link ? '' : selected!.id">
        {{ link ? "点选目标 · 再按取消" : "连线 / 取消连线" }}
      </button>
      <button
        class="primary"
        :disabled="!d.items.some((p) => p.kind === 'note')"
        @click="emit('prototype')"
      >
        快速原型
      </button>
    </div>
  </div>
</template>
<style scoped>
.zone {
  position: absolute;
  pointer-events: none;
  border: 1px dashed #83a694;
  border-radius: 18px;
  padding: 8px 16px;
  color: #436c5c;
  background: #cee1dc44;
  white-space: nowrap;
  text-overflow: ellipsis;
  overflow: hidden;
  font-weight: 600;
}
</style>
