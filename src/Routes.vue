<script setup lang="ts">
import { ref, computed, watch } from "vue";
import { simulate, type Sequence, type Scenario, type Trace } from "./engine";
import Qty from "./Qty.vue";
const props = defineProps<{
  s: Sequence;
  c: Scenario;
  run: Trace;
  scores: number[];
}>();
const emit = defineEmits<{ resume: [trace: Trace] }>();
const label = ref(""),
  position = ref(0),
  selected = ref(-1);
const count = computed(() => props.run.choices.length);
watch(
  [() => props.run, count],
  () => {
    position.value = count.value;
  },
  { immediate: true },
);
const routes = computed(() => props.s.branches ?? []);
const base = computed(() => routes.value[selected.value]);
const preview = computed(() => {
  const t = base.value;
  if (!t || t.key !== props.run.key) return;
  const g = simulate(props.c, t.seed, t.choices, undefined, t.bonus);
  return g.invalid ? undefined : g;
});
const full = computed(() => routes.value.length >= 12);
function save() {
  if (full.value) return;
  const name = label.value.trim() || "路线 " + (routes.value.length + 1);
  props.s.branches ??= [];
  props.s.branches.push({
    name,
    key: props.run.key,
    seed: props.run.seed,
    choices: [...props.run.choices],
    bonus: props.run.bonus?.slice(),
  });
  selected.value = props.s.branches.length - 1;
  label.value = "";
}
function fork() {
  if (full.value || position.value >= count.value) return;
  save();
  emit("resume", {
    key: props.run.key,
    seed: props.run.seed,
    choices: props.run.choices.slice(0, position.value),
  });
}
function restore() {
  const t = base.value;
  if (
    !t ||
    !preview.value ||
    !confirm("用「" + t.name + "」替换当前推演？如需保留当前路线，请先另存。")
  )
    return;
  emit("resume", {
    key: t.key,
    seed: t.seed,
    choices: t.choices.slice(),
    bonus: t.bonus?.slice(),
  });
}
function drop() {
  if (
    base.value &&
    confirm("移除保存的路线「" + base.value.name + "」？当前推演不变。")
  ) {
    routes.value.splice(selected.value, 1);
    selected.value = -1;
  }
}
</script>
<template>
  <details class="studioBox routes">
    <summary>
      推演分支 · {{ routes.length }} / 12
      <small>保留原线，回到任一步重新选择</small>
    </summary>
    <div class="actions">
      <input
        aria-label="路线名称"
        maxlength="64"
        v-model="label"
        placeholder="路线名称，如优先修堤"
      />
      <button :disabled="full" @click="save">保存当前路线</button>
    </div>
    <div class="actions">
      <input
        aria-label="回到第几步"
        type="range"
        v-model.number="position"
        min="0"
        :max="count"
      />
      <Qty v-model="position" :max="count">保留前几步</Qty>
      <button
        class="primary"
        :disabled="full || position >= count"
        @click="fork"
      >
        保存原线并从第 {{ position }} 步分支
      </button>
    </div>
    <small v-if="full">已达上限，可先移除不用的路线。</small>
    <div class="actions" v-if="routes.length">
      <select aria-label="对照路线" v-model="selected">
        <option :value="-1">选择对照路线</option>
        <option v-for="(r, i) in routes" :key="i" :value="i">
          {{ r.name }} · {{ r.choices.length }} 步 · 种子 {{ r.seed }}
        </option>
      </select>
      <button v-if="base" :disabled="!preview" @click="restore">
        切换到此路线
      </button>
      <button v-if="base" class="danger" @click="drop">移除路线</button>
    </div>
    <template v-if="preview"
      ><p>
        对照路线 · 第 {{ preview.round }} 轮 · {{ preview.verdict || "推演中" }}
      </p>
      <div class="actions">
        <b v-for="(v, i) in scores" :key="i"
          >P{{ i + 1 }}　{{ preview.scores[i] }} → {{ v }}（{{
            v > preview.scores[i] ? "+" : ""
          }}{{ v - preview.scores[i] }}）</b
        >
      </div>
      <small
        >对照分 → 当前分（差值）。进度或裁定不同时仅作参考。</small
      ></template
    >
    <p v-else-if="base">
      该路线与当前配置不匹配。请恢复原开局、规则与牌堆再比较。
    </p>
  </details>
</template>
<style scoped>
.routes {
  margin: 10px 0;
  font-size: 13px;
}
.routes summary {
  cursor: pointer;
  color: #174e47;
  font-weight: 650;
}
.routes small {
  color: #526f69;
  font-weight: 400;
}
.routes .actions {
  align-items: end;
  margin: 10px 0;
  flex-wrap: wrap;
}
.routes input[type="range"] {
  flex: 1;
  min-width: 90px;
  accent-color: #10725b;
  align-self: center;
}
.routes :deep(input[type="number"]) {
  display: block;
  width: 80px;
}
.routes select,
.routes input {
  max-width: 100%;
}
.routes b {
  padding: 6px 9px;
  border-radius: 6px;
  background: #eaf4ee;
}
</style>
