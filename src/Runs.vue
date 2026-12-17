<script setup lang="ts">
import { label, complete, type Run } from "./production";
import type { Draft } from "./model";
const props = defineProps<{ d: Draft }>();
function finish(r: Run) {
  if (confirm("按此批次更新对应配件的制作基准？\n" + label(r)))
    complete(props.d, r);
}
</script>
<template>
  <details class="studioBox" v-if="d.runs?.length">
    <summary>
      打样批次 · {{ d.runs.length }}　待确认
      {{ d.runs.filter((r) => !r.archive && !r.done).length }}
    </summary>
    <p>
      快捷确认使用同类最近待确认批次。请将未制作的旧批次标为作废。导出记录保留当时的印件内容和数量。
    </p>
    <details v-for="r in d.runs" :key="r.id">
      <summary>
        {{ r.archive ? "归档" : r.done ? "已制作" : "待确认" }}　{{ label(r) }}
      </summary>
      <p>{{ r.config }}</p>
      <p v-for="v in r.rows" :key="v.id">{{ v.title }} × {{ v.printed }}</p>
      <div class="actions" v-if="!r.done && !r.archive">
        <button @click="finish(r)">确认这一批</button
        ><button @click="r.archive = true">作废</button>
      </div>
    </details>
  </details>
</template>
