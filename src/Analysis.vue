<script setup lang="ts">
import { computed, watch, ref, onBeforeUnmount } from "vue";
import { editorContext } from "./editorContext";
import { stacks, pileName } from "./engine";
import { deck, type Trial } from "./design";
import { currentSetup } from "./setup";
import { type Draft } from "./model";
import { dice, hand, routes } from "./analysis";
import { trialDraft } from "./handoff";
import { startCoins } from "./setup";
import Qty from "./Qty.vue";
const props = defineProps<{ d: Draft }>();
const emit = defineEmits<{ checkpoint: []; go: [number] }>();
const panel = ref<HTMLDetailsElement>();
const expanded = !!editorContext(props.d).analysisOpen;
onBeforeUnmount(() => {
  const view=editorContext(props.d);
  view.analysisOpen=panel.value?.open;
  view.lab={title:title.value,compare:compare.value};
});
const sides = ref(6),
  count = ref(2),
  threshold = ref(7),
  n = ref(2),
  hits = ref(1),
  cost = ref(1),
  gain = ref(2);
const pile = ref(""),
  groups = computed(() => stacks(props.d));
const cards = computed(() =>
  deck(props.d).filter((v) => !pile.value || pileName(v.p) === pile.value),
);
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
const fields = {
  active,
  sides,
  count,
  threshold,
  n,
  hits,
  cost,
  gain,
  chosen,
  pile,
  src,
  dst,
};
const compare = ref(editorContext(props.d).lab?.compare??""),
  title = ref(editorContext(props.d).lab?.title??"");
function restore(t: Trial, before = "") {
  for (const key of Object.keys(fields) as (keyof Trial)[])
    fields[key].value = key === "chosen" ? [...t.chosen] : (t[key] ?? "");
  compare.value = before;
}
if (props.d.analysisState) restore(props.d.analysisState);
const trial = computed(
  () =>
    Object.fromEntries(
      Object.entries(fields).map(([k, r]) => [k, r.value]),
    ) as Trial,
);
watch(trial, (v) => (props.d.analysisState = JSON.parse(JSON.stringify(v))), {
  deep: true,
  flush: "sync",
});
const invalid = computed(
  () =>
    (active.value === 1 &&
      (!target.value ||
        chosen.value.some((id) => !cards.value.some((v) => v.p.id === id)) ||
        draw.value === undefined)) ||
    (active.value === 2 &&
      ![src.value, dst.value].every((id) =>
        props.d.items.some((p) => p.id === id),
      )),
);
const result = computed(() => {
  switch (active.value) {
    case 0:
      return [
        count.value + "D" + sides.value + " ≥ " + threshold.value,
        pct(roll.value.chance) + " · 期望 " + roll.value.mean,
      ];
    case 1:
      return [
        cards.value
          .filter((r) => chosen.value.includes(r.p.id))
          .map((r) => r.p.title + "×" + r.total)
          .join("、") +
          " · 从 " +
          total.value +
          " 张抽 " +
          n.value +
          " 张，目标 " +
          target.value +
          " 张，至少 " +
          hits.value +
          " 张",
        !chosen.value.length
          ? "请选择目标牌"
          : chosen.value.some((id) => !cards.value.some((v) => v.p.id === id))
            ? "目标牌已移除，请重选"
            : draw.value === undefined
              ? "请检查牌库与手牌数量"
              : pct(draw.value),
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
function takeToPlay(tool:number) {
  if (invalid.value) return;
  const scope = active.value === 1 ? (pile.value || "全部卡牌") + " · " : "";
  const text = trialDraft(props.d, tabs[active.value], scope + result.value.join(" → "));
  if (text !== props.d.playDraft) {
    emit("checkpoint");
    props.d.playDraft = text;
  }
  emit("go", tool);
  emit("checkpoint");
}
function freeze() {
  (props.d.studies ??= []).unshift({
    name: title.value || tabs[active.value],
    trial: JSON.parse(JSON.stringify(trial.value)),
    inputs:
      (active.value === 1 ? (pile.value || "全部卡牌") + " · " : "") +
      (currentSetup(props.d)?.name ?? "默认") +
      " · " +
      result.value[0],
    result: result.value[1],
    at: Date.now(),
  });
}
</script>
<template>
  <details id="labAnalysis" class="studioBox" ref="panel" :open="expanded">
    <summary>专项分析 · 骰子、牌库、路线与行动</summary>
    <div class="actions">
      <button :data-studio="v"
        v-for="(v, i) in tabs"
        :key="v"
        :aria-pressed="active===i"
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
      ><p>按当前开局方案的单桌牌库，不放回抽取。</p>
      <label
        >计算范围<select
          aria-label="试算牌堆"
          v-model="pile"
          @change="chosen = []"
        >
          <option value="">全部卡牌</option>
          <option v-if="pile && !groups.has(pile)" :value="pile">
            已移除 · {{ pile }}
          </option>
          <option v-for="k in groups.keys()" :key="k">{{ k }}</option>
        </select></label
      >
      <button @click="chosen = []" v-if="chosen.length">清空目标牌</button>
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
    <p v-if="active === 1 && !invalid">
      手牌敏感度 ·
      <small
        v-for="i in [n - 2, n - 1, n, n + 1, n + 2].filter(
          (x) => x > 0 && x <= Math.min(total, 200),
        )"
        :key="i"
        >{{ i }} 张 {{ pct(hand(total, target, i, hits) ?? 0) }}　</small
      >
    </p>
    <p v-if="compare">原快照 · {{ compare }}</p>
    <p>{{ result[0] }}</p>
    <strong>{{ result[1] }}</strong
    >　<input
      aria-label="试算名称"
      placeholder="命名这次试算"
      v-model="title"
    /><button data-studio="保存试算快照" :disabled="invalid" @click="freeze">保存试算快照</button>
    <button data-studio="带到试玩" :disabled="invalid" @click="takeToPlay(5)">带到试玩</button>
    <button :disabled="invalid" @click="takeToPlay(10)">带到桌面试摆</button>
    <p v-for="v in d.studies" :key="v.at">
      <button
        v-if="v.trial"
        @click="restore(v.trial, v.inputs + ' → ' + v.result)"
      >
        按现状重算</button
      >{{ v.name }} · {{ v.inputs }} → {{ v.result }}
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
