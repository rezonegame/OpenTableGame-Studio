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
const sampling = ref<"spread"|"sequential">("spread");
const policy = ref<Policy>("random"),
  count = ref(100),
  seed = ref(42),
  progress = ref(0),
  busy = ref(false),
  notice = ref("");
const result = shallowRef<ReturnType<ReturnType<typeof survey>["summary"]>>();
const pct = (v: number) => (v * 100).toFixed(1) + "%";
const key = computed(() =>
  JSON.stringify([props.c, policy.value, count.value, seed.value, sampling.value]),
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
    sampling.value,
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
    (sampling.value==="spread"?"分散取样":"连续编号")+" · 起始种子 " + seed.value,
    props.c.rotate ? "轮换先手" : "固定先手",
    "价格 " + props.d.price,
  ].join(" · "),
);
const baseline = ref<number>();
const saved = computed(
  () => props.d.studies?.filter((s) => s.name === "机制试算" && s.stages) ?? [],
);
const base = computed(() => saved.value.find((s) => s.at === baseline.value));
const ratios = computed(() =>
  result.value?.forced.map((forced, i) => ({
    forced,
    visits: result.value!.visits[i],
    name: props.c.phases[i].name,
  })),
);
function ratio(i: number) {
  const r = ratios.value![i],
    previous = base.value?.stages?.[i];
  let text =
    r.name + " · 无可用行动 " + r.forced + " 次 / " + r.visits + " 次机会";
  if (!r.visits) return text + " · 未进入";
  const v = (r.forced / r.visits) * 100;
  text += " · " + v.toFixed(2) + "%";
  if (!base.value) return text;
  if (!previous?.visits || previous.name !== r.name)
    return text + " · 无同序同名基线";
  const delta = v - (previous.forced / previous.visits) * 100;
  return text + " · " + (delta > 0 ? "+" : "") + delta.toFixed(2) + " 个百分点";
}
const outcomes = computed(() => {
  const r = result.value;
  return r
    ? "全员失败 " +
        r.failed +
        " 局 · 强制行动阻塞 " +
        r.stalled +
        " 局 · 待人工裁定 " +
        r.pending +
        " 局 · 已排名 " +
        (count.value - r.failed - r.pending - r.stalled) +
        " 局"
    : "";
});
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
    outcomes.value,
    ...(props.c.review ? ["仅基础分，待人工裁定 · " + props.c.review] : []),
    ...v.players.map(
      (p, i) =>
        "玩家 " +
        (i + 1) +
        " · 均分 " +
        p.score.toFixed(2) +
        (props.c.review ? "" : " · 获胜份额 " + pct(p.win)),
    ),
    ...(base.value ? ["对照 · " + base.value.inputs] : []),
    ...v.forced.map((_, i) => ratio(i)),
  ].join("\n");
});
function save() {
  props.d.studies ??= [];
  props.d.studies.unshift({
    name: "机制试算",
    stages: ratios.value,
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
    <h3>先行动的玩家更容易赢吗？哪一步会卡住？</h3>
    <p>
      可以直接点「运行批量试算」。所有玩家用同一种方式选行动。先看不同座位的结果，再看哪个阶段最常没有可选行动。软件只执行你编排的效果，不会自动理解卡面文字。
    </p>
    <details class="plainHelp"><summary>策略、种子和获胜份额是什么意思？</summary>
    <p>随机合法行动会从能做的事里随机选一个。按行动顺序优先会选列表中第一个能做的行动。从起始种子分散取样，保持规则、策略和起始种子不变即可复测这批对局。</p>
    <label>发牌编号取样
      <select v-model="sampling" aria-label="发牌编号取样">
        <option value="spread">分散取样</option>
        <option value="sequential">连续编号 · 复测 1.4 及以前的结果</option>
      </select>
    </label>
    <p>相邻编号可能发出相似的起手牌。对照历史结果时，请采用与原试算相同的取样方式。</p>
    <p>获胜份额按全部试算局数计算。两人并列第一时，各记半局。没有可选行动会自动跳过，必须执行的阶段会停住。</p></details>
    <div class="actions">
      <select v-model="policy" aria-label="试算策略">
        <option value="random">随机合法行动</option>
        <option value="priority">按行动顺序优先</option></select
      ><Qty v-model="count" :min="1" :max="500">试算局数</Qty
      ><Qty v-model="seed" :min="1" :max="999999">起始种子</Qty>
      <small v-if="sampling==='sequential'">沿用旧版连续编号</small>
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
      <p class="outcomes">{{ outcomes }}</p>
      <p v-if="c.review">仅基础分，待人工裁定 · {{ c.review }}</p>
      <div :class="{ averages: c.review }">
        <div class="score" v-for="(p, i) in result.players" :key="i">
          <b>玩家 {{ i + 1 }}</b
          ><meter
            v-if="!c.review"
            min="0"
            max="1"
            :value="p.win"
            :aria-label="'玩家 ' + (i + 1) + ' 获胜份额'"
          /><span v-if="!c.review">{{ pct(p.win) }}</span
          ><span>均分 {{ p.score.toFixed(2) }}</span>
        </div>
      </div>
      <h3>行动阻塞率</h3>
      <label v-if="saved.length"
        >比较已保存的试算<select v-model="baseline" style="max-width: 100%">
          <option :value="undefined">不比较</option>
          <option v-for="s in saved" :key="s.at" :value="s.at">
            {{ new Date(s.at).toLocaleTimeString() }} · {{ s.inputs }}
          </option>
        </select></label
      >
      <div class="rates" v-for="(n, i) in result.forced" :key="i">
        <div>{{ ratio(i) }}</div>
        <div class="linebar">
          <div :style="{ width: pct(n / (result.visits[i] || 1)) }"></div>
        </div>
      </div>
      <div class="actions">
        <button
          v-if="result.lossExample"
          @click="emit('replay', result.lossExample)"
        >
          回看共同失败
        </button>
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
.averages {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(115px, 1fr));
  gap: 8px;
}
.averages .score {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  background: #f3f7f6;
  border-radius: 8px;
  padding: 10px;
  font-variant-numeric: tabular-nums;
}
.rates {
  font-variant-numeric: tabular-nums;
  margin: 13px 0;
}
.linebar {
  height: 5px;
  background: #e9efec;
  margin-top: 4px;
  border-radius: 5px;
  overflow: hidden;
}
.linebar div {
  background: #bd713a;
  height: 100%;
}
.outcomes {
  padding: 12px;
  border-radius: 9px;
  background: #e4f3ec;
  color: #14564b;
  font-weight: 600;
}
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
