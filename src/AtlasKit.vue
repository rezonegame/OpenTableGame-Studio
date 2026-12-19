<script setup lang="ts">
import { confirmLatest } from "./production";
import { computed } from "vue";
import { parts, plan, confirmPlan, shapes } from "./atlas";
import type { Draft } from "./model";
import { problem } from "./setup";
const props = defineProps<{ d: Draft; busy: boolean }>();
defineEmits<{ edit: [id: string]; print: [only: boolean] }>();
const result = computed(() => plan(props.d));
const pending = computed(() =>
  result.value.rows.reduce((s, r) => s + r.pending, 0),
);
function done() {
  if (confirmLatest(props.d, "tileMade")) return;
  if (confirm("确认本次散件和整张版图都已制作完成？")) confirmPlan(props.d);
}
</script>
<template>
  <article>
    <h3>板块与版图</h3>
    <p>
      按实际大小打印。跨页版图按行从左到右排列，沿相邻页的 6 mm 重叠区拼接。
    </p>
    <button
      class="row"
      v-for="r in result.loose"
      :key="r.id"
      @click="$emit('edit', r.t.id)"
    >
      <b>{{ r.t.title || "未命名" }}</b
      ><span
        >{{ r.t.part ? parts[r.t.part] : shapes[r.t.shape] }} ·
        {{ r.total }} 块</span
      ><small>待制作 {{ r.pending }} 块</small>
    </button>
    <button
      class="row"
      v-for="r in result.boards"
      :key="r.id"
      @click="$emit('edit', r.shape === 'free' ? '@free' : r.cells[0].id)"
    >
      <b>{{ r.shape === "free" ? "自由" : shapes[r.shape] }}版图</b
      ><span>{{ r.total }} 张 · 每张 {{ r.pages.length }} 页</span
      ><small>待制作 {{ r.pending }} 张</small>
    </button>
    <div
      v-if="result.rows.some((r) => r.total) && !(d.setup && problem(d.setup))"
      class="actions"
    >
      <button data-guide="atlas-pdf" :disabled="busy" @click="$emit('print', false)">
        板块与版图 PDF</button
      ><button
        class="primary"
        :disabled="busy || !pending"
        @click="$emit('print', true)"
      >
        补打板块与版图 {{ pending }} 件</button
      ><button :disabled="!pending || busy" @click="done">
        确认板块与版图制齐
      </button>
    </div>
  </article>
</template>
