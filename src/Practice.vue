<script setup lang="ts">
import type { IdeaSeed } from "./ideaLab";
import {trialDraft} from "./handoff";
import {editorContext} from "./editorContext";
import { watch, ref, computed, onBeforeUnmount } from "vue";
import { exercise, combine, notesFor, markdown } from "./practice";
import type { Draft, Piece, Method } from "./model";
import Resources from "./Resources.vue";
import { output } from "./io";
const props = defineProps<{ d: Draft; m: Method }>();
const emit = defineEmits<{ prototype:[seed:IdeaSeed]; go:[tool:number]; board: [p: Piece] }>();
const saved=editorContext(props.d).practice;
const pairing = ref(false),
  index = ref(saved?.index??0),
  step = ref(saved?.step??0),
  message = ref("");
const x = computed(() => props.d.exercises?.[index.value]);
const valid = computed(() => props.m.name && props.m.prompts.length);
function start(m: Method) {
  props.d.exercises ??= [];
  props.d.exercises.unshift(exercise(m));
  choose(0);
}
function pair(m: Method) {
  pairing.value = false;
  start(combine(props.m, m));
}
function choose(i: number) {
  index.value = i;
  const next = x.value?.answers.findIndex((a) => !a.trim()) ?? 0;
  step.value = next < 0 ? 0 : next;
  message.value = "";
}
watch(
  () => props.d,
  () => {
    if (!x.value || step.value >= x.value.prompts.length) choose(0);
  },
);
if(!x.value || step.value>=x.value.answers.length)choose(0);
onBeforeUnmount(()=>editorContext(props.d).practice={index:index.value,step:step.value});
function verify(tool:number){
  const row=x.value, i=step.value;
  if(!row?.answers[i]?.trim())return;
  props.d.playDraft=trialDraft(props.d,"练习 · "+row.name,row.prompts[i]+"\n"+row.answers[i].trim());
  emit("go",tool);
}
function remove() {
  if (!confirm("删除这份练习？已经生成的画板便签会保留。")) return;
  props.d.exercises!.splice(index.value, 1);
  choose(0);
}
async function download() {
  try {
    if (x.value) await output(x.value.name, "md", markdown(x.value));
  } catch (e) {
    message.value = String(e);
  }
}
function send() {
  if (!x.value) return;
  const notes = notesFor(props.d, x.value);
  emit("board", notes.at(-1)!);
}
</script>
<template>
  <Resources
    v-if="pairing"
    :pairing="true"
    @use="pair"
    @close="pairing = false"
  />
  <article>
    <h3>引导练习</h3>
    <p>
      当前模板　<b>{{ m.name || "未命名" }}</b>
    </p>
    <div class="actions">
      <button class="primary" :disabled="!valid" @click="start(m)">
        开始新练习
      </button>
      <button :disabled="!valid" @click="pairing = true">搭配另一条资料</button>
    </div>
    <p>
      独立填写步骤，或从资料库再选一条，把两种想法合成一组设计问题。每份练习都保存在当前草稿里。
    </p>
  </article>
  <article v-if="x" class="session">
    <div class="actions">
      <select
        aria-label="练习记录"
        :value="index"
        @change="choose(Number(($event.target as HTMLSelectElement).value))"
      >
        <option v-for="(row, i) in d.exercises" :key="i" :value="i">
          {{ row.name }} · {{ new Date(row.at).toLocaleString() }}
        </option></select
      ><button class="danger" @click="remove">删除练习</button>
    </div>
    <div class="steps">
      <button
        v-for="(a, i) in x.answers"
        :key="i"
        :aria-pressed="i === step"
        :aria-label="'第 ' + (i + 1) + ' 步'"
        @click="step = i"
      >
        {{ a.trim() ? "✓ " : "" }}{{ i + 1 }}
      </button>
      <small
        >已填写 {{ x.answers.filter((v) => v.trim()).length }} /
        {{ x.answers.length }}</small
      >
    </div>
    <h3>
      {{
        step === x.prompts.length - 1 ? "试玩问题" : "第 " + (step + 1) + " 步"
      }}
    </h3>
    <p class="prompt">{{ x.prompts[step] }}</p>
    <textarea
      aria-label="练习回答"
      v-model="x.answers[step]"
      placeholder="写下规则或想法，也可以暂时留白。"
    ></textarea>
    <div class="actions">
      <button :disabled="!step" @click="step--">上一步</button>
      <button
        class="primary"
        v-if="step < x.prompts.length - 1"
        @click="step++"
      >
        下一步
      </button>
      <button @click="download">导出练习 Markdown</button>
      <button :disabled="!x.answers.some((v) => v.trim())" @click="send">
        生成练习便签
      </button>
    </div>
    <section class="workStrip">
      <small>将本步问题和回答追加到试玩草稿，原回答和其他笔记都会保留。</small>
      <div class="actions">
        <button :disabled="!x.answers[step].trim()" @click="emit('prototype',{source:'引导练习 · '+x.name,text:x.answers[step]})">用回答做原型</button>
        <button :disabled="!x.answers[step].trim()" @click="verify(3)">带到实验室</button>
        <button :disabled="!x.answers[step].trim()" @click="verify(5)">带到试玩</button>
      </div>
    </section>
    <small
      >留白步骤沿用问题，最后一张便签会标为待验证，可直接记录关联试玩。</small
    >
    <p v-if="message" role="alert">{{ message }}</p>
  </article>
</template>
<style scoped>
article {
  white-space: normal;
  overflow-wrap: anywhere;
  margin: 14px 0;
}
h3 {
  margin: 10px 0;
}
.steps {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
  align-items: center;
}
.steps button[aria-pressed="true"] {
  background: #17634e;
  color: white;
}
.prompt {
  white-space: pre-line;
  line-height: 1.7;
  padding: 12px;
  background: #edf5f1;
  border-radius: 10px;
}
textarea {
  min-height: 110px;
}
select {
  flex: 1;
  min-width: 130px;
  max-width: 100%;
  padding: 8px;
  border: 1px solid #c1d5cb;
  border-radius: 8px;
  color: inherit;
}
</style>
