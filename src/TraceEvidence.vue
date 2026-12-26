<script setup lang="ts">
import {onMounted,ref} from "vue";
import type {Draft} from "./model";
import {traceMode,type TraceEvidence} from "./traceEvidence";

const props=defineProps<{value:TraceEvidence; draft?:Draft; error?:string}>();
const emit=defineEmits<{close:[];save:[goal:string]}>();
const goal=ref(props.draft?.goals?.find(g=>g.id===props.draft?.goalId)?.id??"");
const panel=ref<HTMLDialogElement>();
onMounted(()=>panel.value?.showModal());
</script>

<template>
  <dialog class="traceRead" ref="panel" aria-label="推演证据" @close="emit('close')" @cancel.prevent.stop="emit('close')">
    <div class="traceHeading">
      <strong>{{draft?"保存模拟证据":"复看推演"}}</strong>
      <button aria-label="关闭推演证据" autofocus @click="emit('close')">×</button>
    </div>
    <div class="traceBody">
      <template v-if="draft">
        <label v-if="draft.goals?.length">关联设计目标
          <select v-model="goal" aria-label="推演对应的设计目标" :title="draft.goals.find(g=>g.id===goal)?.title">
            <option value="">暂不关联</option>
            <option v-for="g in draft.goals" :key="g.id" :value="g.id">{{g.title}}</option>
          </select>
        </label>
        <small v-else>可以稍后在「试玩记录」里关联设计目标。</small>
      </template>
      <div class="traceSource">{{value.profile}} · {{value.players}} 人 · 第 {{value.round}} / {{value.rounds}} 轮</div>
      <h2>第 {{value.step}} 步 · {{value.action}}</h2>
      <small>{{value.phase}}{{value.actor?" · 玩家 "+value.actor:""}} · {{traceMode(value)}}</small>
      <div class="traceResult" :class="{problem:value.mode==='blocked'||value.outcome.includes('全员失败')}">
        {{value.outcome}}
      </div>
      <div v-for="(v,i) in value.changes" :key="i" class="traceChange">
        <span>{{v.label}}</span>
        <span>{{v.before}} → <b>{{v.after}}</b></span>
      </div>
      <h3>当时的规则</h3>
      <p>{{value.rule}}</p>
      <small>{{draft?"仅向试玩记录添加这一步的公开信息，本局保持不变。":"仅保留当时的公开变化，不能据此判断玩家感受。"}}</small>
      <p v-if="error" role="alert" class="problem">{{error}}</p>
    </div>
    <div v-if="draft" class="traceButtons">
      <button @click="emit('close')">取消</button>
      <button class="primary" @click="emit('save',goal)">存入试玩记录</button>
    </div>
  </dialog>
</template>
<style scoped>
#app .traceRead {
  width:min(520px,96vw);max-height:92dvh;overflow:hidden;
  padding:0;color:var(--ink);background:white;border:1px solid var(--line);
  border-radius:14px;font-size:14px;line-height:1.55;overflow-wrap:anywhere;
}
#app .traceRead[open]{display:flex;flex-direction:column}
.traceRead::backdrop{background:#0c2b2a70}
.traceHeading,.traceButtons,.traceChange{display:flex;align-items:center;gap:8px;justify-content:space-between}
.traceHeading,.traceButtons{padding:9px 17px;flex:none}
.traceHeading{border-bottom:1px solid var(--line);font-size:18px}
#app .traceRead :is(button,select){margin:0;min-height:44px;min-width:44px;max-width:100%}
#app .traceRead :is(button,select):focus-visible{outline:2px solid #996226;outline-offset:-2px}
#app .traceHeading button{flex:0 0 44px;width:44px;padding-inline:0;font-size:22px;border-color:transparent;background:white}
.traceBody{overflow:auto;padding:16px 20px;overscroll-behavior:contain}
#app .traceBody label{display:block;font-weight:600}
#app .traceBody select{display:block;width:100%;text-overflow:ellipsis;font-size:14px;margin-top:5px;font-weight:400}
#app .traceBody small,.traceSource{color:#4b625e;font-size:13px}
.traceSource{margin-top:15px}
.traceSource:first-child{margin-top:0}
#app .traceBody h2{font-size:21px;line-height:1.4;margin:3px 0}
.traceResult{margin:12px 0 4px;padding:10px 12px;border-radius:7px;color:#125345;background:#e6f4ee;font-weight:600}
.traceBody .problem{color:#883419;background:#fff2df}
.traceChange{border-bottom:1px solid #e0ebe6;padding:8px 0;flex-wrap:wrap;font-variant-numeric:tabular-nums}
.traceChange span:last-child{margin-left:auto}
#app .traceBody h3{font-size:15px;margin:14px 0 0}
#app .traceBody p{white-space:pre-line;margin:5px 0 15px}
.traceButtons{border-top:1px solid var(--line);justify-content:flex-end}
@media(max-width:480px){
  #app .traceRead{width:100vw;max-width:100vw;max-height:100dvh;border-radius:0}
  .traceHeading,.traceButtons{padding:6px 12px}
  .traceBody{padding:14px}
  .traceButtons button{flex:1}
}
</style>
