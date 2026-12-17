<script setup lang="ts">
import { computed, ref } from "vue";
import type { Draft, Piece } from "./model";
import { resolved } from "./model";
const props = defineProps<{ d: Draft; selected: Piece | undefined }>();
const emit = defineEmits<{
  select: [p: Piece];
  add: [x: number, y: number];
  connect: [a: string, b: string];
}>();
const x = ref(0),
  y = ref(0),
  z = ref(1),
  link = ref(""),
  surface = ref<HTMLElement>();
const byId = computed(() => new Map(props.d.items.map((p) => [p.id, p])));
const edges = computed(() =>
  props.d.links.map(([a, b]) => [byId.value.get(a)!, byId.value.get(b)!]),
);
let drag: { x: number; y: number; p?: Piece } | undefined;
function start(e: PointerEvent, p?: Piece) {
  if (e.button !== 0) return;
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
    drag.p.x += dx / z.value;
    drag.p.y += dy / z.value;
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
    @pointerup="drag = undefined"
    @pointercancel="drag = undefined"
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
      <svg width="1" height="1" style="overflow: visible; pointer-events: none">
        <line
          v-for="([a, b], i) in edges"
          :key="i"
          :x1="a.x + 110"
          :y1="a.y + 70"
          :x2="b.x + 110"
          :y2="b.y + 70"
          stroke="#7b998b"
          stroke-width="3"
        />
      </svg>
      <button
        v-for="p in d.items"
        :key="p.id"
        class="memo"
        :class="{ active: selected === p, isCard: p.kind === 'card' }"
        :style="{ left: p.x + 'px', top: p.y + 'px' }"
        @pointerdown.stop="start($event, p)"
        @click.prevent="emit('select', p)"
      >
        <small>{{ p.kind === "card" ? "▤　卡牌" : "✦　便签" }}</small
        ><b>{{ p.title || "未命名" }}</b
        ><span>{{ resolved(d, p) }}</span>
      </button>
    </div>
    <div class="floating" @pointerdown.stop>
      <button @click="center">{{ Math.round(z * 100) }}% · 定位</button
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
    </div>
  </div>
</template>
