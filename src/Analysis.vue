<script setup lang="ts">
import { computed, ref } from "vue";
import { manifest, type Draft } from "./model";
import { dice, hand, routes } from "./analysis";
import { startCoins } from "./setup";
import Qty from "./Qty.vue";
const props = defineProps<{ d: Draft }>();
const sides = ref(6),
  count = ref(2),
  threshold = ref(7),
  n = ref(2),
  hits = ref(1),
  cost = ref(1),
  gain = ref(2);
const cards = computed(() => manifest(props.d).filter((r) => r.total > 0));
const chosen = ref<string[]>([]),
  src = ref(props.d.items[0]?.id ?? ""),
  dst = ref(props.d.items.at(-1)?.id ?? "");
const pct = (n: number) => (100 * n).toFixed(2) + "%";
const roll = computed(() => dice(sides.value, count.value, threshold.value));
const total = computed(() => cards.value.reduce((s, v) => s + v.total, 0)),
  target = computed(() =>
    cards.value
      .filter((v) => chosen.value.includes(v.p.id))
      .reduce((s, v) => s + v.total, 0),
  );
const draw = computed(() =>
  hand(total.value, target.value, n.value, hits.value),
);
const path = computed(() => routes(props.d, src.value, dst.value));
const active = ref(0),
  tabs = ["骰子分布", "实际牌库", "路线与反馈", "行动效率"];
const result = computed(() => {
  switch (active.value) {
    case 0:
      return [
        count.value + "D" + sides.value + " ≥ " + threshold.value,
        pct(roll.value.chance) + " · 期望 " + roll.value.mean,
      ];
    case 1:
      return [
        "从 " +
          total.value +
          " 张抽 " +
          n.value +
          " 张，目标 " +
          target.value +
          " 张，至少 " +
          hits.value +
          " 张",
        draw.value === undefined ? "请检查牌库与手牌数量" : pct(draw.value),
      ];
    case 2:
      return [
        props.d.items.find((p) => p.id === src.value)?.title +
          " → " +
          props.d.items.find((p) => p.id === dst.value)?.title,
        "最短 " +
          (path.value.distance ?? "不可达") +
          " · " +
          (path.value.cycle ? "可回到起点" : "无返回路径") +
          " · 未触达 " +
          path.value.unreachable +
          " 个对象",
      ];
    default:
      return [
        "每 " +
          cost.value +
          " 行动产出 " +
          gain.value +
          " 资源 · 起始 " +
          startCoins(props.d),
        "每行动 " + (gain.value / cost.value).toFixed(2) + " 资源",
      ];
  }
});
function freeze() {
  (props.d.studies ??= []).unshift({
    name: tabs[active.value],
    inputs: result.value[0],
    result: result.value[1],
    at: Date.now(),
  });
}
</script>
<template>
  <details class="studioBox">
    <summary>专项分析 · 骰子、牌库、路线与行动</summary>
    <div class="actions">
      <button
        v-for="(v, i) in tabs"
        :key="v"
        :class="{ primary: active === i }"
        @click="active = i"
      >
        {{ v }}
      </button>
    </div>
    <template v-if="active === 0"
      ><div class="actions">
        <Qty v-model="count" :min="1" :max="20">骰子数</Qty
        ><Qty v-model="sides" :min="2" :max="100">面数</Qty
        ><Qty v-model="threshold" :min="1" :max="2000">点数和至少</Qty>
      </div>
      <p>独立等概率骰。每栏为一个点数总和，悬停查看概率。</p>
      <div v-if="roll.dist.length < 180" class="hist">
        <i
          v-for="(v, i) in roll.dist"
          :key="i"
          :title="i + ' 点 · ' + pct(v)"
          :style="{ height: (v / Math.max(...roll.dist)) * 100 + '%' }"
        ></i></div
    ></template>
    <template v-else-if="active === 1"
      ><p>按当前清单的卡牌总量，不放回抽取。多桌模式下请先切到单桌。</p>
      <label v-for="{ p, total } in cards" :key="p.id"
        ><input
          type="checkbox"
          style="width: auto"
          v-model="chosen"
          :value="p.id"
        />
        {{ p.title }} × {{ total }}</label
      >
      <div class="actions">
        <Qty v-model="n" :max="200">手牌张数</Qty
        ><Qty v-model="hits" :max="200">至少命中</Qty>
      </div></template
    >
    <template v-else-if="active === 2"
      ><p>按画板有向连线检查可达性。返回路径表示潜在循环，需结合规则判断。</p>
      <div class="actions">
        <select v-model="src" aria-label="路线起点">
          <option v-for="p in d.items" :key="p.id" :value="p.id">
            {{ p.title }}
          </option>
        </select>
        <select v-model="dst" aria-label="路线终点">
          <option v-for="p in d.items" :key="p.id" :value="p.id">
            {{ p.title }}
          </option>
        </select>
      </div>
      <p>
        可达但无后续的非终点　{{
          d.items
            .filter((p) => path.dead.includes(p.id))
            .map((p) => p.title)
            .join("、") || "无"
        }}
      </p></template
    >
    <template v-else
      ><div class="actions">
        <Qty v-model="cost" :min="1">行动成本</Qty
        ><Qty v-model="gain">资源收益</Qty>
      </div>
      <p v-for="i in 5" :key="i">
        价格 {{ d.price + i - 3 > 0 ? d.price + i - 3 : "—" }}　{{
          d.price + i - 3 > 0
            ? Math.floor((startCoins(d) + gain) / (d.price + i - 3)) +
              " 次交易（行动后）"
            : ""
        }}
      </p></template
    >
    <p>{{ result[0] }}</p>
    <strong>{{ result[1] }}</strong
    >　<button @click="freeze">保存试算快照</button>
    <p v-for="v in d.studies" :key="v.at">
      {{ v.name }} · {{ v.inputs }} → {{ v.result }}
    </p>
  </details>
</template>
<style scoped>
.hist {
  height: 78px;
  display: flex;
  align-items: end;
  gap: 2px;
}
.hist i {
  background: #338678;
  flex: 1;
  border-radius: 3px 3px 0 0;
}
</style>
