<script setup lang="ts">
import { computed, ref, onBeforeUnmount } from "vue";
import { editorContext } from "./editorContext";
import Comparison from "./Comparison.vue";
import Debugger from "./Debugger.vue";
import Simulation from "./Simulation.vue";
import Trial from "./Trial.vue";
import { analyze } from "./flow";
import { trialDraft } from "./handoff";
import type { Draft, Piece } from "./model";
const props = defineProps<{ d: Draft; inspect: number }>();
const emit = defineEmits<{ edit: [p?: Piece]; checkpoint: []; go: [number] }>();
const report = computed(() => analyze(props.d));
const previous = editorContext(props.d).comparison;
const key = ref(previous?.name ?? "");
const candidate = ref(previous?.candidate ?? 1);
onBeforeUnmount(() => {
  editorContext(props.d).comparison = { name: key.value, candidate: candidate.value };
});
const variable = computed(() =>
  props.d.variables?.find((v) => v.name === key.value),
);
const comparison = computed(() => {
  const v = variable.value,
    n = candidate.value;
  if (!v || !Number.isInteger(n) || n < 0 || n > 9999) return;
  const alt = analyze({
    ...props.d,
    variables: props.d.variables!.map((x) =>
      x.name === v.name ? { ...x, value: n } : x,
    ),
  });
  return report.value.rows.flatMap((r, i) =>
    r.targets.map((g, j) => ({
      id: r.p.id + ":" + g.p.id,
      title: r.p.title + " / " + g.p.title,
      now: g.turn,
      next: alt.rows[i].targets[j].turn,
    })),
  );
});
function turnLabel(t: number | null) {
  return t === null
    ? "需修正"
    : t === Infinity
      ? "不可达"
      : t === 0
        ? "开局"
        : "第 " + t + " 回合";
}
function takeToPlay(detail: string) {
  const text = trialDraft(props.d, "资源收支", detail);
  if (text !== props.d.playDraft) {
    emit("checkpoint");
    props.d.playDraft = text;
  }
  emit("go", 5);
  emit("checkpoint");
}
function sendPool(row: (typeof report.value.rows)[number]) {
  if (!row.valid) return;
  takeToPlay([
    (row.p.title || "未命名库存") + " · 开局 " + row.start + "，每轮 +" + row.income + " − " + row.expense,
    ...row.targets.map(({p, turn}) => (p.title || "未命名目标") + " · 需要 " + p.flow?.amount + " · " + turnLabel(turn)),
  ].join("\n"));
}
function sendComparison() {
  const rows = comparison.value, v = variable.value;
  if (!rows?.length || !v || rows.some(r => r.now === null || r.next === null)) return;
  takeToPlay([
    "试算「" + v.name + "」 " + v.value + " → " + candidate.value,
    ...rows.map(r => r.title + " · " + turnLabel(r.now) + " → " + turnLabel(r.next)),
  ].join("\n"));
}
</script>
<template>
  <Debugger
    :inspect="inspect"
    v-if="report.rows.length"
    :d="d"
    :rows="report.rows"
    @edit="(p) => $emit('edit', p)"
  />
  <Comparison :d="d" :rows="report.rows" @edit="(p) => $emit('edit', p)" />
  <article>
    <h3 id="labFlow" tabindex="-1">资源收支 · 最早达成回合</h3>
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
        <button @click="sendPool(row)">带到试玩</button>
        <p v-if="!row.targets.length">连接一个「目标需求」来计算回合数。</p>
      </template>
      <p v-else>请先修正上面的机制设置。</p>
    </section>
    <section
      v-if="d.variables?.length && report.rows.some((r) => r.targets.length)"
      class="pool"
    >
      <h3>变量试算</h3>
      <p>
        比较固定收支下各目标的最早达成回合。只计算绑定的机制，原始数值保持不变。
      </p>
      <div class="line">
        <label
          >试算变量<select v-model="key">
            <option value="">选择变量</option>
            <option v-for="v in d.variables" :key="v.name" :value="v.name">
              {{ v.name }} · 当前 {{ v.value }}
            </option>
          </select></label
        >
        <label
          >假设值<input
            type="number"
            min="0"
            max="9999"
            v-model.number="candidate"
        /></label>
      </div>
      <template v-if="variable">
        <p v-if="!comparison">请输入 0 到 9999 的整数。</p>
        <div class="target" v-for="r in comparison" :key="r.id">
          <span>{{ r.title }}</span
          ><b>{{ turnLabel(r.now) }} → {{ turnLabel(r.next) }}</b>
        </div>
        <button v-if="comparison?.length"
          :disabled="comparison.some(r => r.now === null || r.next === null)"
          @click="sendComparison">带对照到试玩</button>
      </template>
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
