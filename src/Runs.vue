<script setup lang="ts">
import {ref} from "vue";
const expanded=ref("");
const limit=ref(40);
import { adopt, outdated, label, complete, type Run } from "./production";
import type { Draft } from "./model";
const props = defineProps<{ d: Draft }>();
function finish(r: Run) {
  if (
    confirm(
      (outdated(props.d, r)
        ? "已有较新批次的配件只登记历史，其余按本批次确认。"
        : "按此批次更新对应配件的制作基准？") + label(r),
    )
  )
    complete(props.d, r);
}
function useRun(r: Run) {
  const changes = r.rows.filter(
    (v) =>
      props.d[r.kind]?.[v.id]?.key !== v.key ||
      props.d[r.kind]?.[v.id]?.n !== v.n,
  );
  if (
    confirm(
      "将覆盖 " +
        changes.length +
        " 种配件的当前制作基准，按当时已备齐总量登记。请核实库存。\n" +
        changes.map((v) => v.title + " × " + v.n).join("\n"),
    )
  )
    adopt(props.d, r);
}
</script>
<template>
  <details class="studioBox" id="kitRuns" tabindex="-1" v-if="d.runs?.length">
    <summary>
      打样批次 · {{ d.runs.length }}　待确认
      {{ d.runs.filter((r) => !r.archive && !r.done).length }}
    </summary>
    <p>
      快捷确认使用同类最近待确认批次。请将未制作的旧批次标为作废。导出记录保留当时的印件内容和数量。
    </p>
    <details v-for="r in d.runs" :key="r.id" :open="expanded===r.id"
      @toggle="($event.target as HTMLDetailsElement).open ? (expanded=r.id,limit=40) : expanded===r.id && (expanded='')">
      <summary>
        {{ r.archive ? "归档" : r.done ? "已制作" : "待确认" }}　{{ label(r) }}
      </summary>
      <template v-if="expanded===r.id">
      <p>{{ r.config }}</p>
      <small v-if="outdated(d, r)"
        >重叠配件已有较新批次，补录只登记其历史</small
      >
      <button v-if="r.done && !r.archive" @click="useRun(r)">
        设为当前制作基准
      </button>
      <p v-for="v in r.rows.slice(0,limit)" :key="v.id">{{ v.title }} × {{ v.printed }}</p>
      <button v-if="limit<r.rows.length" @click="limit+=40">显示更多 · {{limit}} / {{r.rows.length}}</button>
      <div class="actions" v-if="!r.done && !r.archive">
        <button @click="finish(r)">确认这一批</button
        ><button @click="r.archive = true">作废</button>
      </div>
      </template>
    </details>
  </details>
</template>
