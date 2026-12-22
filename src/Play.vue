<script setup lang="ts">
import { onMounted, ref, onUnmounted, computed } from "vue";
import { output } from "./io";
import { currentSetup } from "./setup";
import { label } from "./production";
import type { Draft } from "./model";
import { describe } from "./setup";
import { originLabel, archivePlay, count, elapsed, matchingRuns, selectedIssue } from "./trialLog";
const props = defineProps<{ d: Draft; useKit: boolean }>();
const emit = defineEmits<{ loaded: []; kit: [] }>();
const title = ref(""),
  batch = ref(""),
  now = ref(Date.now()),
  recent = computed(() => props.d.sessions?.[0]);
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
const suggestions = computed(() => matchingRuns(props.d));
function useRecent() {
  const runs = suggestions.value;
  const first = runs.find(r=>r.kind==="made") ?? runs[0];
  batch.value = first?.id ?? "";
  extra.value = runs.filter(r=>r !== first).map(r=>r.id);
}
onMounted(()=>{
  if (props.useKit) {
    if (!recent.value || recent.value.end) useRecent();
    emit("loaded");
  }
});
const comparisons = computed(() => {
  const latest = recent.value;
  if (!latest?.end) return;
  const previous = props.d.sessions?.slice(1).find(s=>s.end && s.issueId === latest.issueId);
  if (!previous) return;
  return {latest,previous,changed:previous.config!==latest.config || previous.price!==latest.price};
});
const reportStatus = ref("");
async function report() {
  try {
    reportStatus.value = await writeReport() ? "已提交复盘导出" : "已取消导出";
  } catch (e) { reportStatus.value = "导出失败 · " + String(e); }
}
function writeReport() {
  const d = props.d;
  return output(
    d.title + "-试玩",
    "md",
    [...d.plays]
      .map(
        (v) =>
          "## " +
          originLabel(v)+" · "+new Date(v.date).toLocaleString() +
          " · " +
          (v.configuration ?? "默认") +
          " · 价格 " +
          v.price +
          "\n\n" +
          (v.tag ? "分类 · "+v.tag+"\n\n" : "") +
          (v.round!==undefined ? (v.round?"第 "+v.round+" 回合":"开局")+"\n\n":"") +
          (v.followUps??[]).map(id=>"跟进 · "+(d.items.find(p=>p.id===id)?.title||"已移除")+"\n\n").join("") +
          (v.issueTitle ? "验证问题 · " + v.issueTitle + "\n\n" : "") + v.text,
      )
      .join("\n\n"),
  );
}
function start() {
  const d = props.d;
  if (d.playDraft?.trim() && !confirm("输入框里还有未提交的笔记。把它带入本局吗？取消后可先记录笔记。")) return;
  now.value = Date.now();
  (d.sessions ??= []).unshift({
    ...selectedIssue(d),
    title: title.value.trim() || selectedIssue(d).issueTitle || "自由试玩",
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
  archivePlay(props.d);
  title.value = "";
  batch.value = "";
  extra.value = [];
}
const tags = ["新回合", "规则疑问", "等待过久", "资源不足", "平衡问题"];
</script>
<template>
  <div class="studioBox playSession">
    <div v-if="recent && !recent.end">
      <b>{{ recent.title }} · {{ elapsed(Math.max(0, now - recent.start)) }}</b>
      <p v-if="recent.issueTitle">本局验证 · {{ recent.issueTitle }}</p>
      <div class="actions">
        <small
          >{{ recent.config }} · 价格 {{ recent.price }} · {{ rounds() ? "第 " + rounds() + " 回合" : "开局准备" }}</small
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
      <small v-if="recent.events.length">最近 · {{ recent.events.at(-1)?.name }}</small>
      <p v-if="d.playDraft?.trim()">结束时，输入框中的笔记会一起存入本局复盘。</p>
      <button @click="recent.events.pop()" :disabled="!tags.includes(recent.events.at(-1)?.name ?? '')">
        撤销事件
      </button>
      <button class="primary" @click="stop">结束并存档</button>
    </div>
    <div class="sessionSetup" v-else>
      <b>{{selectedIssue(d).issueTitle ? '本局验证 · '+selectedIssue(d).issueTitle : '准备新一局'}}</b>
      <small>可直接开始，或填写本局验证目标。未选批次时使用当前开局配置。</small>
      <div class="actions">
        <button data-studio="带入最近制作" v-if="suggestions.length" @click="useRecent">带入最近制作</button>
        <button @click="emit('kit')">核对制作清单 ↗</button>
      </div>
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
      <div v-if="main" class="batchSummary">
        <b>本局配件 · {{selected.length}} 类</b>
        <span v-for="r in selected" :key="r.id">{{label(r)}}</span>
        <small>{{main.config || "默认"}} · 补打批次仅列本次印件，请核对原有库存。</small>
        <strong>
        {{
          main.price !== d.price ||
          main.config !== (d.setup ? describe(d.setup) : "") ||
          selected.some(
            (r) => r.price !== main?.price || r.config !== main?.config,
          )
            ? "（版本差异，请核对）"
            : ""
        }}</strong>
      </div>
      <button data-studio="开始计时" class="primary" @click="start">开始计时</button>
    </div>
    <section v-if="comparisons" class="roundCompare">
      <b>{{ comparisons.latest.issueTitle || '常规试玩' }} · 前后两局</b>
      <small>{{comparisons.previous.title}} → {{comparisons.latest.title}}</small>
      <small v-if="comparisons.changed">两局配置或价格不同，请结合场次明细解读。</small>
      <div v-for="t in tags" :key="t">
        <span>{{t}}</span><b>{{count(comparisons.previous,t)}} → {{count(comparisons.latest,t)}}</b>
      </div>
      <small>仅统计手动标记次数。没有标记不代表问题已解决。</small>
    </section>
    <div v-if="d.plays.length" class="actions">
      <button data-studio="导出试玩复盘" @click="report">导出试玩复盘</button><small role="status">{{reportStatus}}</small>
    </div>
    <details v-if="d.sessions?.length">
      <summary>场次比较 · {{ d.sessions.length }}</summary>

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
