<script setup lang="ts">
import { computed } from "vue";
import Simulation from "./Simulation.vue";
import Trial from "./Trial.vue";
import { analyze } from "./flow";
import type { Draft, Piece } from "./model";
const props = defineProps<{ d: Draft }>();
defineEmits<{ edit: [p?: Piece] }>();
const report = computed(() => analyze(props.d));
</script>
<template>
  <article>
    <h3>资源收支 · 最早达成回合</h3>
    <p v-if="!report.rows.length">
      在画板选中便签，设为「初始库存」，再连到产出、消耗或目标。普通连线可保留作讨论。
    </p>
    <p v-else>
      开局先检查目标。此后每轮先产出，再扣固定消耗。各目标单独计算一次，不扣除其他目标费用。
    </p>
    <button
      v-for="{ p, message } in report.problems"
      :key="p.id"
      class="danger"
      @click="$emit('edit', p)"
    >
      {{ p.title || "未命名" }} · {{ message }} ↗
    </button>
    <section v-for="row in report.rows" :key="row.p.id" class="pool">
      <button @click="$emit('edit', row.p)">
        {{ row.p.title || "未命名库存" }} ↗
      </button>
      <template v-if="row.valid">
        <p>
          开局 {{ row.start }}　每轮 +{{ row.income }} − {{ row.expense }}　<b
            >净变化 {{ row.net > 0 ? "+" : "" }}{{ row.net }}</b
          >
        </p>
        <div v-for="{ p, turn } in row.targets" :key="p.id" class="target">
          <button @click="$emit('edit', p)">
            {{ p.title || "未命名目标" }} · 需要 {{ p.flow?.amount }} ↗
          </button>
          <strong>{{
            turn === 0
              ? "开局可达"
              : turn === Infinity
                ? "无法达成"
                : "第 " + turn + " 回合"
          }}</strong>
        </div>
        <p v-if="!row.targets.length">连接一个「目标需求」来计算回合数。</p>
      </template>
      <p v-else>请先修正上面的机制设置。</p>
    </section>
    <button @click="$emit('edit')">在画板编辑机制</button>
  </article>
  <Trial v-if="report.rows.length || d.trial" :d="d" :rows="report.rows" />
  <Simulation
    v-if="d.trial?.entries.length"
    :d="d"
    :rows="report.rows"
    @edit="(p) => $emit('edit', p)"
  />
</template>
<style scoped>
.pool {
  background: #f2f6f0;
  padding: 14px;
  border-radius: 12px;
  margin: 12px 0;
  overflow-wrap: anywhere;
}
.target {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
  margin-top: 8px;
}
.target strong {
  font-size: 18px;
}
</style>
