<script setup lang="ts">
import { computed, shallowRef, ref, watch } from "vue";
import { compare, summary } from "./compare";
import type { analyze } from "./flow";
import { piece, type Draft, type Piece } from "./model";
import Qty from "./Qty.vue";
import { output } from "./io";
const props = defineProps<{
  d: Draft;
  rows: ReturnType<typeof analyze>["rows"];
}>();
const emit = defineEmits<{ edit: [p: Piece] }>();
const goals = computed(() =>
  props.rows.flatMap((r) =>
    r.goals.map((g) => ({ id: g.id, title: r.p.title + " / " + g.title })),
  ),
);
const cfg = computed(() => props.d.experiment);
const result = shallowRef<ReturnType<typeof compare>>(),
  error = ref("");
const vars = computed(() => props.d.variables ?? []);
function begin() {
  const first = vars.value[0];
  props.d.experiment = {
    variable: first.name,
    a: first.value,
    b: first.value > 0 ? first.value - 1 : 1,
    seed: props.d.debugSeed ?? 42,
    rounds: 5,
    goal: goals.value[0].id,
  };
}
function choose() {
  const c = cfg.value!,
    v = vars.value.find((x) => x.name === c.variable);
  if (v) {
    c.a = v.value;
    c.b = v.value > 0 ? v.value - 1 : 1;
  }
}
watch(
  () =>
    cfg.value && [
      props.d.id,
      props.d.variables,
      props.d.routes,
      props.d.links,
      props.d.items.map((p) => [p.id, p.title, p.flow]),
      props.d.setup,
      props.d.price,
      props.d.coins,
      cfg.value,
    ],
  () => {
    result.value = undefined;
    error.value = "";
  },
  { deep: true },
);
function run() {
  result.value = undefined;
  error.value = "";
  try {
    result.value = compare(props.d, cfg.value!);
  } catch (e) {
    error.value = (e as Error).message;
  }
}
function record() {
  const r = result.value!;
  const p = piece(
    "对照试玩 · " + r.config.variable,
    "note",
    50,
    props.d.items.reduce((n, t) => Math.max(n, t.y + 205), 70),
    "实测两组首次达标的回合，记录造成差异的决定。\n\n模型试算\n" + summary(r),
  );
  p.issue = "待验证";
  props.d.items.push(p);
  emit("edit", p);
}
async function download() {
  try {
    await output(
      "对照试算",
      "md",
      "# 对照试算\n\n" +
        summary(result.value!).replaceAll("\n", "\n\n") +
        "\n\n| 首次达标回合 | A 组局数 | B 组局数 |\n| --- | ---: | ---: |\n" +
        result
          .value!.a.first.map(
            (n, i) =>
              "| " +
              (i || "开局") +
              " | " +
              n +
              " | " +
              result.value!.b.first[i] +
              " |",
          )
          .join("\n") +
        "\n" +
        "\n\n按整轮结算后的首次达标统计，含开局。均值只计算达标局。\n",
    );
  } catch (e) {
    error.value = String(e);
  }
}
</script>
<template>
  <article class="compare">
    <h3>机制对照试算</h3>
    <p>
      只改一个共享变量，用同一批起始种子比较两组首次达标的回合。计入资源转移与概率分支，试算不会改写实际变量。
    </p>
    <p v-if="!vars.length || !goals.length">
      先将共享变量绑定到机制数量，并将目标连到库存。可打开「陶器工坊」示例练习。
    </p>
    <button v-else-if="!cfg" @click="begin">配置 A/B 对照</button>
    <template v-else>
      <div class="pair">
        <label
          >对照变量<select v-model="cfg.variable" @change="choose">
            <option v-for="v in vars" :key="v.name">{{ v.name }}</option>
          </select></label
        >
        <label
          >观察目标<select v-model="cfg.goal">
            <option v-for="g in goals" :key="g.id" :value="g.id">
              {{ g.title }}
            </option>
          </select></label
        >
      </div>
      <div class="pair numbers">
        <Qty v-model="cfg.a">A 组数值</Qty><Qty v-model="cfg.b">B 组数值</Qty>
        <Qty v-model="cfg.rounds" :min="1" :max="100">观察轮数</Qty>
        <Qty v-model="cfg.seed" :min="1">对照种子</Qty>
      </div>
      <button class="primary" @click="run">运行对照</button>
      <p v-if="error" class="warn" role="alert">{{ error }}</p>
      <section v-if="result">
        <h4>{{ result.title }} · 截至第 {{ result.config.rounds }} 回合</h4>
        <div v-for="(r, i) in [result.a, result.b]" :key="i" class="metric">
          <div>
            <b
              >{{ i ? "B" : "A" }} 组　{{ result.config.variable }} =
              {{ r.value }}</b
            ><strong>{{ (r.rate * 100).toFixed(1) }}%</strong>
          </div>
          <div class="bar">
            <i
              :style="{
                width: r.rate * 100 + '%',
                background: i ? '#a6562f' : '#217563',
              }"
            ></i>
          </div>
          <small
            >达标 {{ r.count }} / {{ result.runs }} 局 · 需求 {{ r.cost }} ·
            首次达标平均回合 {{ r.mean?.toFixed(2) ?? "无" }} · 期末平均库存
            {{ r.stock.toFixed(2) }}</small
          >
        </div>
        <details>
          <summary>逐轮查看首次达标局数</summary>
          <div class="rounds">
            <table>
              <thead>
                <tr>
                  <th>回合</th>
                  <th>A 组</th>
                  <th>B 组</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="(n, i) in result.a.first" :key="i">
                  <td>{{ i || "开局" }}</td>
                  <td>{{ n }}</td>
                  <td>{{ result.b.first[i] }}</td>
                </tr>
                <tr>
                  <td>未达标</td>
                  <td>{{ result.runs - result.a.count }}</td>
                  <td>{{ result.runs - result.b.count }}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </details>
        <p>
          包含开局和每轮结算时达到目标的局。首次达标均值只统计达标局。每组最多
          200 局，无随机分支时只算一局。此处不模拟玩家策略或下方联合支付。
        </p>
        <div class="actions">
          <button @click="record">建立对照试玩问题</button
          ><button @click="download">导出试算 Markdown</button>
        </div>
      </section>
    </template>
  </article>
</template>
<style scoped>
summary {
  cursor: pointer;
  color: #155c4a;
  font-weight: 600;
}
.rounds {
  max-height: 240px;
  overflow: auto;
}
table {
  width: 100%;
  border-collapse: collapse;
  font-variant-numeric: tabular-nums;
}
td,
th {
  border-bottom: 1px solid #d5e7df;
  text-align: right;
  padding: 6px;
}
td:first-child,
th:first-child {
  text-align: left;
}

.compare {
  white-space: normal;
  margin: 14px 0;
  overflow-wrap: anywhere;
}
.pair {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
}
.numbers {
  grid-template-columns: repeat(auto-fit, minmax(100px, 1fr));
}
select {
  display: block;
  width: 100%;
  background: white;
  border-radius: 8px;
  border: 1px solid #c1d5cb;
  padding: 8px;
  margin: 6px 0;
  color: inherit;
}
.metric {
  padding: 14px;
  background: #f1f6f4;
  border-radius: 10px;
  margin: 10px 0;
}
.metric > div {
  display: flex;
  justify-content: space-between;
}
.bar {
  background: #d9e5df;
  height: 8px;
  border-radius: 5px;
  overflow: hidden;
  margin: 9px 0;
}
</style>
