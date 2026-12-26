<script setup lang="ts">
import { computed, ref, shallowRef, watch, onBeforeUnmount, nextTick } from "vue";
import type { Draft } from "./model";
import type { Scenario } from "./engine";
import { assignStrategy, setupArena, variables, alternate, type Arena } from "./arena";
import { type Strategy } from "./strategy";
import { balanceBatch, balanceIssues, type BalancePlan, type BalanceMessage } from "./balance";
import type { Report } from "./arenaReport";
import BalanceWorker from "./balance.worker?worker&inline";
import Qty from "./Qty.vue";
import BalanceResults from "./BalanceResults.vue";
import StrategyTuner from "./StrategyTuner.vue";

const props=defineProps<{d:Draft;c:Scenario;seat:number}>();
const emit=defineEmits<{checkpoint:[];strategy:[index:number,collect:boolean];go:[tool:number]}>();
const arena=computed(()=>setupArena(props.d,props.c.players));
const players=computed(()=>arena.value.strategies.slice(0,props.c.players));
const fields=computed(()=>variables(props.c));
const field=computed(()=>fields.value.find(r=>r.key===arena.value.change?.resource));
const groups=computed(()=>arena.value.count*(arena.value.rotate?props.c.players:1));
const tuning=ref<number>(), selected=ref(0), expanded=ref(false);
const batches=shallowRef<Report[]>([]);
const question=ref("");
const running=ref(false), done=ref(0), notice=ref("");
const top=ref<HTMLElement>();
const jobs=computed(()=>{
  const a=arena.value;
  const p:BalancePlan={scenario:props.c,strategies:players.value,seed:a.seed,count:a.count,rotate:a.rotate};
  const entries=[{plan:p,label:"A · 当前方案"}];
  let errors:string[]=[];
  try {
    errors=balanceIssues(p);
    if(!errors.length){
      const b=alternate(props.c,a.change);
      if(b){
        const second={...p,scenario:b.scenario};
        entries.push({plan:second,label:"B · "+b.label});
        errors=balanceIssues(second).map(m=>"B 组 · "+m);
      }
    }
  }catch(e){errors=[message(e)]}
  return {entries,errors};
});
const key=computed(()=>JSON.stringify([props.d.id,props.c,props.d.arena]));
watch(key,()=>{
  stop();notice.value="";batches.value=[];tuning.value=undefined;
  if(selected.value>=players.value.length)selected.value=0;
},{flush:"sync"});
watch(()=>props.seat,i=>{selected.value=i;expanded.value=i>=6},{immediate:true});
function message(e:unknown){return e instanceof Error?e.message:String(e)}
function set(change:Partial<Arena>){
  const a={...arena.value,...change};
  if(!a.change)delete a.change;
  emit("checkpoint");props.d.arena=a;emit("checkpoint");
}
function compare(key?:string){
  const f=fields.value.find(r=>r.key===key);
  set({change:f?{resource:f.key,value:f.value<f.max?f.value+1:Math.max(0,f.value-1)}:undefined});
}
function apply(i:number,s:Strategy,collect=false){
  selected.value=i;
  tuning.value=undefined;
  emit("checkpoint");
  assignStrategy(props.d,props.c.players,i,s);
  emit("checkpoint");
  if(collect)emit("strategy",i,true);
}
function copyAll(i:number,s:Strategy){
  if(!confirm("让当前 "+players.value.length+" 人都使用「"+s.name+"」？原策略可以撤销恢复。"))return;
  const all=arena.value.strategies.map((old,index)=>index<props.c.players?{...s}:old);
  selected.value=i;tuning.value=undefined;set({strategies:all});
}
function describe(s:Strategy){
  return s.preset==="random"?"从合法行动中随机选择":s.preset==="priority"?"选择首个合法行动":
    "得分 "+s.points+"　储备 "+s.reserve+"　冒险 "+s.risk+(s.action?" · 偏好"+s.action:"");
}
let task:Worker|undefined, timer:number|undefined, generation=0;
function stop(){
  ++generation;
  task?.terminate();task=undefined;
  window.clearTimeout(timer);
  running.value=false;
}
onBeforeUnmount(stop);
function start(){
  if(running.value||jobs.value.errors.length)return;
  // Persist reproducible inputs, never the worker's live buffers.
  if(!props.d.arena)set({});
  stop();batches.value=[];notice.value="";running.value=true;done.value=0;
  const stamp=generation;
  const queue=JSON.parse(JSON.stringify(jobs.value.entries)) as typeof jobs.value.entries;
  const result:Report[]=[];
  function fail(e:unknown){stop();notice.value=message(e)}
  function next(){
    if(stamp!==generation)return;
    const {plan,label}=queue[result.length];
    function receive(data:BalanceMessage){
      if(stamp!==generation)return;
      if(data.error){fail(data.error);return}
      done.value=plan.count*result.length+data.done;
      if(!data.result)return;
      task?.terminate();task=undefined;
      result.push({label,plan,result:data.result});
      if(result.length<queue.length){next();return}
      stop();
      batches.value=result;
      nextTick(()=>{top.value?.scrollIntoView({block:"start"});top.value?.focus({preventScroll:true})});
    }
    function fallback(){
      task?.terminate();task=undefined;
      let count=0;
      try{
        const batch=balanceBatch(plan);
        function chunk(){
          if(stamp!==generation)return;
          try{
            const start=performance.now();
            do{if(batch.step())count++}while(count<plan.count && performance.now()-start<8);
            receive({done:count,total:plan.count,result:count===plan.count?batch.summary():undefined});
            if(count<plan.count)timer=window.setTimeout(chunk,8);
          }catch(e){fail(e)}
        }
        timer=window.setTimeout(chunk,0);
      }catch(e){fail(e)}
    }
    try{
      const worker=task=new BalanceWorker();
      worker.onmessage=({data})=>{if(task===worker)receive(data)};
      worker.onerror=e=>{e.preventDefault();if(task===worker)fallback()};
      worker.postMessage(plan);
    }catch{fallback()}
  }
  next();
}
</script>
<template>
 <section ref="top" class="arena" tabindex="-1" aria-label="自动试玩与平衡分析">
  <div class="start">
   <div><h2>{{batches.length?'自动试玩结果':'谁更常赢，和座位有关吗？'}}</h2>
    <p>{{c.players}} 人 · {{arena.count}} 组{{arena.rotate?'换座':'固定座位'}} · {{arena.change?'两套方案各 ':''}}{{groups}} 局</p>
   </div>
   <button v-if="running" @click="stop();notice='已停止，未保存中途结果。'">停止 · {{done}} / {{arena.count*jobs.entries.length}} 组</button>
   <button v-else-if="batches.length" @click="batches=[]">调整参数</button>
   <button v-else class="primary" :disabled="!!jobs.errors.length" @click="start">开始自动试玩</button>
  </div>
  <progress v-if="running" :value="done" :max="arena.count*jobs.entries.length" aria-label="自动试玩进度"></progress>
  <p v-if="notice" role="status">{{notice}}</p>
  <p role="alert" v-if="jobs.errors.length">{{jobs.errors[0]}}</p>
  <BalanceResults v-if="batches.length" v-model:question="question" :reports="batches" :d="d" @go="emit('go',$event)" @checkpoint="emit('checkpoint')"/>
  <template v-else>
   <p class="hint">{{arena.rotate?'同一组开局，每位玩家在每个座位各玩一次。':'玩家不换座，策略和座位的影响会混在一起。'}}只执行已编排的规则。点玩家可调整偏好。</p>
   <div class="team">
    <button v-for="(s,i) in players.slice(0,expanded?players.length:6)" :key="i"
      :aria-label="'调整玩家 '+(i+1)+' 的策略'"  :disabled="running" @click="tuning=i">
     <b>P{{i+1}}</b><span><strong>{{s.name}}</strong><small>{{describe(s)}}</small></span>
     <span aria-hidden="true">›</span>
    </button>
   </div>
   <button v-if="players.length>6" @click="expanded=!expanded">{{expanded?'收起': '查看全部 '+players.length+' 人'}}</button>
   <div class="tools">
    <button :disabled="running" @click="emit('strategy',selected,false)">策略资产</button>
    <button :disabled="running" @click="emit('go',6)">调整人数</button>
    <button v-if="fields.length || arena.change" :disabled="running" :aria-pressed="!!arena.change"
      @click="compare(arena.change?undefined:fields[0]?.key)">{{arena.change?'取消对照':'只改一项做对照'}}</button>
   </div>
   <div v-if="arena.change" class="ab">
    <strong>A · 当前方案　→　B · 临时副本</strong>
    <div class="options">
     <label>对照项<select aria-label="对照项" :disabled="running" :value="arena.change.resource" @change="compare(($event.target as HTMLSelectElement).value)">
       <option v-for="f in fields" :key="f.key" :value="f.key">{{f.label}} · 当前 {{f.value}}</option>
     </select></label>
     <Qty :model-value="arena.change.value" :max="field?.max" @update:model-value="set({change:{resource:arena.change!.resource,value:$event}})">B 组数值</Qty>
    </div>
    <small>两套方案沿用相同策略、座次和开局编号。变动只在这次模拟生效。</small>
   </div>
   <details>
    <summary>调整组数与座位 · 起始编号 {{arena.seed}}</summary>
    <div class="options">
      <Qty :model-value="arena.count" :min="1" :max="1000" @update:model-value="set({count:$event})">取样组数</Qty>
      <Qty :model-value="arena.seed" :min="1" :max="999999" @update:model-value="set({seed:$event})">起始编号</Qty>
      <label>座位安排<select aria-label="座位安排" :value="arena.rotate?'rotate':'fixed'" @change="set({rotate:($event.target as HTMLSelectElement).value==='rotate'})">
        <option value="rotate">循环换座</option><option value="fixed">固定座位</option></select></label>
    </div>
    <p>相同规则、开局和策略配合同一编号，可以重现这一批结果。循环换座会保留相邻次序，局内先手仍按原规则执行。</p>
   </details>
  </template>
  <StrategyTuner v-if="tuning!==undefined && players[tuning]" :strategy="players[tuning]" :index="tuning" :c="c"
    @all="s=>copyAll(tuning!,s)" @save="(s,collect)=>apply(tuning!,s,collect)" @close="tuning=undefined"/>
 </section>
</template>
<style scoped>
.arena{container-type:inline-size;outline:none;scroll-margin-top:70px;margin-top:10px;color:var(--ink);font-size:14px;line-height:1.55;overflow-wrap:anywhere}
.start,.tools,.options{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
.start{background:#103f3b;color:white;padding:16px 20px;border-radius:12px;justify-content:space-between}
#app .start h2{font-size:18px;color:white;margin:0}
#app .start p{color:#daebe4;margin:4px 0 0}
#app .start button{background:#ffedc1;border:none;color:#183c38;font-weight:bold;padding-inline:20px}
#app .arena :is(button,select,summary,input){min-height:44px;min-width:0;max-width:100%;white-space:normal}
.arena progress{width:100%;accent-color:#126554}
.team{display:grid;gap:8px;grid-template-columns:repeat(2,minmax(0,1fr))}
#app .team button{display:grid;align-items:center;gap:10px;grid-template-columns:auto 1fr auto;text-align:left;padding:12px;line-height:1.45;white-space:normal}
.team button b{background:#e2f1ea;color:#125846;padding:5px 8px;border-radius:8px;font-variant-numeric:tabular-nums}
.team button span:last-child{font-size:22px;color:#25675b}
.team small{display:block;font-size:13px;color:#49605c;margin-top:2px}
.tools{margin:12px 0}
#app .arena summary{display:flex;align-items:center;color:#145b4f;cursor:pointer;font-weight:600;gap:8px}
.arena summary:before{content:'▸'}
.arena details[open] summary:before{content:'▾'}
.arena details,.ab{padding:4px 14px;border:1px solid var(--line);border-radius:10px;background:white;margin:8px 0}
.arena .ab{padding-block:12px;background:#eaf3ee}
.options{margin:8px 0;align-items:flex-end}
#app .options :deep(label){flex:1 1 100px;min-width:0;display:grid;gap:4px}
#app .options :deep(input),.options select{width:100%;min-width:0;max-width:100%;min-height:44px}
#app .ab label:first-child{flex-basis:160px}
.arena [role=alert]{background:#fff1da;padding:10px;color:#80380e}
#app .hint{font-size:14px;margin:12px 0;color:#3e5e56}
@container(max-width:555px){
 .team{grid-template-columns:1fr}
 .start{padding:14px}.start button{flex:1 1 100%}
 #app .team button{padding:8px 12px}
 .tools button{flex:auto}
}
</style>
