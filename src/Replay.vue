<script setup lang="ts">
import { computed, nextTick, onMounted, ref, shallowRef, watch } from "vue";
import type { Sample } from "./arenaReport";
import type { Draft } from "./model";
import TraceEvidence from "./TraceEvidence.vue";
import { captureStep, traceRecord, linkedPrice, type TraceEvidence as Evidence } from "./traceEvidence";
import type { Scenario, Sequence } from "./engine";
import { delta, forkRoute, frameAt, openRoute, trial, type Route } from "./replay";

type Mode="review"|"check";
const props=defineProps<{ d:Draft; s:Sequence; c:Scenario; initial:Mode; sample?:Sample }>();
const emit=defineEmits<{close:[];fork:[name:string];act:[choice:number];checkpoint:[]}>();
const dialog=ref<HTMLDialogElement>(), body=ref<HTMLElement>();
const selected=ref(-1), position=ref(0), choice=ref(0), mode=ref<Mode>(props.initial);
const confirm=ref(false), error=ref(""), privateInfo=ref(false);
const route=shallowRef<Route>();
const c=computed(()=>route.value?.scenario);
const end=computed(()=>route.value?route.value.steps.length-1:0);
const frame=computed(()=>route.value && frameAt(route.value,position.value));
const game=computed(()=>frame.value?.game);
const row=computed(()=>route.value?.steps[position.value]);
const phase=computed(()=>game.value ? c.value!.phases[game.value.phaseIndex] : undefined);
const recorded=computed(()=>selected.value!==-1 || !!props.sample);
const agent=computed(()=>props.sample?.decisions[position.value-1]);
const archived=computed(()=>route.value?.trace.key!==JSON.stringify(props.c));
const current=computed(()=>!recorded.value && !archived.value && position.value===end.value);
const past=computed(()=>!recorded.value && !archived.value && position.value<end.value);
const canTest=computed(()=>game.value && (!game.value.done || !!game.value.stalled));
const handSensitive=computed(()=>!privateInfo.value && phase.value?.moves.some(m=>m.play));
const timeline=computed(()=>{
  const start=Math.max(0,Math.min(position.value-3,end.value-6));
  return route.value?.steps.slice(start,start+7).map((step,i)=>({step,n:start+i}))??[];
});
const actions=computed(()=>{
  const p=phase.value;
  if(!p || handSensitive.value || !canTest.value)return [];
  const names=p.moves.map(m=>m.name);
  if(!p.required && !p.bid)names.push("跳过");
  return names.map((name,i)=>({
    name,value:i===p.moves.length?-1:i,blocked:game.value?.blocked[i]??"",
  }));
});
const example=computed(()=>mode.value==="check" && route.value && actions.value.some(a=>a.value===choice.value)
  ? trial(route.value,position.value,choice.value,frame.value) : undefined);
const consequence=computed(()=>example.value?.next?.failure||example.value?.next?.stalled);
const alternatives=computed(()=>example.value?.reason && position.value<4096
  ? actions.value.filter(a=>!a.blocked && a.value!==choice.value).slice(0,3) : []);
const changes=computed(()=>{
  if(mode.value==="check")return example.value?.changes??[];
  if(!route.value || !game.value || !position.value)return [];
  return delta(route.value.scenario,frameAt(route.value,position.value-1).game,game.value);
});
const snapshot=computed(()=>c.value && game.value && c.value.resources.map((r,i)=>({
  label:r.name+(r.shared?" · 全桌":""),value:game.value!.slots[i][r.shared?0:game.value!.actor],
})));
function describe(g:NonNullable<typeof game.value>){
  return g.done ? g.verdict : "第 "+g.round+" 轮 · 玩家 "+(g.actor+1)+" · "+c.value!.phases[g.phaseIndex].name;
}
function open(index:number, next:Mode){
  try{
    const t=index<0?props.s.run:props.s.branches?.[index];
    if(!t)throw Error("未找到这条推演路线。");
    route.value=openRoute(t);
    selected.value=index;
    const meaningful=props.sample?.decisions.findIndex(v=>v.options.length>1)??-1;
    const played=props.sample?.decisions.findIndex(v=>v.choice>=0 && !c.value!.phases[v.phase].bid && c.value!.phases[v.phase].moves.length>1)??-1;
    goto(props.sample?Math.min(end.value,meaningful>=0?meaningful+1:played>=0?played+1:1):end.value,next);
  }catch(e){route.value=undefined;error.value=String(e instanceof Error?e.message:e)}
}
function scrollTop(){
  nextTick(()=>{if(body.value)body.value.scrollTop=0});
}
function goto(n:number,next:Mode="review"){
  if(n<0 || n>end.value)return;
  position.value=n; privateInfo.value=false; confirm.value=false;error.value="";
  mode.value=canTest.value?next:"review";
  choice.value=phase.value?.moves.length?0:-1;
  scrollTop();
}
function fork(){
  if(!confirm.value || !past.value || !route.value)return;
  try{
    emit("checkpoint");
    const label=forkRoute(props.s,props.c,route.value,position.value);
    emit("checkpoint");
    emit("fork",label);
  }catch(e){error.value=e instanceof Error?e.message:String(e);confirm.value=false}
}
function apply(){
  if(!current.value || !example.value || example.value.reason || !route.value)return;
  const t=route.value.trace, r=props.s.run;
  if(!r || t.seed!==r.seed || t.key!==r.key || r.bonus ||
      JSON.stringify(t.choices)!==JSON.stringify(r.choices)){
    error.value="推演已变化，请关闭后再验证。";
    return;
  }
  emit("act",choice.value);
}
const candidate=shallowRef<Evidence>(), saveError=ref(""), saved=ref("");
const privateSample=computed(()=>mode.value==="check" && (handSensitive.value || phase.value?.bid || phase.value?.moves[choice.value]?.play));
const captureAllowed=computed(()=>!props.sample && !game.value?.submitted && (mode.value==="review"
  ? position.value>0
  : !!example.value && !privateSample.value && position.value<4096));
function collect(){
  if(!route.value || !captureAllowed.value)return;
  try {
    saveError.value="";
    candidate.value=captureStep(route.value,position.value,mode.value==="check"?choice.value:undefined);
  }catch(e){error.value=e instanceof Error?e.message:String(e)}
}
function save(goal:string){
  if(!candidate.value || !route.value)return;
  try{
    const record=traceRecord(props.d,candidate.value,goal,linkedPrice(route.value.scenario)??props.d.price);
    emit("checkpoint");
    props.d.plays.unshift(record);
    emit("checkpoint");
    candidate.value=undefined;
    saved.value=record.id!;
  }catch(e){saveError.value=e instanceof Error?e.message:String(e)}
}
watch([choice,position,mode,selected],()=>{saved.value=""});
const collected=computed(()=>saved.value && props.d.plays.some(v=>v.id===saved.value));
onMounted(()=>{
  open(-1,props.initial);
  dialog.value?.showModal();
});
</script>
<template>
  <dialog ref="dialog" class="replay" aria-label="推演检查" @close="emit('close')" @cancel.prevent="confirm?confirm=false:emit('close')">
    <div class="repHead">
      <strong>{{ mode==="review"?"局内回放":"行动验证" }}</strong>
      <select v-if="s.branches?.length" aria-label="回放路线" :value="selected" @change="open(Number(($event.target as HTMLSelectElement).value),'review')">
        <option :value="-1">当前推演</option>
        <option v-for="(b,i) in s.branches" :key="i" :value="i">{{b.name}} · {{b.choices.length}} 步</option>
      </select>
      <small v-else-if="route">洗牌编号 {{route.trace.seed}}</small>
      <button class="repClose" aria-label="关闭推演检查" autofocus @click="emit('close')">×</button>
    </div>
    <div v-if="error" role="alert" class="repAlert">{{error}}</div>
    <template v-if="route && c && game && row && phase">
      <div class="repToolbar">
        <button :disabled="!position" @click="goto(position-1)">上一步</button>
        <div class="repProgress">
          <b>{{position}} / {{end}} 步</b>
          <input aria-label="跳至第几步" type="range" :min="0" :max="end" :value="position" :disabled="!end" @input="goto(Number(($event.target as HTMLInputElement).value))"/>
        </div>
        <button :disabled="position===end" @click="goto(position+1)">下一步</button>
        <button v-if="sample" :disabled="position===end" @click="goto(end)">看结局</button>
        <button v-else-if="!recorded" :disabled="position===end" @click="goto(end)">回到当前</button>
        <button v-else @click="open(-1,'review')">回到当前</button>
      </div>
      <div class="repBody" ref="body">
        <div class="repHistory">
          <button v-for="v in timeline" :key="v.n" :aria-pressed="v.n===position" @click="goto(v.n)">
            <small>{{v.n?'第 '+v.n+' 步':'开始'}}{{v.n && v.step.actor>=0?' · 玩家 '+(v.step.actor+1):''}}</small>
            <b>{{v.step.label}}</b>
          </button>
        </div>
        <div class="repDetail">
          <p v-if="sample" class="repHint">{{sample.label}} · 只读样本。回放中的玩家编号代表座位。<br/>{{sample.order.map((p,i)=>(i+1)+' 号座 → P'+(p+1)).join('　')}}</p>
          <p v-else-if="archived || recorded" class="repHint">{{archived?'沿用当时的规则和开局，只读回放。':'正在查看已存路线，当前推演不变。'}} · 洗牌编号 {{route.trace.seed}}</p>
          <button v-if="captureAllowed && !confirm" class="repSave" :disabled="!!collected" @click="collect">
            {{collected?"已存入试玩记录":"存为模拟证据"}}
          </button>
          <template v-if="mode==='review'">
            <small>{{position?'第 '+row.round+' 轮 · '+c.phases[row.phase].name:'开局配置 · '+c.profile}}{{position&&row.actor>=0?' · 玩家 '+(row.actor+1):''}}</small>
            <h2>{{row.label}}</h2>
            <div v-if="sample && agent" class="repLead rationale">
              <b>P{{sample.order[agent.actor]+1}} · {{agent.strategy}}</b>
              <span>{{agent.reason}}</span>
              <details v-if="agent.options.length>1">
                <summary>比较 {{agent.options.length}} 个合法选项</summary>
                <p v-for="o in agent.options" :key="o.action">
                  <b>{{agent.choice===o.action?'已选 · ':''}}{{c.phases[agent.phase].moves[o.action].name}}</b>
                  <br/>{{o.reason}}{{o.reason.includes('×')?' = '+o.score:''}}
                </p>
              </details>
            </div>
            <p v-if="position && game.log.length" class="repLine">{{game.log.at(-1)}}</p>
            <p v-else-if="game.submitted">已有 {{game.submitted}} 人提交，全部提交后揭示结果。</p>
            <p v-else>{{c.players}} 人 · {{c.rounds}} 轮{{c.hand?' · 每人起手 '+c.hand.start+' 张':''}}</p>
          </template>
          <template v-else>
            <small>{{position===0?'开局':'第 '+position+' 步后'}} · 玩家 {{game.actor+1}} · {{phase.name}}</small>
            <h2>尝试一个行动</h2>
            <div v-if="handSensitive" class="repHint">
              <p>检查出牌条件将显示玩家 {{game.actor+1}} 能打哪些牌。交接设备前请先关闭。</p>
              <button @click="privateInfo=true">查看出牌条件</button>
            </div>
            <label v-else class="repPick">选择行动
              <select aria-label="验证行动" v-model="choice">
                <option v-for="a in actions" :key="a.value" :value="a.value">{{a.name}}{{a.blocked?' · 条件不足':''}}</option>
              </select>
            </label>
            <template v-if="example">
              <div class="repLead" :class="{repAlert:example.reason||consequence}" role="status">
                <b v-if="consequence" class="repConsequence">执行后 · {{consequence}}</b>
                <b v-else>{{example.reason?'暂不可执行 · '+example.reason:'可以执行'}}</b>
                <span>{{example.concealed?'暗标只检查支付能力。全部提交后才揭示。':'仅试算，未改变本局。'}}</span>
              </div>
              <div class="repGuard" v-for="(check,i) in example.conditions" :key="i">
                <b :class="{repShort:!check.ok}">{{check.ok?'通过':'未通过'}} · {{check.label}}</b><span>{{check.detail}}</span>
              </div>
              <div class="repOther" v-if="alternatives.length">
                <small>可改试</small>
                <button v-for="a in alternatives" :key="a.value" @click="choice=a.value">{{a.name}}</button>
              </div>
            </template>
          </template>
          <template v-if="changes.length">
            <h3>{{mode==='check'?'预计变化':'这一步的变化'}}</h3>
            <div v-for="(item,i) in changes" :key="i" class="repChange">
              <span>{{item.label}}</span>
              <span>{{item.before}} → <strong>{{item.after}}</strong></span>
              <b :class="{repShort:item.after<item.before}">{{item.after>item.before?'+':''}}{{item.after-item.before}}</b>
            </div>
          </template>
          <div v-if="mode==='review'||example?.next&&!consequence" class="repNext" :class="{repAlert:(example?.next??game).failure || (example?.next??game).stalled}">
            <small>{{mode==='review'?'此时局面':'执行后'}}</small>
            <b>{{describe(example?.next??game)}}</b>
          </div>
          <div v-if="mode==='review'" class="repFacts">
            <span v-if="!game.done">玩家 {{game.actor+1}}</span>
            <span v-for="s in snapshot" v-show="!game.done" :key="s.label">{{s.label}} <b>{{s.value}}</b></span>
            <span v-for="(score,i) in game.scores" :key="i">玩家 {{i+1}} 得分 <b>{{score}}</b></span>
            <span v-for="p in game.piles" :key="p.name">{{p.name}} · 余 {{p.left}} 张 · 弃 {{p.discarded}} 张</span>
          </div>
          <small v-if="!captureAllowed && (privateSample || game.submitted)">涉及手牌或暗标时，请在行动公开后从回放保存证据。</small>
        </div>
      </div>
      <TraceEvidence v-if="candidate" :value="candidate" :draft="d" :error="saveError" @save="save" @close="candidate=undefined"/>
      <div class="repFoot" v-if="confirm">
        <p>原局会保留在「推演分支」。本局将从第 {{position}} 步继续，之后的行动和裁定只保留在原局。</p>
        <button @click="confirm=false">取消</button>
        <button class="primary" @click="fork">保留原局并继续</button>
      </div>
      <div class="repFoot" v-else>
        <template v-if="mode==='check'">
          <button @click="goto(position)">查看局面</button>
          <button v-if="current" class="primary" :class="{repDanger:consequence}" :disabled="!example||!!example.reason" @click="apply">{{phase.bid?'提交出价':consequence?'仍要执行':'执行此行动'}}</button>
          <button v-else-if="past" @click="confirm=true">从此步继续</button>
        </template>
        <template v-else>
          <button v-if="past" @click="confirm=true">从此步继续</button>
          <button v-if="canTest" class="primary" @click="goto(position,'check')">验证下一步</button>
          <button v-else class="primary" @click="emit('close')">{{sample?'返回分析':'返回推演'}}</button>
        </template>
      </div>
    </template>
  </dialog>
</template>
<style scoped>
.rationale summary{display:flex;min-height:44px;align-items:center;cursor:pointer;text-decoration:underline}
.rationale p{margin:6px 0;padding-top:6px;border-top:1px solid #bcdbd1}
#app .replay {
  width:min(862px,95vw);height:min(670px,91dvh);padding:0;color:var(--ink);
  overflow:hidden;border:1px solid var(--line);border-radius:14px;
  font-size:14px;line-height:1.5;background:#fff;overflow-wrap:anywhere;
}
#app .replay[open] {display:flex;flex-direction:column}
.replay::backdrop {background:#0c2b2a63}
#app .replay :is(button,select){min-width:44px;min-height:44px;max-width:100%;margin:0}
#app .replay button{white-space:normal;overflow-wrap:anywhere}
#app .replay :is(button,input,select):focus-visible{outline:2px solid #996226;outline-offset:-2px}
#app .replay select {padding-inline:8px;font-size:14px}
#app .replay p{margin:6px 0}
#app .replay small {font-size:13px;color:#526a63}
#app .replay h2 {font-size:21px;line-height:1.4;margin:3px 0 10px}
#app .replay h3 {font-size:15px;margin:18px 0 5px}
.repHead,.repToolbar,.repFoot,.repPick,.repLead,.repFacts{display:flex;align-items:center;gap:8px}
.repHead,.repToolbar,.repFoot{padding:10px 18px;border-bottom:1px solid var(--line);flex:none}
.repHead strong {font-size:18px;flex-shrink:0}
#app .repHead .repClose {margin-left:auto;font-size:22px;border:0;background:transparent}
#app .repHead select {min-width:0;width:min(250px,45vw)}
.repToolbar {background:#f5f8f6}
.repProgress {display:flex;gap:12px;align-items:center;flex:1;min-width:0;margin:0 6px}
.repProgress b {flex:none;font-variant-numeric:tabular-nums}
#app .repProgress input {min-width:45px;flex:1;height:44px;margin:0;padding:0;accent-color:var(--green);cursor:pointer}
.repBody {display:grid;grid-template-columns:194px minmax(0,1fr);flex:1;min-height:0;overflow:auto;overscroll-behavior:contain}
.repHistory {background:#f8fbfa;padding:10px;border-right:1px solid var(--line);min-width:0;overflow:auto}
#app .repHistory button {display:block;width:100%;padding:6px 12px;text-align:left;border:0;background:transparent}
#app .repHistory button:hover {background:#e9f2ef}
#app .repHistory button[aria-pressed=true] {background:#dcefE9;color:#0e513e;box-shadow:inset 3px 0 var(--green)}
.repHistory button :is(small,b){display:block;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
.repDetail {min-width:0;padding:18px 22px}
#app .repDetail .repSave{float:right;margin:0 0 5px 8px;font-size:13px;padding-inline:9px}
.repDetail :is(.repLine,.repPick,.repHint){clear:both}
.repLine {color:#4b625e}
.repHint {background:#fef5e8;padding:10px;border-radius:8px;color:#70400f}
#app .repPick {font-weight:600;margin:4px 0 8px}
#app .repPick select {min-width:0;flex:1}
.repLead,.repNext {padding:10px 12px;margin-top:10px;border-radius:7px;color:#125345;background:#e6f4ee}
.repLead {justify-content:space-between;flex-wrap:wrap}
.repLead span {font-size:13px}
.repConsequence {flex-basis:100%}
#app .repFoot button.repDanger {background:#953913;color:white;border-color:#953913}
.repOther {display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-top:14px}
.repGuard,.repChange {display:flex;flex-wrap:wrap;align-items:baseline;gap:6px;padding:8px 0;border-bottom:1px solid #e0ebe6;font-variant-numeric:tabular-nums}
.repGuard b {color:#10654c}
.repGuard span {color:#3e5c54;margin-left:auto}
.repChange span:first-child {margin-right:auto}
.repChange b {min-width:40px;text-align:right;color:#09694b}
#app .replay .repShort {color:#96500e}
.repNext small {margin-right:8px}
.repAlert {padding:10px 14px;color:#883419;background:#fff2df}
.repFacts {flex-wrap:wrap;font-size:13px;color:#4d6861;margin-top:10px;gap:8px 14px}
.repFacts b {color:#123c34}
.repFoot {justify-content:flex-end;flex-wrap:wrap;border-top:1px solid var(--line);border-bottom:0}
.repFoot p {flex:1 1 220px}
@media(max-width:680px) {
  #app .replay {width:100vw;max-width:100vw;height:100dvh;max-height:100dvh;border:0;border-radius:0}
  .repHead,.repToolbar,.repFoot {padding:6px 12px}
  .repDetail {padding:14px}
  .repHistory {display:none}
  .repBody {display:block}
  .repToolbar {flex-wrap:wrap}
  .repProgress {order:-1;flex-basis:100%;margin:0}
  #app .repToolbar button {flex:1;padding:4px 6px}
  .repToolbar {gap:3px 6px}
  .repGuard {display:grid;gap:0}
  .repGuard span {margin-left:0}
  .repFoot p {flex-basis:100%}
  .repFoot button {flex:1;min-width:0}
}
@media(max-height:490px) {
  .repHead,.repToolbar,.repFoot{padding:4px 12px}
  .repFoot p {max-height:62px;overflow:auto}
}
</style>
