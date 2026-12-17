<script setup lang="ts">
import { ref, computed, onUnmounted, watch, shallowRef } from "vue";
import type { Draft } from "./model";
import { survey, type Scenario, type Policy } from "./engine";
import Qty from "./Qty.vue";
import { output } from "./io";
const props = defineProps<{ d: Draft; c: Scenario; invalid: boolean }>();
const emit = defineEmits<{
  replay: [run: { seed: number; choices: number[] }];
}>();
const policy = ref<Policy>("random"),
  count = ref(100),
  seed = ref(42),
  progress = ref(0),
  busy = ref(false),
  notice = ref("");
const result = shallowRef<ReturnType<ReturnType<typeof survey>["summary"]>>();
const pct = (v: number) => (v * 100).toFixed(1) + "%";
const key = computed(() =>
  JSON.stringify([props.c, policy.value, count.value, seed.value]),
);
let token = 0;
function stop() {
  token++;
  busy.value = false;
}
watch(
  key,
  () => {
    stop();
    result.value = undefined;
    notice.value = "";
  },
  { flush: "sync" },
);
onUnmounted(stop);
async function run() {
  const stamp = ++token;
  const batch = survey(
    JSON.parse(JSON.stringify(props.c)),
    seed.value,
    count.value,
    policy.value,
  );
  progress.value = 0;
  busy.value = true;
  notice.value = "";
  result.value = undefined;
  let t = performance.now();
  try {
    for (let i = 0; i < count.value; i++) {
      if (stamp !== token) return;
      batch.run(i);
      progress.value = i + 1;
      if (performance.now() - t > 10) {
        await new Promise((r) => setTimeout(r, 12));
        t = performance.now();
      }
    }
    if (stamp === token) result.value = batch.summary();
  } catch (e) {
    notice.value = String(e);
  } finally {
    if (stamp === token) busy.value = false;
  }
}
const inputs = computed(() =>
  [
    props.c.profile,
    props.c.players + " 人",
    count.value + " 局",
    policy.value === "random" ? "随机合法行动" : "首项优先",
    "种子 " + seed.value,
    props.c.rotate ? "轮换先手" : "固定先手",
    "价格 " + props.d.price,
  ].join(" · "),
);
const report = computed(() => {
  const v = result.value;
  if (!v) return "";
  return [
    "平均 " +
      v.rounds.toFixed(2) +
      " 轮 · 并列 " +
      v.draws +
      " 局 · " +
      v.steps +
      " 步",
    ...v.players.map(
      (p, i) =>
        "玩家 " +
        (i + 1) +
        " · 均分 " +
        p.score.toFixed(2) +
        " · 获胜份额 " +
        pct(p.win),
    ),
    ...v.forced.map(
      (n, i) => props.c.phases[i].name + " · 无可用行动 " + n + " 次",
    ),
  ].join("\n");
});
function save() {
  (props.d.studies ??= []).unshift({
    name: "机制试算",
    inputs: inputs.value,
    result: report.value,
    at: Date.now(),
  });
  notice.value = "已保存到设计实验室";
}
async function download() {
  try {
    await output(
      props.d.title + "-机制试算",
      "md",
      "## " +
        inputs.value +
        "\n\n" +
        report.value +
        "\n\n并列胜利平均分摊。策略试算不代表真人胜率。",
    );
  } catch (e) {
    notice.value = String(e);
  }
}
</script>
<template>
  <div class="studioBox survey">
    <h3>检查先手优势与行动阻塞</h3>
    <p>
      按当前开局连续试算。所有座位使用同一策略，只有无合法行动时才跳过。并列胜利平均分摊，结果仅反映所选策略。抽到的卡牌文本不会自动执行。
    </p>
    <div class="actions">
      <select v-model="policy" aria-label="试算策略">
        <option value="random">随机合法行动</option>
        <option value="priority">按行动顺序优先</option></select
      ><Qty v-model="count" :min="1" :max="500">试算局数</Qty
      ><Qty v-model="seed" :min="1" :max="999999">起始种子</Qty>
      <button v-if="busy" @click="stop">
        停止 · {{ progress }} / {{ count }}</button
      ><button v-else class="primary" @click="run" :disabled="invalid">
        运行批量试算
      </button>
    </div>
    <template v-if="result">
      <h3>
        平均 {{ result.rounds.toFixed(2) }} 轮 · 并列 {{ result.draws }} 局
      </h3>
      <div class="score" v-for="(p, i) in result.players" :key="i">
        <b>玩家 {{ i + 1 }}</b
        ><meter
          min="0"
          max="1"
          :value="p.win"
          :aria-label="'玩家 ' + (i + 1) + ' 获胜份额'"
        /><span>{{ pct(p.win) }}</span
        ><span>均分 {{ p.score.toFixed(2) }}</span>
      </div>
      <p v-for="(n, i) in result.forced" :key="i">
        {{ c.phases[i].name }} · 无可用行动 {{ n }} 次
      </p>
      <div class="actions">
        <button v-if="result.example" @click="emit('replay', result.example)">
          回看首个阻塞样本</button
        ><button @click="save">保存机制试算</button
        ><button @click="download">导出试算报告</button>
      </div></template
    >
    <p role="status">{{ notice }}</p>
  </div>
  <details
    v-for="(r, i) in d.studies
      ?.filter((r) => r.name === '机制试算')
      .slice(0, 10)"
    :key="i"
    class="studioBox"
  >
    <summary>{{ r.inputs }}</summary>
    <p style="white-space: pre-wrap">{{ r.result }}</p>
  </details>
</template>
<style scoped>
.survey :deep(input) {
  width: 88px;
  display: block;
}
.score {
  display: grid;
  grid-template-columns: 70px 1fr 64px 98px;
  align-items: center;
  gap: 9px;
  margin: 10px 0;
}
.score meter {
  width: 100%;
  height: 20px;
}
.survey h3 {
  margin: 4px 0;
}
.survey .actions {
  align-items: end;
}
</style>
