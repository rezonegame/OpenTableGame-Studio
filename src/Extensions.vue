<script setup lang="ts">
import { localStorage } from "./storage.ts";
import { computed, ref } from "vue";
import Qty from "./Qty.vue";
import type { Draft } from "./model";
import { output } from "./io";
import { parseCalculator, calculate, type Calculator } from "./extensions";
const props = defineProps<{ d: Draft }>();
const key = "otgs.calc.v1",
  message = ref(""),
  input = ref<HTMLInputElement>(),
  list = ref<Calculator[]>([]),
  pending = ref<Calculator>();
try {
  list.value = (
    JSON.parse(localStorage.getItem(key) ?? "[]") as Calculator[]
  ).map((c) => parseCalculator(JSON.stringify(c)));
} catch {
  message.value = "本机工具列表异常";
}
const example = {
  format: "otgs.calc/1",
  id: "turns",
  title: "预计每人行动数",
  inputs: [
    { label: "每轮分钟", value: 8 },
    { label: "总分钟", value: 60 },
    { label: "每人每轮行动", value: 2 },
  ],
  steps: [
    ["/", 1, 0],
    ["floor", 3, 3],
    ["*", 4, 2],
  ],
  unit: "次",
};
const index = ref(0),
  tool = computed(() => list.value[index.value]);
async function load() {
  const f = input.value!.files?.[0];
  input.value!.value = "";
  if (!f) return;
  try {
    if (f.size > 32768) throw Error("定义文件超过 32 KB");
    pending.value = parseCalculator(await f.text());
    message.value = "";
  } catch (e) {
    message.value = String(e);
  }
}
function commit(c: Calculator, remove = false) {
  const rest = list.value.filter((v) => v.id !== c.id);
  if (!remove) rest.unshift(c);
  try {
    localStorage.setItem(key, JSON.stringify(rest));
    index.value = 0;
    list.value = rest;
    pending.value = undefined;
  } catch (e) {
    message.value = String(e);
  }
}
function record(c: Calculator) {
  (props.d.studies ??= []).unshift({
    at: Date.now(),
    name: c.title,
    inputs: c.inputs.map((v) => v.label + " " + v.value).join(" · "),
    result: calculate(c),
  });
}
</script>
<template>
  <details class="studioBox">
    <summary>本地计算工具 · {{ list.length }}</summary>
    <p>
      工具包只包含参数与运算，无脚本、文件访问或网络权限。工具保存在本机，计算快照随文档保存。
    </p>
    <div class="actions">
      <button @click="pending = parseCalculator(JSON.stringify(example))">
        试用行动数工具
      </button>
      <button @click="input?.click()">导入计算工具</button>
      <button
        @click="output('turns.calc', 'json', JSON.stringify(example, null, 2))"
      >
        导出定义示例
      </button>
    </div>
    <input hidden type="file" ref="input" accept=".json" @change="load" />
    <p role="status">{{ message }}</p>
    <div v-if="pending">
      <b>{{ pending.title }}</b> ·
      {{ pending.inputs.map((q) => q.label).join("、") }} ·
      {{ pending.steps.length }} 步
      <button @click="commit(pending)">
        {{
          list.some((v) => v.id === pending?.id) ? "替换同名 ID" : "安装工具"
        }}</button
      ><button @click="pending = undefined">取消</button>
    </div>
    <template v-if="tool"
      ><select v-model="index" aria-label="本机计算工具">
        <option v-for="(c, i) in list" :key="c.id" :value="i">
          {{ c.title }}
        </option>
      </select>
      <div class="actions">
        <Qty v-for="(q, i) in tool.inputs" :key="i" v-model="q.value">{{
          q.label
        }}</Qty>
      </div>
      <strong>{{ calculate(tool) }}</strong>
      <button @click="record(tool)">加入试算快照</button>
      <button @click="commit(tool, true)">移除本机工具</button></template
    >
  </details>
</template>
