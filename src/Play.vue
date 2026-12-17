<script setup lang="ts">
import { ref, onUnmounted, computed } from "vue";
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
function start() {
  const d = props.d;
  now.value = Date.now();
  (d.sessions ??= []).unshift({
    title: title.value || "自由试玩",
    batch: batch.value,
    start: now.value,
    price: d.price,
    config: d.setup ? describe(d.setup) : "默认",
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
      info ? label(info) : "未指定批次",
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
        <button v-for="s in tags" :key="s" @click="mark(s)">
          {{ s }} {{ recent.events.filter((e) => e.name === s).length }}
        </button>
      </div>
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
      /><select aria-label="试玩批次" v-model="batch">
        <option value="">不指定制作批次</option>
        <option
          v-for="r in d.runs?.filter((r) => r.done)"
          :key="r.id"
          :value="r.id"
        >
          {{ label(r) }}
        </option></select
      ><button @click="start">开始计时</button>
    </div>
    <details v-if="d.sessions?.length">
      <summary>场次比较 · {{ d.sessions.length }}</summary>
      <p v-for="s in d.sessions" :key="s.start">
        {{ s.title }} · {{ s.config }} · 价格 {{ s.price }} ·
        {{ s.end ? elapsed(s.end - s.start) : "计时中" }} ·
        {{
          tags
            .map((t) => t + " " + s.events.filter((e) => e.name === t).length)
            .join(" / ")
        }}
      </p>
    </details>
  </div>
</template>
