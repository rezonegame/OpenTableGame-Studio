<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import type { Scenario } from "./engine";
import { strategies, strategyIssues, type Strategy } from "./strategy";
const props=defineProps<{strategy:Strategy;c:Scenario;index:number}>();
const emit=defineEmits<{close:[];all:[v:Strategy];save:[v:Strategy,collect:boolean]}>();
const dialog=ref<HTMLDialogElement>();
onMounted(()=>dialog.value?.showModal());
const draft=ref({...props.strategy});
const presets=strategies();
const tips={
 score:"重视眼前得分，有机会拿分就优先拿。",
 reserve:"保留物资，避免把最后一份资源用完。",
 risk:"偏爱抽牌和用尽资源，愿意冒险。",
 random:"在当前能执行的行动里等概率选一个，适合做对照。",
 priority:"按阶段里的编排顺序，选择最先可执行的行动。",
};
const sliders=[
 ["points","得分权重","即时获得的分数越多，越愿意选。"],
 ["reserve","储备权重","奖励净增加的物资，消耗会扣分。"],
 ["risk","冒险倾向","低于 5 回避抽牌和耗尽资源，高于 5 则偏爱。"],
 ["bid","暗标出价","按可负担的最高合法出价乘以比例，四舍五入。"],
] as const;
const weighted=computed(()=>!["random","priority"].includes(draft.value.preset));
const errors=computed(()=>strategyIssues(props.c,draft.value));
const actions=computed(()=>props.c.phases.flatMap(p=>p.bid?[]:p.moves.map(m=>m.name.trim())));
const resources=computed(()=>props.c.resources.map(r=>r.name.trim()));
function select(e:Event){
  const p=presets.find(s=>s.preset===(e.target as HTMLSelectElement).value);
  if(p)draft.value={...p};
}
function commit(collect:boolean,all=false){
  if(errors.value.length)return;
  const s={...draft.value,name:draft.value.name.trim()};
  if(!s.resource)delete s.resource;
  if(!s.action)delete s.action;
  if(all)emit("all",s);else emit("save",s,collect);
}
</script>
<template>
 <dialog ref="dialog" class="tune" aria-label="调整玩家策略" @cancel.prevent="emit('close')">
  <header><strong>P{{index+1}} · 玩家决策</strong><button @click="emit('close')" autofocus>取消</button></header>
  <section>
   <div class="inputs">
    <label>策略名称<input maxlength="64" v-model="draft.name" /></label>
    <label>套用预设<select :value="draft.preset" @change="select"><option v-for="s in presets" :key="s.preset" :value="s.preset">{{s.name}}</option></select></label>
   </div>
   <p>{{tips[draft.preset]}} 重新套用预设会重置这里的参数。</p>
   <template v-if="weighted">
    <label class="weight" v-for="[key,label,hint] in sliders" :key="key">
     <b>{{label}}</b>
     <input :aria-label="label" type="range" min="0" max="10" v-model.number="draft[key]"/>
     <output>{{key==='bid'?draft[key]*10+'%':draft[key]}}</output>
     <small>{{hint}}</small>
    </label>
    <div class="inputs">
     <label>偏好行动<select v-model="draft.action" aria-label="偏好行动">
      <option :value="undefined">无额外偏好</option>
      <option v-if="draft.action&&!actions.includes(draft.action)" :value="draft.action">已缺失 · {{draft.action}}</option>
      <option v-for="a in new Set(actions)" :key="a" :disabled="!a||a.length>1000||actions.indexOf(a)!==actions.lastIndexOf(a)" :value="a">{{a}}{{actions.indexOf(a)!==actions.lastIndexOf(a)?'（重名）':''}}</option>
     </select></label>
     <label>储备资源<select v-model="draft.resource" aria-label="储备资源">
      <option :value="undefined">所有不计分资源</option>
      <option v-if="draft.resource&&!resources.includes(draft.resource)" :value="draft.resource">已缺失 · {{draft.resource}}</option>
      <option v-for="r in resources" :key="r" :value="r" :disabled="!r||r.length>1000">{{r}}</option>
     </select></label>
    </div>
    <details><summary>如何选出下一步？</summary>先排除不合法的行动。偏好值为即时分数变化 × 得分权重，加储备变化 × 储备权重，加风险次数 ×（冒险倾向 − 5）。指定行动额外加 20。分数最高的优先，同分按编号随机择一。只算当下可见的效果，不预知下一张牌。暗标只使用出价比例。</details>
   </template>
   <button v-if="c.players>1" :disabled="!!errors.length" @click="commit(false,true)">全员用这套策略</button>
   <p role="alert" v-if="errors.length">{{errors.join(" ")}}</p>
  </section>
  <footer><button :disabled="!!errors.length" @click="commit(true)">应用并收藏</button><button :disabled="!!errors.length" class="primary" @click="commit(false)">应用策略</button></footer>
 </dialog>
</template>
<style scoped>
#app .tune{width:min(94vw,580px);max-height:90dvh;overflow:hidden;border:none;background:white;color:var(--ink);line-height:1.55;border-radius:16px;padding:0;overflow-wrap:anywhere}
.tune[open]{display:flex;flex-direction:column}
.tune::backdrop{background:#123e3966}
.tune header,.tune footer{display:flex;align-items:center;justify-content:space-between;padding:10px 18px;gap:8px;flex-wrap:wrap;border-bottom:1px solid var(--line);background:white}
.tune footer{border-bottom:0;border-top:1px solid var(--line);justify-content:flex-end}
.tune section{overflow:auto;min-height:0;padding:16px 18px}
.tune .inputs{display:grid;grid-template-columns:1fr 1fr;gap:10px}
#app .tune :is(button,input,select,summary){min-height:44px;max-width:100%;min-width:0}
#app .tune .inputs label{display:grid;gap:4px;min-width:0}
#app .tune :is(select,input){width:100%}
#app .tune .weight{display:grid;grid-template-columns:auto 1fr 3em;align-items:center;gap:0 12px;margin-bottom:12px;padding-top:4px;border-top:1px solid var(--line)}
#app .tune input[type=range]{accent-color:#126553;padding:0;box-shadow:none}
.weight output{text-align:right;color:#105643;font-size:15px;font-weight:bold}
.tune small{grid-column:1/-1;color:#49605c;font-size:13px;white-space:normal}
.tune details{margin-bottom:8px}.tune summary{cursor:pointer;padding:12px 0;color:#106351}
.tune [role=alert]{color:#8e3812}
@media(max-width:520px){.tune .inputs{grid-template-columns:1fr}.tune footer{padding:8px}}
</style>
