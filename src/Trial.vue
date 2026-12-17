<script setup lang="ts">
import { computed } from "vue";
import type { Draft } from "./model";
import type { analyze } from "./flow";
import { estimate } from "./trial";
import Qty from "./Qty.vue";
const props = defineProps<{
  d: Draft;
  rows: ReturnType<typeof analyze>["rows"];
}>();
const eligible = computed(() =>
  props.rows.filter((r) => r.valid && r.net >= 0 && r.goals.length),
);
const available = computed(() =>
  eligible.value.filter(
    (r) => !props.d.trial?.entries.some((e) => e.pool === r.p.id),
  ),
);
function add() {
  const r = available.value[0];
  if (!r) return;
  const t = (props.d.trial ??= { rounds: 3, entries: [] });
  t.entries.push({ pool: r.p.id, goal: r.goals[0].id, chance: 50, extra: 1 });
}
function changeTarget(e: TrialEntry, ev: Event) {
  const id = (ev.target as HTMLSelectElement).value;
  const r = eligible.value.find((r) => r.goals.some((g) => g.id === id));
  if (r) {
    e.goal = id;
    e.pool = r.p.id;
  }
}
type TrialEntry = NonNullable<Draft["trial"]>["entries"][number];
const chance = computed(() =>
  props.d.trial ? estimate(props.rows, props.d.trial) : null,
);
const label = computed(() => {
  const n = chance.value;
  if (n === null) return "请检查目标和库存";
  if (n > 0 && n < 0.00005) return "<0.01%";
  if (n < 1 && n > 0.99995) return ">99.99%";
  return (n * 100).toFixed(2) + "%";
});
</script>
<template>
  <article>
    <h3>联合支付 · 随机产出</h3>
    <p>
      各库存每轮独立判定一次额外产出。选择每种资源要满足的目标，计算指定回合结束时同时付得起的概率。只支持每轮固定净变化非负的库存。
    </p>
    <template v-if="d.trial?.entries.length">
      <Qty v-model="d.trial.rounds" :min="1" :max="100">回合数</Qty>
      <section v-for="(e, i) in d.trial.entries" :key="e.pool">
        <label
          >支付目标<select :value="e.goal" @change="changeTarget(e, $event)">
            <optgroup
              v-for="r in eligible.filter(
                (r) => r.p.id === e.pool || available.includes(r),
              )"
              :key="r.p.id"
              :label="r.p.title"
            >
              <option v-for="g in r.goals" :key="g.id" :value="g.id">
                {{ r.p.title }} · {{ g.title }} × {{ g.flow?.amount }}
              </option>
            </optgroup>
          </select></label
        >
        <div class="line">
          <Qty v-model="e.chance" :max="100">触发概率 %</Qty
          ><Qty v-model="e.extra">额外数量</Qty
          ><button @click="d.trial.entries.splice(i, 1)">移除</button>
        </div>
      </section>
      <p>第 {{ d.trial.rounds }} 回合具备全部资源的概率</p>
      <strong>{{ label }}</strong>
    </template>
    <div>
      <button v-if="available.length" @click="add">
        {{ d.trial?.entries.length ? "再加一种资源" : "开始试算" }}
      </button>
    </div>
  </article>
</template>
<style scoped>
section {
  background: #edf5ef;
  padding: 8px 14px;
  border-radius: 10px;
  margin: 10px 0;
}
.line button {
  flex: none;
}
select {
  width: 100%;
  display: block;
  padding: 8px;
  border-radius: 8px;
  border: 1px solid #cadcd1;
  font: inherit;
  color: inherit;
}
strong {
  display: block;
  margin-bottom: 12px;
  font-size: 24px;
}
</style>
