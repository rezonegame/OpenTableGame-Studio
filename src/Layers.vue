<script setup lang="ts">
import { computed } from "vue";
import type { Draft, Piece } from "./model";
import type { Stage } from "./stage";
const props = defineProps<{ d: Draft; current?: Piece }>();
const emit = defineEmits<{ clear: [] }>();
const layers = computed(() => [
  ...new Set(props.d.items.map((p) => p.layer || "")),
]);
const areas = computed(() => [
  ...new Set(props.d.items.map((p) => p.area || "")),
]);
function toggle(key: keyof Stage, name: string) {
  const s: Stage = (props.d.stage ??= { hidden: [], muted: [], skip: [] });
  const list = s[key],
    i = list.indexOf(name);
  if (i >= 0) list.splice(i, 1);
  else {
    list.push(name);
    if (
      key === "hidden" &&
      props.current &&
      (props.current.layer || "") === name
    )
      emit("clear");
  }
}
function assign(key: "layer" | "area", ev: Event) {
  const el = ev.target as HTMLInputElement;
  el.value = el.value.trim();
  props.current![key] = el.value;
  if (key === "layer" && props.d.stage?.hidden.includes(el.value))
    toggle("hidden", el.value);
}
</script>
<template>
  <details class="layers">
    <summary>区域与图层 · {{ layers.length }} 层</summary>
    <template v-if="current">
      <label
        >所属区域<input
          :value="current.area"
          placeholder="输入新名称或选择"
          list="areas"
          @change="assign('area', $event)"
      /></label>
      <datalist id="areas">
        <option v-for="a in areas" :key="a" :value="a" />
      </datalist>
      <label
        >所属图层<input
          :value="current.layer"
          placeholder="默认图层"
          list="layers"
          @change="assign('layer', $event)"
      /></label>
      <datalist id="layers">
        <option v-for="l in layers" :key="l" :value="l" />
      </datalist>
    </template>
    <p>同名区域自动包围成员。隐藏只影响画板，输出开关仅影响快速原型。</p>
    <b>图层</b>
    <div v-for="l in layers" :key="l">
      {{ l || "默认"
      }}<button
        :aria-pressed="!d.stage?.hidden.includes(l)"
        @click="toggle('hidden', l)"
      >
        {{ d.stage?.hidden.includes(l) ? "隐藏" : "可见" }}</button
      ><button
        :aria-pressed="!d.stage?.muted.includes(l)"
        @click="toggle('muted', l)"
      >
        {{ d.stage?.muted.includes(l) ? "不输出" : "输出" }}
      </button>
    </div>
    <b>区域</b>
    <div v-for="a in areas" :key="a">
      {{ a || "未分区"
      }}<button
        :aria-pressed="!d.stage?.skip.includes(a)"
        @click="toggle('skip', a)"
      >
        {{ d.stage?.skip.includes(a) ? "不输出" : "输出" }}
      </button>
    </div>
  </details>
</template>
<style scoped>
.layers {
  padding: 10px;
  background: #f1f6f0;
  margin-bottom: 12px;
  border-radius: 10px;
}
summary {
  font-weight: 600;
  cursor: pointer;
}
.layers div {
  display: flex;
  align-items: center;
  overflow-wrap: anywhere;
  font-size: 12px;
}
.layers button {
  flex: none;
  padding: 4px 6px;
}
.layers button:first-child {
  margin-left: auto;
}
.layers button[aria-pressed="true"] {
  background: #d4ebdd;
  color: #135d42;
}
</style>
