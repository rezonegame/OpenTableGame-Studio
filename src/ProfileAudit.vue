<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, shallowRef, watch } from "vue";
import type { Draft } from "./model";
import type { Policy } from "./engine";
import {
  breakdown,
  inspectProfiles,
  compareProfiles,
  describeResult,
  type AuditResult,
} from "./profileAudit";
import Qty from "./Qty.vue";
import { output } from "./io";
const props = defineProps<{ d: Draft; learning: boolean }>();
const emit = defineEmits<{
  close: [];
  configure: [index: number];
  sequence: [];
  records: [];
}>();
const modal = ref<HTMLDialogElement>(),
  seed = ref(42),
  count = ref(100),
  policy = ref<Policy>("random");
const rows = computed(() => inspectProfiles(props.d));
const eligible = computed(
  () => rows.value.filter((r) => r.game && !r.warnings.length).length,
);
const results = shallowRef<Map<number, AuditResult>>(),
  busy = ref(false),
  progress = ref(0),
  status = ref(""),
  saved = ref(false);
let job = 0;
function cancel() {
  job++;
  busy.value = false;
  progress.value = 0;
}
watch([seed, count, policy, rows], () => {
  cancel();
  results.value = undefined;
  status.value = "";
  saved.value = false;
});
onMounted(() => modal.value?.showModal());
onUnmounted(cancel);
async function run() {
  const id = ++job;
  busy.value = true;
  progress.value = 0;
  status.value = "";
  results.value = undefined;
  saved.value = false;
  try {
    const value = await compareProfiles(
      rows.value,
      seed.value,
      count.value,
      policy.value,
      (n) => (progress.value = n),
      () => job !== id,
    );
    if (job === id) results.value = value;
  } catch (e) {
    if (job === id) status.value = String(e);
  } finally {
    if (job === id) busy.value = false;
  }
}
const cards = computed(() =>
  rows.value.map((r) => {
    const result = results.value?.get(r.index);
    return { ...r, details: result && breakdown(r, result) };
  }),
);
const report = computed(() =>
  [
    "开局方案对照 · 每个可用方案 " +
      count.value +
      " 局 · 起始种子 " +
      seed.value +
      " · " +
      (policy.value === "random" ? "随机行动" : "优先靠前行动"),
    ...rows.value.map((r) => {
      const v = results.value?.get(r.index);
      return (
        (v
          ? describeResult(r, v, count.value)
          : r.name + " · 未试算 · " + r.warnings.join("；")) +
        "\n单桌 " +
        r.total +
        " 张牌，" +
        r.supplies.map((s) => s.name + " × " + s.need).join("、")
      );
    }),
    "相同随机编号用于复测。模拟策略不能代替真实玩家。",
  ].join("\n\n"),
);
function save() {
  props.d.plays.unshift({
    date: Date.now(),
    price: props.d.price,
    text: report.value,
    configuration: "多方案对照",
  });
  saved.value = true;
  status.value = "已存入试玩记录。";
}
async function download() {
  try {
    if (await output(props.d.title + "-开局对照", "md", report.value))
      status.value = "已请求导出 Markdown 报告。";
  } catch (e) {
    status.value = String(e);
  }
}
</script>
<template>
  <dialog
    ref="modal"
    class="audit"
    aria-label="开局方案对照"
    @cancel.prevent="emit('close')"
  >
    <div class="line auditHead">
      <h2>开局方案对照</h2>
      <button @click="emit('close')">关闭</button>
    </div>
    <p>
      换了人数，还能顺利开局吗？下方按每个方案的一桌计算。试算不会改变当前方案或覆盖手动推演。
    </p>
    <p v-if="learning" class="exerciseTip">
      {{
        saved
          ? "第 3 步 · 点「查看试玩记录」，看看保存的报告。"
          : results
            ? "第 2 步 · 比较两种人数的共同失败比例，再点「存入试玩记录」。"
            : "第 2 步 · 每位玩家起手 3 张牌。看看发完还剩几张，然后点下方「对照试算」。"
      }}
    </p>
    <div class="compareGrid">
      <section v-for="r in cards" :key="r.index">
        <div class="line">
          <b>{{ r.name }}</b
          ><small
            >{{ r.players }} 人<span v-if="r.index === d.setup?.selected">
              · 当前</span
            ></small
          >
        </div>
        <div class="stockline">
          共 {{ r.total }} 张牌 · 公共区{{
            r.left < 0 ? "缺 " + -r.left : "剩 " + r.left
          }}
          枚金币
        </div>
        <small>{{
          r.supplies.map((s) => s.name + " × " + s.need).join("　")
        }}</small>
        <p v-if="r.hand">
          {{ r.hand.pile }}开局需 {{ r.hand.need }} 张，{{
            r.hand.available >= r.hand.need
              ? "发完剩 " + (r.hand.available - r.hand.need)
              : "还差 " + (r.hand.need - r.hand.available)
          }}
          张。
        </p>
        <p v-if="r.hand && r.hand.need > r.hand.available" class="warn">
          在「本局用牌」增加该牌堆的张数，或在机制编排中减少每人起手张数。
        </p>
        <p v-for="warning in r.warnings" :key="warning" class="warn">
          {{ warning }}
        </p>
        <p v-if="!r.warnings.length" class="ok">
          {{ r.game ? "可以试算" : "开局金币够用" }}
        </p>
        <div v-if="r.details && results" class="result">
          <strong
            >共同失败 {{ results.get(r.index)!.failed }} /
            {{ count }} 局</strong
          >
          <meter
            :value="results.get(r.index)!.failed"
            :max="count"
            aria-label="共同失败局数"
          ></meter>
          <b>{{ r.details.detail }}</b>
          <p>{{ r.details.step }}</p>
          <small>{{ r.details.end }}<br />{{ r.details.scores }}</small>
        </div>
        <button :disabled="busy" @click="emit('configure', r.index)">
          编辑此方案 ↗
        </button>
      </section>
    </div>
    <p v-if="rows.length === 1">
      想试另一种人数？在开局配置中点「＋ 复制方案」，再修改玩家人数。
    </p>
    <template v-if="d.sequence">
      <fieldset :disabled="busy">
        <Qty v-model="count" :min="1" :max="500">每个方案试几局</Qty>
        <Qty v-model="seed" :min="1" :max="999999">起始种子</Qty>
        <label
          >自动行动方式<select v-model="policy">
            <option value="random">随机行动</option>
            <option value="priority">优先靠前行动</option>
          </select></label
        >
      </fieldset>
      <p>
        种子是随机过程的编号。在同一方案下保持规则、种子和行动方式一致，可以复测同一批对局。无可用行动的比例按每次轮到玩家计算，包含必须行动却卡住的情况。
      </p>
      <p v-if="eligible !== rows.length" class="warn">
        有配置问题的方案会跳过。请检查用牌、起始资源和行动要求。
      </p>
      <div class="actions">
        <button v-if="!busy" class="primary" :disabled="!eligible" @click="run">
          对照试算 · {{ eligible }} 个方案
        </button>
        <button v-else @click="cancel">
          停止 · {{ progress }} / {{ count * eligible }}
        </button>
        <button v-if="results && !saved" @click="save">存入试玩记录</button>
        <button v-if="saved" @click="emit('records')">查看试玩记录</button>
        <button v-if="results" @click="download">导出对照报告</button>
      </div>
      <p v-if="results">
        只有设置了共同失败条件，才会出现共同失败。模拟不能预测真人胜率，待裁定的对局仍需人工判断。
      </p>
    </template>
    <p v-else>先在机制编排中定义一轮能做什么，再回来比较多种人数下的结果。</p>
    <button :disabled="busy" @click="emit('sequence')">查看机制编排 ↗</button>
    <p role="status">{{ status }}</p>
  </dialog>
</template>
<style scoped>
.audit {
  width: min(840px, 95vw);
  max-height: 90dvh;
  overflow: auto;
  padding: clamp(13px, 3vw, 26px);
  border: 0;
  border-radius: 18px;
  color: var(--ink);
  overflow-wrap: anywhere;
}
.audit::backdrop {
  background: #142f2bb0;
}
.exerciseTip {
  background: #fff3db;
  color: #74511c;
  border-radius: 8px;
  padding: 10px;
}
.line {
  justify-content: space-between;
}
.auditHead {
  position: sticky;
  top: calc(-1 * clamp(13px, 3vw, 26px));
  z-index: 2;
  padding-block: 8px;
  background: white;
  border-bottom: 1px solid var(--line);
}
meter {
  display: block;
  width: 100%;
  height: 12px;
  margin: 4px 0 8px;
  accent-color: var(--green);
}
.result small {
  display: block;
  color: #405f55;
  margin-top: 9px;
}
.result b {
  font-size: 13px;
}
h2,
p {
  margin: 0;
}
p {
  font-size: 13px;
  color: #536961;
  margin: 9px 0;
}
.compareGrid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 280px), 1fr));
  gap: 12px;
  margin: 14px 0;
}
section {
  padding: 14px;
  border: 1px solid var(--line);
  border-radius: 14px;
}
.stockline {
  font-weight: 600;
  margin: 8px 0 2px;
}
.result {
  padding: 10px;
  background: #e7f3ed;
  border-radius: 8px;
  margin-bottom: 10px;
}
.result p {
  margin-bottom: 0;
}
.ok {
  color: var(--green);
}
.warn {
  color: #914413;
}
fieldset {
  display: flex;
  flex-wrap: wrap;
  border: 0;
  background: #f4f6f4;
  border-radius: 10px;
  gap: 10px;
  padding: 12px;
  min-width: 0;
}
fieldset :deep(label) {
  flex: 1 1 135px;
  min-width: 0;
  margin: 0;
}
fieldset :deep(input),
select {
  display: block;
  width: 100%;
}
</style>
