<script setup lang="ts">
import { ref, computed, watch } from "vue";
import { inputs, simulate } from "./sim";
import type { analyze } from "./flow";
import { piece, type Draft, type Piece } from "./model";
import Qty from "./Qty.vue";
const props = defineProps<{
  d: Draft;
  rows: ReturnType<typeof analyze>["rows"];
}>();
const emit = defineEmits<{ edit: [p: Piece] }>();
const trial = computed(() => props.d.trial!);
const data = computed(() => inputs(props.rows, trial.value));
const result = ref<ReturnType<typeof simulate>>(),
  error = ref("");
watch(
  () => JSON.stringify([data.value, trial.value.rounds, trial.value.seed]),
  () => {
    result.value = undefined;
    error.value = "";
  },
);
function run() {
  try {
    result.value = simulate(
      data.value,
      trial.value.rounds,
      trial.value.seed ?? 42,
    );
  } catch (e) {
    error.value = String(e);
  }
}
function percent(n: number) {
  return (n * 100).toFixed(1) + "%";
}
function record() {
  const r = result.value!,
    last = r.trace.at(-1)!;
  const p = piece(
    "资源循环 · 试玩验证",
    "note",
    50,
    props.d.items.reduce((y, v) => Math.max(y, v.y + 205), 70),
    "实际试玩中，哪一轮最容易卡住？\n" +
      trial.value.rounds +
      " 轮 · " +
      r.runs +
      " 局 · 种子 " +
      (trial.value.seed ?? 42) +
      "\n至少一次支付 " +
      percent(last.rate) +
      "，平均 " +
      last.mean.toFixed(2) +
      " 次，未支付回合占 " +
      percent(r.miss) +
      "。\n" +
      data.value
        .map(
          (v) =>
            v!.title +
            " → " +
            v!.goalTitle +
            "，初始 " +
            v!.start +
            "，每轮净增 " +
            v!.net +
            "，" +
            v!.chance +
            "% 额外 +" +
            v!.extra +
            "，需求 " +
            v!.cost,
        )
        .join("\n"),
  );
  p.issue = "待验证";
  props.d.items.push(p);
  for (const e of trial.value.entries) props.d.links.push([p.id, e.goal]);
  emit("edit", p);
}
</script>
<template>
  <article>
    <h3>资源循环 · 多回合模拟</h3>
    <p>
      沿用上方联合支付设置。每轮先结算固定收支和独立随机产出，资源齐备时自动支付一次，剩余资源带入下一轮。开局不提前支付。
    </p>
    <div class="actions">
      <Qty
        :model-value="trial.seed ?? 42"
        :min="1"
        @update:model-value="(v) => (trial.seed = v)"
        >随机种子</Qty
      ><button class="primary" @click="run">运行模拟</button>
    </div>
    <p v-if="error" class="warn">{{ error }}</p>
    <template v-if="result"
      ><p>
        模拟 {{ result.runs }} 局 · 未支付回合占 {{ percent(result.miss) }} ·
        以下为抽样估计
      </p>
      <div class="trace">
        <div class="step">
          <b>回合</b><b>本轮支付率</b><b>曾支付</b><b>平均累计次数</b>
        </div>
        <div class="step" v-for="(r, i) in result.trace" :key="i">
          <span>{{ i + 1 }}</span
          ><span
            class="meter"
            :style="{ backgroundSize: r.paid * 100 + '% 100%' }"
            >{{ percent(r.paid) }}</span
          ><span>{{ percent(r.rate) }}</span
          ><b>{{ r.mean.toFixed(2) }}</b>
        </div>
      </div>
      <button @click="record">将结果保存为试玩问题</button></template
    >
  </article>
</template>
<style scoped>
.trace {
  max-height: 330px;
  overflow: auto;
  margin-bottom: 14px;
}
.step {
  display: grid;
  grid-template-columns: 36px 1fr 62px 82px;
  gap: 10px;
  font-size: 13px;
  padding: 4px 0;
}
.meter {
  background: linear-gradient(#cde9da, #cde9da) left center no-repeat;
  padding-left: 6px;
}
.actions label {
  width: 116px;
}
</style>
