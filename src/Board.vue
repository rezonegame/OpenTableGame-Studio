<script lang="ts">
const views = new Map<string, number[]>();
</script>
<script setup lang="ts">
import { computed, ref, onMounted, onUnmounted, shallowRef, watch } from "vue";
import type { Draft, Piece } from "./model";
import { frames, visiblePieces } from "./stage";
import { amountOf } from "./variables";
import Ink from "./Ink.vue";
import NoteEditor from "./NoteEditor.vue";
import { connected } from "./network";
import { direction } from "./flow";
import { resolved, roles } from "./model";
const props = defineProps<{
  d: Draft;
  focus: boolean;
  autofocus?: boolean;
  selected: Piece | undefined;
}>();
const emit = defineEmits<{
  focused: [];
  started: [];
  convert: [p: Piece];
  inspect: [index: number];
  hover: [n: number];
  transfer: [ids: string[], n: number];
  prototype: [ids: string[]];
  select: [p: Piece];
  add: [x: number, y: number, exact?: boolean];
  connect: [a: string, b: string];
}>();
const x = ref(0),
  y = ref(0),
  z = ref(1),
  link = ref(""),
  surface = ref<HTMLElement>();
const width = ref(0),
  height = ref(0);
onUnmounted(() => views.set(props.d.id, [x.value, y.value, z.value]));
let observer: ResizeObserver;
onMounted(() => {
  observer = new ResizeObserver(([e]) => {
    width.value = e.contentRect.width;
    height.value = e.contentRect.height;
  });
  width.value = surface.value!.clientWidth;
  height.value = surface.value!.clientHeight;
  observer.observe(surface.value!);
  if (props.autofocus) {
    center();
    if (props.selected?.kind === "note") edit(props.selected, "title");
    if (props.focus) emit("focused");
    emit("started");
    return;
  }
  const view = views.get(props.d.id);
  if (view && !props.focus) {
    [x.value, y.value, z.value] = view;
    return;
  }
  if (
    !props.focus &&
    (zones.value.length || props.d.ink?.length || props.d.routes?.length)
  )
    fit();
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
const transfers = computed(
  () => new Map(props.d.routes?.map((r) => [connected(r.from, r.to), r])),
);
const segments = computed(() =>
  props.d.links.flatMap(([s, t]) => {
    const a = byId.value.get(s),
      b = byId.value.get(t);
    if (!a || !b) return [];
    const route = transfers.value.size
      ? transfers.value.get(connected(s, t))
      : undefined;
    return [
      {
        a,
        b,
        route,
        dir: route ? (route.from === s ? 1 : -1) : direction(a, b),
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
const multi = ref(new Set<string>());
const group = computed(() =>
  [...multi.value]
    .map((id) => byId.value.get(id))
    .filter((p): p is Piece => !!p),
);
watch(byId, (m) => {
  multi.value = new Set([...multi.value].filter((id) => m.has(id)));
});
function arrange(horizontal: boolean) {
  const ps = [...group.value].sort((a, b) =>
    horizontal ? a.x - b.x : a.y - b.y,
  );
  const left = Math.min(...ps.map((p) => p.x)),
    top = Math.min(...ps.map((p) => p.y));
  ps.forEach((p, i) => {
    p.x = left + (horizontal ? 260 * i : 0);
    p.y = top + (horizontal ? 0 : 185 * i);
  });
}
function cloneGroup() {
  const d = props.d,
    ids = new Map<string, string>();
  const copies = group.value.map((p) => {
    const n: Piece = JSON.parse(JSON.stringify(p));
    n.id = crypto.randomUUID();
    ids.set(p.id, n.id);
    n.x += 42;
    n.y += 42;
    return n;
  });
  d.items.push(...copies);
  for (const [a, b] of [...d.links])
    if (ids.has(a) && ids.has(b)) d.links.push([ids.get(a)!, ids.get(b)!]);
  for (const r of [...(d.routes ?? [])])
    if (ids.has(r.from) && ids.has(r.to))
      d.routes!.push({ ...r, from: ids.get(r.from)!, to: ids.get(r.to)! });
  multi.value = new Set(ids.values());
  if (copies[0]) emit("select", copies[0]);
}
function grid() {
  const ps = group.value,
    columns = Math.ceil(Math.sqrt(ps.length)),
    left = Math.min(...ps.map((p) => p.x)),
    top = Math.min(...ps.map((p) => p.y));
  ps.forEach((p, i) => {
    p.x = left + (i % columns) * 260;
    p.y = top + Math.floor(i / columns) * 185;
  });
}
function organize(key: "area" | "layer") {
  const name = prompt(
    key === "area"
      ? "输入区域名称，留空移出区域"
      : "输入图层名称，留空回到默认图层",
  );
  if (name === null) return;
  for (const p of group.value) p[key] = name.trim();
  const s = props.d.stage;
  if (key === "layer" && s)
    s.hidden = s.hidden.filter((n) => n !== name.trim());
}
const preview = shallowRef<{ p: Piece; x: number; y: number }>();
function pos(p: Piece) {
  const v = preview.value;
  if (!v) return p;
  if (v.p === p) return v;
  return multi.value.has(p.id)
    ? { x: p.x + v.x - v.p.x, y: p.y + v.y - v.p.y }
    : p;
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
let hovered = -1;
function destination(e: PointerEvent) {
  const node = document
    .elementFromPoint(e.clientX, e.clientY)
    ?.closest<HTMLElement>("[data-transfer]");
  return Number(node?.dataset.transfer ?? -1);
}
function hover(n: number) {
  if (n !== hovered) {
    hovered = n;
    emit("hover", n);
  }
}
const fingers = new Map<number, { x: number; y: number }>();
const selecting = ref(false);
function span() {
  const [a, b] = fingers.values();
  const rect = surface.value!.getBoundingClientRect();
  return {
    x: (a.x + b.x) / 2 - rect.left,
    y: (a.y + b.y) / 2 - rect.top,
    length: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)),
  };
}
type Field = "title" | "text";
const editing = shallowRef<{ note: Piece; field: Field }>();
watch(
  () => props.selected,
  (p) => {
    if (p !== editing.value?.note) editing.value = undefined;
  },
);
const editScale = computed(() => Math.max(1, 1 / z.value));
function edit(note: Piece, field: Field) {
  if (note.kind !== "note" || link.value || selecting.value || multi.value.size)
    return;
  const scale = z.value * editScale.value;
  const left = note.x * z.value + x.value,
    top = note.y * z.value + y.value;
  // Keep the editor reachable near an edge and inside the available drawing surface.
  x.value += Math.max(9, Math.min(left, width.value - 220 * scale - 9)) - left;
  y.value += Math.max(9, Math.min(top, height.value - 164 * scale - 9)) - top;
  editing.value = { note, field };
}
function createNote(cx?: number, cy?: number) {
  multi.value.clear();
  selecting.value = false;
  link.value = "";
  const rect = surface.value!.getBoundingClientRect();
  const exact = cx !== undefined && cy !== undefined;
  const px = exact ? cx - rect.left : rect.width / 2,
    py = exact ? cy - rect.top : rect.height / 2;
  emit(
    "add",
    (px - x.value) / z.value - 110,
    (py - y.value) / z.value - 74,
    exact,
  );
  const p = props.d.items.at(-1);
  if (p) edit(p, "title");
}
let blankRelease = false;
let tap: { x: number; y: number; at: number } | undefined;
function doubleClick(e: MouseEvent) {
  if (
    blankRelease &&
    (e.target === surface.value ||
      (e.target as Element).classList.contains("world"))
  ) {
    blankRelease = false;
    createNote(e.clientX, e.clientY);
  }
}
// Share the floating action's preview. A long press must win *before* a drag
// starts. Pinch, movement beyond the normal drag threshold, or release cancels it.
let hold: number | undefined;
function clearHold() {
  if (hold !== undefined) window.clearTimeout(hold);
  hold = undefined;
}
function requestConversion(p: Piece) {
  if (
    p.kind !== "note" || link.value || selecting.value || group.value.length ||
    byId.value.get(p.id) !== p || document.querySelector("dialog[open]")
  ) return;
  editing.value = undefined;
  emit("select", p);
  emit("convert", p);
}
function noteMenu(event: MouseEvent, p: Piece) {
  if (p.kind !== "note" || (event.target as Element).closest("input,textarea,select")) return;
  event.preventDefault();
  // Touch browsers may also dispatch a contextmenu before pointerup.
  if (drag || fingers.size || (event as PointerEvent).pointerType === "touch") return;
  requestConversion(p);
}
function noteKey(event: KeyboardEvent, p: Piece) {
  if (event.isComposing || p.kind !== "note") return;
  if (!(event.altKey && event.key === "Enter") && !(event.shiftKey && event.key === "F10")) return;
  event.preventDefault();
  if (!event.repeat && !drag && !fingers.size) requestConversion(p);
}
function cancelGesture() {
  clearHold();
  fingers.clear();
  tap = undefined;
  blankRelease = false;
  hover(-1);
  preview.value = undefined;
  drag = undefined;
}
onMounted(() => window.addEventListener("blur", cancelGesture));
onUnmounted(() => {
  window.removeEventListener("blur", cancelGesture);
  cancelGesture();
});
function finish(e: PointerEvent) {
  if (e.type === "lostpointercapture" && e.target !== surface.value) return;
  if (fingers.delete(e.pointerId) && fingers.size) {
    // Wait for both fingers to lift before starting another drag.
    return;
  }
  if (!drag || drag.id !== e.pointerId) return;
  if (e.type !== "pointerup") return cancelGesture();
  clearHold();
  if (drag.pending) {
    if (drag.p && drag.field) edit(drag.p, drag.field);
    if (drag.blank) {
      if (e.pointerType === "touch") {
        const prev = tap;
        if (
          prev &&
          e.timeStamp - prev.at < 350 &&
          Math.hypot(e.clientX - prev.x, e.clientY - prev.y) < 22
        ) {
          tap = undefined;
          createNote(e.clientX, e.clientY);
        } else tap = { x: e.clientX, y: e.clientY, at: e.timeStamp };
      } else blankRelease = true;
    }
  }
  const dest = !drag.pending && drag.p ? destination(e) : -1;
  hover(-1);
  if (dest >= 0 && drag.p) {
    const ids = (group.value.length ? group.value : [drag.p]).map((p) => p.id);
    preview.value = undefined;
    drag = undefined;
    emit("transfer", ids, dest);
    return;
  }
  const v = preview.value;
  if (v) {
    for (const p of group.value)
      if (p !== v.p) {
        p.x += v.x - v.p.x;
        p.y += v.y - v.p.y;
      }
    v.p.x = v.x;
    v.p.y = v.y;
  }
  preview.value = undefined;
  drag = undefined;
}
let drag:
  | {
      id: number;
      pending: boolean;
      x: number;
      y: number;
      p?: Piece;
      field?: Field;
      blank: boolean;
    }
  | undefined;
function start(e: PointerEvent, p?: Piece) {
  blankRelease = false;
  clearHold();
  if (e.button !== 0) return;
  // Touch can synthesize a mouse press on the newly mounted editor.
  if (e.pointerType === "touch") e.preventDefault();
  const blank =
    !p &&
    !multi.value.size &&
    !selecting.value &&
    !link.value &&
    !e.ctrlKey &&
    !e.shiftKey &&
    !e.metaKey &&
    !e.altKey;
  if (!blank || e.pointerType !== "touch" || fingers.size) tap = undefined;
  editing.value = undefined;
  if (e.pointerType === "touch") {
    if (fingers.size >= 2 || (drag && !fingers.size)) return;
    if (fingers.size || (!link.value && !selecting.value)) {
      fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      surface.value?.setPointerCapture(e.pointerId);
      if (fingers.size === 2) {
        preview.value = undefined;
        drag = undefined;
        hover(-1);
        return;
      }
    }
  } else if (drag || fingers.size) return;
  if (!p) {
    multi.value.clear();
    selecting.value = false;
  }
  if (p) {
    if (
      !link.value &&
      (selecting.value || e.shiftKey || e.ctrlKey || e.metaKey)
    ) {
      if (!multi.value.size && props.selected)
        multi.value.add(props.selected.id);
      if (multi.value.has(p.id)) multi.value.delete(p.id);
      else multi.value.add(p.id);
      const last = group.value.at(-1);
      if (last) emit("select", last);
      if (multi.value.size < 2) multi.value.clear();
      return;
    }
    if (!multi.value.has(p.id) || link.value) multi.value.clear();
    emit("select", p);
    if (link.value) {
      if (link.value !== p.id) emit("connect", link.value, p.id);
      link.value = "";
      return;
    }
  }
  surface.value?.setPointerCapture(e.pointerId);
  drag = {
    id: e.pointerId,
    pending: true,
    blank,
    field:
      p?.kind === "note"
        ? ((e.target as HTMLElement).dataset.field as Field | undefined)
        : undefined,
    x: e.clientX,
    y: e.clientY,
    p,
  };
  if (e.pointerType === "touch" && p?.kind === "note" && !multi.value.size) {
    hold = window.setTimeout(() => {
      hold = undefined;
      if (!drag?.pending || drag.p !== p || fingers.size !== 1) return;
      drag = undefined;
      requestConversion(p);
    }, 550);
  }
}
function move(e: PointerEvent) {
  if (fingers.has(e.pointerId)) {
    const before = fingers.size === 2 ? span() : undefined;
    fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (before) {
      const next = span(),
        k = Math.min(3, Math.max(0.2, (z.value * next.length) / before.length));
      x.value = next.x - ((before.x - x.value) * k) / z.value;
      y.value = next.y - ((before.y - y.value) * k) / z.value;
      z.value = k;
      return;
    }
  }
  if (!drag || drag.id !== e.pointerId) return;
  if (
    drag.pending &&
    Math.hypot(e.clientX - drag.x, e.clientY - drag.y) <
      (e.pointerType === "touch" ? 6 : 3)
  )
    return;
  tap = undefined;
  clearHold();
  drag.pending = false;
  const dx = e.clientX - drag.x,
    dy = e.clientY - drag.y;
  if (drag.p) {
    hover(destination(e));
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
  scaleAt(Math.exp(-e.deltaY * 0.001),mx,my);
}
function scaleAt(factor:number,mx=width.value/2,my=height.value/2){
  const k = Math.max(0.2, Math.min(3, z.value * factor));
  x.value = mx - ((mx - x.value) * k) / z.value;
  y.value = my - ((my - y.value) * k) / z.value;
  z.value = k;
}
function fit() {
  if (!bounds.value.length && !props.d.ink?.length) return;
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
  for (const stroke of props.d.ink ?? [])
    for (const [u, v] of stroke.points) {
      l = Math.min(l, u - 20);
      t = Math.min(t, v - 48);
      r = Math.max(r, u + 20);
      b = Math.max(b, v + 20);
    }
  const w = surface.value!.clientWidth,
    h = surface.value!.clientHeight;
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
const finder=ref<HTMLDialogElement>();
const search=ref("");
const hits=computed(()=>{
  const term=search.value.trim().toLowerCase();
  return shown.value.filter(p=>!term || (p.title+" "+p.text).toLowerCase().includes(term));
});
function find(){
  search.value="";
  finder.value?.showModal();
  finder.value?.querySelector("input")?.focus();
}
function jump(p:Piece){
  finder.value?.close();
  selecting.value=false;
  link.value="";
  multi.value.clear();
  emit("select",p);
  locate(p);
}
function center(){locate(props.selected)}
function locate(p?:Piece) {
  z.value = 1;
  x.value = p ? (surface.value!.clientWidth - 220) / 2 - p.x : 0;
  y.value = p ? (surface.value!.clientHeight - 148) / 2 - p.y : 0;
}
</script>
<template>
  <div class="boardEditor">
  <div
    class="plane"
    ref="surface"
    @wheel.prevent="zoom"
    @pointerdown="start($event)"
    @pointermove="move"
    @pointerup="finish"
    @lostpointercapture="finish"
    @pointercancel="finish"
    @dblclick="doubleClick"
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
          <marker
            id="routeArrow"
            markerWidth="7"
            markerHeight="7"
            refX="3"
            refY="3"
            orient="auto"
          >
            <path fill="#a64e24" d="M0 0L6 3L0 6Z" />
          </marker>
        </defs>
        <g v-for="({ a, b, dir, route }, i) in edges" :key="i">
          <polyline
            v-if="dir"
            :points="arrow(dir === 1 ? a : b, dir === 1 ? b : a)"
            fill="none"
            :stroke="route ? '#a64e24' : '#186654'"
            :stroke-dasharray="route && route.chance < 100 ? '8 4' : undefined"
            stroke-width="3"
            :marker-mid="route ? 'url(#routeArrow)' : 'url(#flow)'"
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
          <text
            v-if="route"
            text-anchor="middle"
            role="button"
            tabindex="0"
            :aria-label="
              '调试转移 ' + (route.name || route.cost + '换' + route.gain)
            "
            style="pointer-events: auto; cursor: pointer"
            @pointerdown.stop
            @click.stop="emit('inspect', d.routes!.indexOf(route))"
            @keydown.enter.prevent="emit('inspect', d.routes!.indexOf(route))"
            :x="(pos(a).x + pos(b).x) / 2 + 110"
            :y="(pos(a).y + pos(b).y) / 2 + 54"
            font-size="14"
            font-weight="bold"
            fill="#873e1e"
            stroke="#fff6e6"
            stroke-width="6"
            stroke-linejoin="round"
            paint-order="stroke"
          >
            {{ route.name.slice(0, 6) || "转移" }} · {{ route.chance }}%
          </text>
        </g>
      </svg>
      <button
        v-for="p in visible"
        :key="p.id"
        class="memo"
        :class="{
          active: selected === p || multi.has(p.id),
          writing: editing?.note === p,
          isCard: p.kind === 'card',
        }"
        :style="{ left: pos(p).x + 'px', top: pos(p).y + 'px' }"
        :title="p.kind === 'note' ? '点文字编辑 · 右键或长按便签预览转卡 · Alt + Enter' : undefined"
        :aria-keyshortcuts="p.kind === 'note' ? 'Alt+Enter Shift+F10' : undefined"
        @contextmenu="noteMenu($event, p)"
        @keydown="noteKey($event, p)"
        @pointerdown.stop="start($event, p)"
        @keydown.f2.prevent="
          emit('select', p);
          edit(p, 'title');
        "
        @click.prevent="!$event.detail && emit('select', p)"
      >
        <small v-if="p.issue" class="issue"
          >◎ {{ p.issue }} ·
          {{ d.plays.filter((v) => v.issueId === p.id).length }} 条记录</small
        ><small v-else-if="p.flow" class="role"
          >{{ roles[p.flow.role] }} · {{ amountOf(d, p) ?? "待填写" }}</small
        ><small v-else>{{ p.kind === "card" ? "▤　卡牌" : "✦　便签" }}</small
        ><b :data-field="p.kind === 'note' ? 'title' : undefined">{{
          p.title || "未命名"
        }}</b
        ><span
          :data-field="p.kind === 'note' ? 'text' : undefined"
          :class="{ memoBlank: p.kind === 'note' && !p.text }"
          >{{ resolved(d, p) }}</span
        >
      </button>
      <NoteEditor
        v-if="editing"
        :key="editing.note.id"
        :note="editing.note"
        :field="editing.field"
        :style="{
          left: editing.note.x + 'px',
          top: editing.note.y + 'px',
          transform: 'scale(' + editScale + ')',
        }"
        @close="editing = undefined"
        @contextmenu="editing && noteMenu($event, editing.note)"
        @grab="start($event, editing!.note)"
      />
    </div>
    <Ink :d="d" :x="x" :y="y" :z="z" :region="region" />
    <div v-if="group.length > 1" class="groupTools" @pointerdown.stop>
      <b>已选 {{ group.length }}</b
      ><button @click="arrange(true)">横排</button
      ><button @click="arrange(false)">竖排</button
      ><button @click="organize('area')">移入区域</button
      ><button @click="organize('layer')">移入图层</button
      ><button @click="grid">网格排列</button
      ><button @click="cloneGroup">复制连线组</button
      ><button
        @click="
          multi.clear();
          selecting = false;
        "
      >
        取消多选
      </button>
    </div>
    <dialog class="boardFinder" ref="finder" aria-label="查找画板对象" @wheel.stop @pointerdown.stop @dblclick.stop>
      <div class="actions"><b>查找画板对象</b><button @click="finder?.close()">关闭</button></div>
      <input type="search" aria-label="搜索画板" placeholder="输入便签或卡牌中的文字" v-model="search"
        @keydown.enter="e=>{if(!e.isComposing && hits.length)jump(hits[0])}" />
      <small>{{hits.length}} 个匹配 · 仅搜索可见图层{{hits.length>40?' · 显示前 40 个':''}}</small>
      <button v-for="p in hits.slice(0,40)" :key="p.id" @click="jump(p)">
        <b>{{p.title || '未命名'}}</b><small>{{p.kind==='card'?'卡牌':'便签'}} · {{p.text || '空白'}}</small>
      </button>
    </dialog>
  </div>
    <div class="floating" @pointerdown.stop>
      <div class="viewTools" role="group" aria-label="画板视图">
      <button
        class="touchSelect" :aria-label="selecting ? '完成多选' : '多选'"
        :aria-pressed="selecting"
        @click="
          selecting = !selecting;
          link = '';
        "
      >
        {{ selecting ? "完成" : "多选" }}</button
      ><button data-studio="查找画板对象" @click="find">查找</button>
      <button aria-label="缩小画板" :disabled="z<=0.2" @click="scaleAt(0.8)">−</button>
      <button aria-label="放大画板" :disabled="z>=3" @click="scaleAt(1.25)">＋</button>
      <button data-studio="全览画板" @click="fit">全览</button
      ><button data-studio="定位选中对象" @click="center">{{ Math.round(z * 100) }}% · 定位</button>
      </div>
      <div class="createTools" role="group" aria-label="画板创作">
      <button class="primary" data-studio="新增便签" @click="createNote()" title="双击画板空白处也可新建便签">
        ＋ 便签</button
      ><button :data-studio="link ? '取消连线' : '开始连线'" :aria-pressed="!!link"
        :disabled="!selected"
        @click="
          selecting = false;
          link = link ? '' : selected!.id;
        "
      >
        {{ link ? "点目标或取消" : "连线" }}
      </button>
      <button data-studio="快速原型"
        :disabled="!d.items.some((p) => p.kind === 'note')"
        @click="
          emit(
            'prototype',
            group.map((p) => p.id),
          )
        "
      >
        快速原型
      </button><slot />
      </div>
    </div>
  </div>
</template>
<style scoped>
.boardFinder{width:min(440px,92vw);max-height:72dvh;overflow:auto;border:1px solid var(--line);border-radius:16px;padding:16px;color:inherit}
.boardFinder::backdrop{background:#112e2860}
.boardFinder .actions{justify-content:space-between}
.boardFinder>input,.boardFinder>button,.boardFinder small{display:block;width:100%;margin-block:6px;text-align:left}
.boardFinder>button{padding:9px 12px;overflow-wrap:anywhere}
.boardFinder small{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}

.memo [data-field] {
  cursor: text;
}
.memo b[data-field] {
  max-height: 46px;
  overflow: hidden;
}
.memo.writing {
  visibility: hidden;
}
.memo span.memoBlank {
  align-self: end;
  line-height: 24px;
}
.memo span.memoBlank::before {
  content: "点击写下想法…";
  color: #816634;
  font-size: 13px;
}
.memo:hover [data-field] {
  background: #fff8e336;
  border-radius: 4px;
}
.memo:not(.isCard) {
  -webkit-touch-callout: none;
  cursor: grab;
}
.memo:not(.isCard):active {
  cursor: grabbing;
}

.groupTools {
  max-width: calc(100% - 24px);
  flex-wrap: wrap;
  position: absolute;
  right: 12px;
  top: 58px;
  display: flex;
  gap: 4px;
  align-items: center;
  background: white;
  padding: 6px;
  border-radius: 10px;
  box-shadow: 0 4px 18px #1e3f3215;
}
.groupTools button,
.groupTools b {
  font-size: 12px;
  padding: 6px;
}
.issue {
  font-weight: bold;
  color: #854a1c;
}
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
