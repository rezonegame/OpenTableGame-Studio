<script setup lang="ts">
import {computed} from "vue";
import type {Draft,Piece} from "./model";
const props=defineProps<{d:Draft}>();
const emit=defineEmits<{arena:[];go:[id:number];locate:[p:Piece]}>();
const steps=[
  [9,"设计方法"],[3,"设计实验室"],[10,"虚拟桌面"],[5,"试玩记录"]
] as const;
const question=computed(()=>props.d.items.find(p=>p.issue && p.id===props.d.playIssue));
function jump(id:string){
  const el=document.getElementById(id);
  if(el instanceof HTMLDetailsElement)el.open=true;
  el?.scrollIntoView({block:"start"});
  el?.focus({preventScroll:true});
}
</script>
<template>
  <section class="trialPath" aria-label="验证与迭代">
    <div class="trialSteps">
      <button v-for="[id,label] in steps" :key="id" :aria-current="id===d.tool?'step':undefined"
        @click="emit('go',id)">{{label}}</button>
    </div>
    <div class="actions" v-if="(question && d.tool!==5) || d.tableMemo && d.tool!==10">
      <button v-if="question && d.tool!==5" @click="emit('locate',question)">{{question.issue}} · {{question.title}} ↗</button>
      <button v-if="d.tableMemo && d.tool!==10" @click="emit('go',10)">桌面有暂存观察</button>
    </div>
    <details v-if="d.playDraft?.trim() && d.tool!==5" :key="d.id" class="goalPreview">
      <summary>试玩草稿 · {{d.playDraft.trim().split("\n")[0].slice(0,36)}}</summary>
      <div>{{d.playDraft}}</div>
      <button @click="emit('go',5)">继续写试玩笔记</button>
    </details>
    <template v-if="d.tool===3">
      <div class="actions">
        <button @click="jump('labAnalysis')">专项分析</button>
        <button @click="jump('labFlow')">资源收支</button>
        <button @click="jump('odds')">起手概率</button>
        <button @click="emit('go',11)">机制编排</button>
        <button @click="emit('arena')">自动试玩</button>
      </div>
      <small>先算出预期，再到桌面试摆或记录真人反馈。只有主动带入的结果才会追加到试玩草稿。</small>
    </template>
  </section>
</template>
<style scoped>
.trialPath{margin:0 0 14px;overflow-wrap:anywhere;container-type:inline-size}
.trialSteps{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:4px;padding:4px;background:#e3ede8;border-radius:12px}
.trialSteps button{background:none;border:none;box-shadow:none;padding:8px 3px;white-space:normal;min-width:0}
.trialSteps button[aria-current]{color:white;background:#146450;font-weight:650}
.goalPreview{background:#fff6df;padding:10px 12px;border-radius:10px;margin-top:9px;color:#724615}
.goalPreview summary{cursor:pointer;line-height:1.55}
.goalPreview div{white-space:pre-wrap;max-height:180px;overflow:auto;margin:8px 0}
@container(max-width:420px){.trialSteps{grid-template-columns:1fr 1.22fr 1fr 1fr}}
@container(max-width:310px){.trialSteps{grid-template-columns:1fr 1fr}}
</style>
