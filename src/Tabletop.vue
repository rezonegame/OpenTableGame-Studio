<script setup lang="ts">
import { ref, computed } from "vue";
import type { Draft } from "./model";
import { sizeOf } from "./atlas";
import { tableWarnings, type Zone } from "./design";
import { currentSetup } from "./setup";
import Qty from "./Qty.vue";
import { output } from "./io";
const props = defineProps<{ d: Draft }>();
const emit = defineEmits<{ rules: [] }>();
props.d.table ??= { w: 1200, h: 800, objects: [] };
const t = computed(() => props.d.table!),
  active = ref(0),
  zoom = ref(100),
  choice = ref(0);
const items = computed(() => t.value.objects),
  sel = computed(() => items.value[active.value]);
const warnings = computed(() => tableWarnings(t.value));
const options = computed(() => [
  { name: "圆形标记", w: 18, h: 18, round: true },
  { name: "槽位", w: 20, h: 20, role: "slot" as const },
  { name: "计分区", w: 200, h: 80, role: "keep" as const },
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
  active.value = i;
  const p = sel.value,
    { x, y } = p,
    el = e.currentTarget as HTMLElement,
    rect = el.parentElement!.getBoundingClientRect();
  el.setPointerCapture(e.pointerId);
  el.onpointermove = (m) => {
    p.x = Math.min(
      t.value.w - 1,
      Math.max(
        0,
        Math.round(x + ((m.clientX - e.clientX) * t.value.w) / rect.width),
      ),
    );
    p.y = Math.min(
      t.value.h - 1,
      Math.max(
        0,
        Math.round(y + ((m.clientY - e.clientY) * t.value.h) / rect.height),
      ),
    );
  };
  el.onlostpointercapture = () => (el.onpointermove = null);
}
import { diagram } from "./diagram";
async function download() {
  const c = diagram(t.value);
  const blob = await new Promise<Blob | null>((r) => c.toBlob(r));
  if (blob)
    await output("setup", "png", new Uint8Array(await blob.arrayBuffer()));
}
function link() {
  (props.d.chapters ??= []).push({
    name: "开局布局",
    players: currentSetup(props.d)?.players ?? 0,
    body: "{{桌面}}",
  });
  emit("rules");
}
</script>
<template>
  <div class="actions">
    <button @click="deal">按人数铺设</button
    ><button @click="download">导出开局图</button
    ><button @click="link">关联到规则书</button>
  </div>
  <div class="actions">
    <Qty v-model="t.w" :min="100" :max="5000">桌宽 mm</Qty
    ><Qty v-model="t.h" :min="100" :max="5000">桌深 mm</Qty
    ><label
      >缩放 {{ zoom }}%<input
        type="range"
        min="50"
        max="500"
        v-model.number="zoom"
    /></label>
  </div>
  <div class="actions">
    <select aria-label="桌面配件" v-model="choice">
      <option v-for="(v, i) in options" :value="i" :key="i">
        {{ v.name }} · {{ v.w }} × {{ +v.h.toFixed(2) }}
      </option></select
    ><button class="primary" @click="add(options[choice])">放上桌面</button>
  </div>
  <div class="scroll">
    <div
      class="felt"
      :style="{ width: zoom + '%', aspectRatio: t.w + '/' + t.h }"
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
        {{ p.name }}
      </button>
      <p v-if="!items.length">按人数铺设，或从清单选择配件</p>
    </div>
  </div>
  <p v-for="s in warnings" :key="s">{{ s }}</p>
  <p>按毫米测量外框。允许叠放，保留区与桌边单独检查。放置时复制尺寸。</p>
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
      <button @click="add({ ...sel, x: sel.x + 10 })">复制摆件</button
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
.scroll {
  overflow: auto;
  max-height: 56vh;
  background: #d9e5df;
  padding: 10px;
  border-radius: 12px;
  margin: 14px 0;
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
