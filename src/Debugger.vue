<script setup lang="ts">
import { onMounted, computed, ref, shallowRef, watch } from "vue";
import { advance, available, route, stateFor, type Route } from "./network";
import { piece, type Draft, type Piece } from "./model";
import type { analyze } from "./flow";
import Qty from "./Qty.vue";
const props = defineProps<{
  d: Draft;
  inspect: number;
  rows: ReturnType<typeof analyze>["rows"];
}>();
const emit = defineEmits<{ edit: [p: Piece] }>();
const candidates = computed(() => available(props.d));
const names = computed(
  () => new Map(props.rows.map((r) => [r.p.id, r.p.title || "未命名库存"])),
);
const routes = computed(() => props.d.routes ?? []);
const seed = computed(() => props.d.debugSeed ?? 42);
const trace = shallowRef<ReturnType<typeof advance>[]>([]);
const cursor = ref(0),
  expanded = ref(props.inspect);
onMounted(() => {
  if (props.inspect >= 0)
    document
      .querySelector(".debugger .route[aria-expanded=true]")
      ?.scrollIntoView({ block: "start" });
});
const current = computed(() => trace.value[cursor.value - 1]);
const start = computed(() => stateFor(props.rows, seed.value));
const stock = computed(() => current.value?.stock ?? start.value.stock);
const previous = computed(
  () => trace.value[cursor.value - 2]?.stock ?? start.value.stock,
);
const limit = computed(() =>
  Math.min(
    100,
    Math.floor(50000 / Math.max(1, props.rows.length + routes.value.length)),
  ),
);
const valid = computed(
  () => props.rows.every((r) => r.valid) && limit.value > 0,
);
function reset() {
  trace.value = [];
  cursor.value = 0;
}
watch(
  () => [
    seed.value,
    routes.value,
    props.rows.map((r) => [
      r.p.id,
      r.start,
      r.income,
      r.expense,
      r.valid,
      r.goals.map((g) => g.flow?.amount),
    ]),
  ],
  reset,
  { deep: true },
);
function run(n = 1) {
  const target = Math.min(cursor.value + n, limit.value);
  if (!valid.value) return;
  if (target > trace.value.length) {
    const next = trace.value.slice();
    while (next.length < target)
      next.push(advance(props.rows, routes.value, next.at(-1) ?? start.value));
    trace.value = next;
  }
  cursor.value = target;
}
function activate(a: string, b: string) {
  props.d.routes ??= [];
  props.d.routes.push(route(a, b));
  expanded.value = props.d.routes.length - 1;
}
function reorder(i: number) {
  const rs = routes.value;
  rs.splice(i - 1, 0, ...rs.splice(i, 1));
  expanded.value = i - 1;
}
function describe(r: Route) {
  return (
    (r.name ? r.name + " · " : "") +
    names.value.get(r.from) +
    " → " +
    names.value.get(r.to)
  );
}
function report() {
  const c = current.value!;
  const p = piece(
    "第 " + cursor.value + " 回合 · 转移验证",
    "note",
    50,
    props.d.items.reduce((h, p) => Math.max(h, p.y + 205), 60),
    [
      "随机种子 " + seed.value,
      props.rows
        .map(
          (r, i) =>
            r.p.title +
            " " +
            previous.value[i] +
            " → " +
            stock.value[i] +
            (c.shortage[i] ? "，缺 " + c.shortage[i] : ""),
        )
        .join("，"),
      ...c.events.map(
        (e, i) =>
          describe(routes.value[i]) +
          " · " +
          e.status +
          (e.roll
            ? "（点数 " + e.roll + " / " + routes.value[i].chance + "%）"
            : "，还差 " + e.lack) +
          "，支付 " +
          e.spent +
          " 产出 " +
          e.gain,
      ),
    ].join("\n"),
  );
  p.issue = "待验证";
  props.d.items.push(p);
  emit("edit", p);
}
</script>
<template>
  <article class="debugger">
    <div class="heading">
      <h3>逐回合调试</h3>
      <b>第 {{ cursor }} 回合</b>
    </div>
    <p>
      每轮先产出并扣除固定消耗，库存不足时记缺口，不借贷。再按连线顺序各尝试一次，转入的资源下轮才能使用。目标仅检查余额。
    </p>
    <div class="options">
      <Qty
        :min="1"
        :model-value="seed"
        @update:model-value="(v) => (d.debugSeed = v)"
        >调试种子</Qty
      >
      <button :disabled="!cursor" @click="cursor--">上一步</button>
      <button
        class="primary"
        :disabled="!valid || cursor >= limit"
        @click="run()"
      >
        下一回合
      </button>
      <button :disabled="!valid || cursor >= limit" @click="run(5)">
        推进 5 轮
      </button>
      <button :disabled="!trace.length" @click="reset">重置</button>
    </div>
    <p v-if="!valid" role="alert">请修正库存机制或减少节点后再运行。</p>
    <small v-else-if="cursor >= limit">已到本次调试上限，可回看或重置。</small>
    <input
      v-if="trace.length"
      class="scrub"
      type="range"
      aria-label="回看回合"
      min="0"
      :max="trace.length"
      v-model.number="cursor"
    />
    <div class="stocks">
      <div v-for="(r, i) in rows" :key="r.p.id">
        <div class="heading">
          <button @click="emit('edit', r.p)">
            {{ r.p.title || "库存" }} ↗</button
          ><strong>{{ stock[i] }}</strong>
        </div>
        <small v-if="current"
          >上轮 {{ previous[i] }} · 转入 {{ current.added[i] }} · 净变
          {{ stock[i] - previous[i] }}</small
        >
        <small v-else>开局库存 · 每轮 +{{ r.income }} − {{ r.expense }}</small>
        <b v-if="current?.shortage[i]" class="warn"
          >固定消耗缺 {{ current.shortage[i] }}</b
        >
        <small v-for="g in r.goals" :key="g.id"
          >{{ g.title }} ·
          {{
            g.flow?.amount == null
              ? "待填写"
              : stock[i] >= g.flow.amount
                ? "已达标"
                : "还差 " + (g.flow.amount - stock[i])
          }}</small
        >
      </div>
    </div>
    <h4>资源转移 · {{ routes.length }} 条</h4>
    <p v-if="!routes.length">
      在画板连接两个「初始库存」，再将普通连线设为资源转移。
    </p>
    <button
      v-for="{ s, t } in candidates"
      :key="s.id + '-' + t.id"
      @click="activate(s.id, t.id)"
    >
      启用转移 · {{ s.title }} → {{ t.title }}
    </button>
    <section v-for="(r, i) in routes" :key="i">
      <div class="heading">
        <button
          class="route"
          :aria-expanded="expanded === i"
          @click="expanded = expanded === i ? -1 : i"
        >
          {{ i + 1 }}　{{ describe(r) }}　{{ expanded === i ? "−" : "＋" }}
        </button>
        <b>{{ r.cost }} 换 {{ r.gain }} · {{ r.chance }}%</b>
      </div>
      <template v-if="current?.events[i]">
        <div
          class="event"
          :class="{ miss: current.events[i].status !== '成功' }"
        >
          <b>{{ current.events[i].status }}</b>
          <span v-if="current.events[i].roll"
            >点数 {{ current.events[i].roll }} · 支付
            {{ current.events[i].spent }} · 转入
            {{ current.events[i].gain }}</span
          >
          <span v-else>距离触发还差 {{ current.events[i].lack }}</span>
        </div>
      </template>
      <div v-if="expanded === i" class="edit">
        <label
          >连线名称<input maxlength="40" placeholder="如 冶炼" v-model="r.name"
        /></label>
        <div class="params">
          <Qty v-model="r.threshold">触发门槛</Qty>
          <Qty :min="1" v-model="r.cost">支付数量</Qty>
          <Qty :min="1" v-model="r.gain">成功产出</Qty>
          <Qty v-model="r.chance" :max="100">成功率 %</Qty>
          <Qty v-model="r.miss">失败产出</Qty>
        </div>
        <small
          >来源余额须同时满足门槛和支付数量。掷
          1–100，点数不高于成功率即成功。失败产出为零时不扣款，否则支付同样数量。</small
        >
        <div class="options">
          <button @click="[r.from, r.to] = [r.to, r.from]">反转方向</button>
          <button v-if="i" @click="reorder(i)">提前结算</button>
          <button
            class="danger"
            @click="
              routes.splice(i, 1);
              expanded = -1;
            "
          >
            恢复普通连线
          </button>
        </div>
      </div>
    </section>
    <div class="options" v-if="cursor">
      <button @click="report">保存本轮为试玩问题</button>
    </div>
    <small
      >修改机制或种子后从开局重新调试。下方固定收支与概率分析独立计算，不计入转移。</small
    >
  </article>
</template>
<style scoped>
.debugger {
  margin: 0 0 16px;
  overflow-wrap: anywhere;
}
.heading,
.options,
.event {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}
.heading {
  justify-content: space-between;
}
.heading h3 {
  margin: 0;
}
.heading > b,
.event {
  color: #146454;
  font-size: 13px;
}
.options {
  margin: 12px 0;
}
.options :deep(label) {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 0;
}
.options :deep(input) {
  width: 72px;
  margin: 0;
}
.stocks,
.params {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 145px), 1fr));
  gap: 8px;
}
.stocks > div {
  padding: 12px;
  background: #edf5ef;
  border-radius: 12px;
}
.stocks button,
.route {
  border: none;
  background: none;
  padding: 4px 0;
  text-align: left;
  font-weight: 600;
  white-space: normal;
  overflow-wrap: anywhere;
  max-width: 100%;
}
strong {
  font-size: 23px;
}
small {
  display: block;
  line-height: 1.6;
}
section {
  border-top: 1px solid #dae6dd;
  padding: 10px 0;
}
.edit {
  padding: 10px;
  background: #f5f8f6;
  border-radius: 10px;
}
.params label {
  margin: 0;
}
.event {
  padding: 6px 10px;
  background: #e6f6ee;
  border-radius: 8px;
  margin: 6px 0;
}
.miss {
  color: #8e511a;
  background: #fff0dc;
}
.scrub {
  width: 100%;
  accent-color: #196650;
  padding: 0;
  margin: 4px 0 13px;
}
</style>
