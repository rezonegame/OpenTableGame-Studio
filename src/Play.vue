<script setup lang="ts">
import { ref, onUnmounted, computed } from "vue";
import { output } from "./io";
import { currentSetup } from "./setup";
import { label } from "./production";
import type { Draft } from "./model";
import { describe } from "./setup";
const props = defineProps<{ d: Draft }>();
const title = ref(""),
  batch = ref(""),
  now = ref(Date.now()),
  recent = computed(() => props.d.sessions?.[0]);
const elapsed = (n: number) =>
  Math.floor(n / 60000) + " 分 " + Math.floor((n / 1000) % 60) + " 秒";
const clock = setInterval(() => {
  if (recent.value && !recent.value.end) now.value = Date.now();
}, 1000);
onUnmounted(() => clearInterval(clock));
const pool = computed(
    () => props.d.runs?.filter((r) => r.done && !r.archive) ?? [],
  ),
  extra = ref<string[]>([]);
const main = computed(() => pool.value.find((r) => r.id === batch.value));
const others = computed(() =>
  pool.value.filter((r) => r.kind !== main.value?.kind),
);
const selected = computed(() =>
  main.value
    ? [main.value, ...others.value.filter((r) => extra.value.includes(r.id))]
    : [],
);
const summary = computed(() =>
  selected.value.map((r) => label(r) + " · " + (r.config || "默认")),
);
const rounds = () =>
  recent.value?.events.filter((e) => e.name === "新回合").length ?? 0;
function report() {
  const d = props.d;
  return output(
    d.title + "-试玩",
    "md",
    [...d.plays]
      .map(
        (v) =>
          "## " +
          new Date(v.date).toLocaleString() +
          " · " +
          (v.configuration ?? "默认") +
          " · 价格 " +
          v.price +
          "\n\n" +
          v.text,
      )
      .join("\n\n"),
  );
}
function start() {
  const d = props.d;
  now.value = Date.now();
  (d.sessions ??= []).unshift({
    title: title.value || "自由试玩",
    batch: batch.value,
    start: now.value,
    price: main.value?.price ?? d.price,
    batches: summary.value,
    scores: Array.from(
      { length: main.value?.players ?? currentSetup(d)?.players ?? 4 },
      () => 0,
    ),
    config: main.value
      ? main.value.config || "默认"
      : d.setup
        ? describe(d.setup)
        : "默认",
    events: [],
  });
}
function mark(name: string) {
  const s = recent.value;
  if (s && !s.end) s.events.push({ at: Date.now(), name });
}
function stop() {
  const d = props.d,
    s = recent.value!;
  s.end = Date.now();
  const info = d.runs?.find((r) => r.id === s.batch);
  d.plays.unshift({
    configuration: s.config,
    date: s.end,
    price: s.price,
    text: [
      s.title,
      elapsed(s.end - s.start),
      s.batches?.length
        ? s.batches.join("\n")
        : info
          ? label(info)
          : "未指定批次",
      ...(s.scores?.length ? ["得分 " + s.scores.join(" / ")] : []),
      ...s.events.map((e) => elapsed(e.at - s.start) + " · " + e.name),
    ].join("\n"),
  });
}
const tags = ["新回合", "规则疑问", "等待过久", "资源不足", "平衡问题"];
</script>
<template>
  <div class="studioBox">
    <div v-if="recent && !recent.end">
      <b>{{ recent.title }} · {{ elapsed(Math.max(0, now - recent.start)) }}</b>
      <div class="actions">
        <small
          >{{ recent.config }} · 价格 {{ recent.price }} · 第
          {{ rounds() }} 回合</small
        >
        <button v-for="s in tags" :key="s" @click="mark(s)">
          {{ s }} {{ recent.events.filter((e) => e.name === s).length }}
        </button>
      </div>
      <details v-if="recent.scores">
        <summary>玩家计分</summary>
        <label v-for="(_, i) in recent.scores" :key="i"
          >玩家 {{ i + 1 }} <button @click="recent.scores[i]--">−</button>
          {{ recent.scores[i] }}
          <button @click="recent.scores[i]++">＋</button></label
        >
      </details>
      <button @click="recent.events.pop()" :disabled="!recent.events.length">
        撤销事件
      </button>
      <button class="primary" @click="stop">结束并存档</button>
    </div>
    <div class="actions" v-else>
      <input
        v-model="title"
        placeholder="本局验证目标"
        aria-label="试玩目标"
      /><select aria-label="试玩批次" v-model="batch" @change="extra = []">
        <option value="">不指定制作批次</option>
        <option v-for="r in pool" :key="r.id" :value="r.id">
          {{ label(r) }}
        </option>
      </select>
      <details v-if="main && others.length">
        <summary>配套批次</summary>
        <label v-for="r in others" :key="r.id"
          ><input
            type="checkbox"
            v-model="extra"
            :value="r.id"
            :disabled="
              !extra.includes(r.id) && selected.some((v) => v.kind === r.kind)
            "
          />{{ label(r) }} · {{ r.config }}</label
        >
      </details>
      <small v-if="main"
        >按主批次记录 · {{ summary.join(" / ") }}
        {{
          main.price !== d.price ||
          main.config !== (d.setup ? describe(d.setup) : "") ||
          selected.some(
            (r) => r.price !== main?.price || r.config !== main?.config,
          )
            ? "（版本差异，请核对）"
            : ""
        }}</small
      ><button @click="start">开始计时</button>
    </div>
    <details v-if="d.sessions?.length">
      <summary>场次比较 · {{ d.sessions.length }}</summary>
      <button @click="report">导出试玩复盘</button>
      <p v-for="s in d.sessions" :key="s.start">
        {{ s.batches?.join(" / ") }} {{ s.title }} · {{ s.config }} · 价格
        {{ s.price }} · {{ s.end ? elapsed(s.end - s.start) : "计时中" }} ·
        {{
          tags
            .map((t) => t + " " + s.events.filter((e) => e.name === t).length)
            .join(" / ")
        }}
      </p>
    </details>
  </div>
</template>
