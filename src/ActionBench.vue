<script setup lang="ts">
import { computed, onMounted, onBeforeUnmount, ref, shallowRef, watch } from "vue";
import { actionFixture, testCases, withCondition, tryAction, emptyBatch, sampleBatch, type BatchResult } from "./actionBench";
import BenchWorker from "./actionBench.worker?worker&inline";
import { effectText, type Scenario } from "./engine";
import type { Draft } from "./model";
import Glyph from "./Glyph.vue";

const props=defineProps<{d:Draft;initial:{stage:number;action:number}}>();
const emit=defineEmits<{close:[];edit:[stage:number,action:number];save:[stage:number,action:number];transfer:[text:string]}>();
const dialog=ref<HTMLDialogElement>();
const choices=computed(()=>props.d.sequence!.phases.flatMap((p,stage)=>
  p.bid?[]:p.moves.map((m,action)=>({stage,action,label:p.name+" · "+m.name,key:stage+":"+action}))));
const key=ref(props.initial.stage+":"+props.initial.action);
const selected=computed(()=>choices.value.find(x=>x.key===key.value)??choices.value[0]);
const seed=ref(props.d.sequence?.run?.seed??42);
const custom=ref(false), selectedCase=ref(0), index=ref(0), amount=ref(0), offset=ref(0);
const describe=(e:unknown)=>e instanceof Error?e.message:String(e);
const fixture=computed(()=>{
  const row=selected.value;
  if(!row)return {error:"当前没有可单独验证的行动。请先添加一条普通行动。暗标请在回合推演里逐人提交。"};
  try{return {data:actionFixture(props.d,row.stage,row.action)}}
  catch(e){return {error:describe(e)}}
});
const base=computed(()=>fixture.value.data);
const cases=computed(()=>base.value?testCases(base.value):[]);
function reset(){
  selectedCase.value=offset.value=0;
  custom.value=false;
  const c=base.value;
  if(c){
    index.value=Math.max(0,c.resources.findIndex(r=>r.id===c.phases[0].moves[0].effects[0]?.id));
    amount.value=c.resources[index.value]?.start??0;
  }
}
watch(base,reset,{immediate:true});
const condition=computed(()=>custom.value?{label:"自定起点",index:index.value,amount:amount.value}:cases.value[selectedCase.value]);
function test(c:Scenario,i:number,n:number){
  try{
    const sample=withCondition(c,i,n);
    const result=tryAction(sample,seed.value);
    return {result,sample,label:result.failure?(result.allowed?"全员失败":"开局已失败"):result.allowed?"可执行":"不能执行"};
  }catch(e){return {error:describe(e),label:"检查数值"}}
}
const current=computed(()=>{
  const c=base.value, x=condition.value;
  if(c&&x)return test(c,x.index,x.amount);
});
const pageSize=6;
const results=computed(()=>cases.value.slice(offset.value,offset.value+pageSize).map((t,i)=>({
  ...t,i:i+offset.value,check:test(base.value!,t.index,t.amount),
})));
function flip(delta:number){
  offset.value=Math.max(0,offset.value+delta);
  preset(offset.value);
}
const explanation=computed(()=>{
  const c=base.value,x=condition.value;
  if(!c||!x)return "";
  return x.index===-1?"沿用本稿的开局数值":(c.resources[x.index].shared?"全桌":"每人")+" · "+c.resources[x.index].name+" 起始 "+x.amount;
});
function preset(i:number){
  custom.value=false;selectedCase.value=i;
  const t=cases.value[i];
  if(t.index>=0){index.value=t.index;amount.value=t.amount}
}
const batch=shallowRef<BatchResult>();
const batchSeed=ref(0);
const running=ref(false), issue=ref("");
const limit=100;
let worker:Worker|undefined,timer:number|undefined;
function stop(){
  worker?.terminate();
  worker=undefined;
  window.clearTimeout(timer);
  running.value=false;
}
function clear(){
  stop();issue.value="";batch.value=undefined;
}
watch(current,clear,{flush:"sync"});
function run(){
  if(!current.value?.sample)return;
  clear();
  const sample=JSON.parse(JSON.stringify(current.value.sample)) as Scenario;
  batchSeed.value=seed.value;
  const id=batchSeed.value;
  running.value=true;
  const receive=(res:BatchResult)=>{
    batch.value={...res};
    if(res.done===limit)stop();
  };
  function fallback(){
    worker?.terminate();worker=undefined;
    const r=emptyBatch();
    function chunk(){
      if(!running.value)return;
      try{
        receive(sampleBatch(sample,id,r,Math.min(2,limit-r.done)));
        if(running.value)timer=window.setTimeout(chunk,0);
      }catch(e){stop();issue.value=describe(e)}
    }
    chunk();
  }
  try{
    const task=worker=new BenchWorker();
    task.onmessage=({data})=>{
      if(worker!==task)return;
      if(data.error){stop();issue.value=data.error}
      else receive(data.result);
    };
    task.onerror=e=>{e.preventDefault();if(worker===task)fallback()};
    task.postMessage({sample,seed:id,count:limit});
  }catch{fallback()}
}
function evidence(){
  const c=base.value,x=current.value?.result,r=batch.value;
  if(!x||!c||!selected.value)return;
  const lines=[
    "单步验证 · "+selected.value.label,
    c.profile+" · "+c.players+" 人 · 发牌编号 "+seed.value+" · "+explanation.value,
    effectText(c,c.phases[0].moves[0]),
    current.value!.label+(x.reason?" · "+x.reason:""),
    ...x.changes.map(t=>(t.shared?"全桌":"玩家 1")+" · "+t.name+" "+t.before+" → "+t.after),
    r&&r.done?"分散取样 "+r.done+" 次试发，能执行 "+r.legal+" 次，其中全员失败 "+r.losses+" 次。":"",
    "请在真人试玩中核对这一步的代价和可用时机。",
  ];
  emit("transfer",lines.filter(Boolean).join("\n"));
}
onMounted(()=>dialog.value?.showModal());
onBeforeUnmount(stop);
</script>
<template>
  <dialog class="bench" ref="dialog" aria-label="行动试验台" @close="emit('close')">
    <div class="benchHead">
      <Glyph :i="3" data-tone="test" />
      <h2>行动试验台</h2>
      <span>不改变当前对局</span>
      <button aria-label="关闭行动试验台" @click="dialog?.close()">×</button>
    </div>
    <div class="benchScroll">
      <div class="pair" v-if="selected">
        <label>验证行动
          <select aria-label="验证行动" :value="selected.key" @change="key=($event.target as HTMLSelectElement).value">
            <option v-for="v in choices" :key="v.key" :value="v.key">{{v.label}}</option>
          </select>
        </label>
        <label>发牌编号<input v-model.number="seed" type="number" min="1" max="999999" aria-label="验证发牌编号"/></label>
      </div>
      <p v-if="fixture.error" role="alert" class="caution">{{fixture.error}}</p>
      <template v-if="base">
        <p class="assumptions">{{effectText(base,base.phases[0].moves[0])}}</p>
        <div class="work">
          <div class="cases">
            <h3>换个条件</h3>
            <button v-for="t in results" :key="t.i" :aria-pressed="!custom&&selectedCase===t.i" @click="preset(t.i)">
              <b>{{t.label}}<small v-if="t.index!==-1"> · {{t.amount}}</small></b>
              <span :class="{blocked:!t.check.result?.allowed||t.check.result?.failure}">{{t.check.label}}</span>
            </button>
            <div v-if="cases.length>pageSize" class="casePager">
              <button :disabled="!offset" @click="flip(-pageSize)">上一组</button>
              <small>{{offset+1}}–{{offset+results.length}} / {{cases.length}}</small>
              <button :disabled="offset+pageSize>=cases.length" @click="flip(pageSize)">下一组</button>
            </div>
            <button v-if="base.resources.length" :aria-pressed="custom" @click="custom=true">自定起点</button>
            <div v-if="custom" class="custom">
              <label>资源<select v-model.number="index" aria-label="试验资源" @change="amount=base!.resources[index].start">
                <option v-for="(r,i) in base.resources" :key="r.id" :value="i">{{r.name}}</option>
              </select></label>
              <label>起始值<input v-model.number="amount" type="number" min="0" max="9999" aria-label="试验起始值"/></label>
            </div>
          </div>
          <div class="reading" v-if="current">
            <div class="proof" :class="{risk:current.error||!current.result?.allowed||current.result.failure}" aria-live="polite">
              <small>{{explanation}}</small>
              <h3>{{current.label}}</h3>
              <p v-if="current.error||current.result?.reason">{{current.error||current.result?.reason.replace(/^全员失败 · /,"")}}</p>
              <template v-if="current.result?.allowed">
                <div class="change" v-for="v in current.result.changes" :key="v.name">
                  <span>{{v.shared?"全桌":"玩家 1"}} · {{v.name}}</span>
                  <strong>{{v.before}} → {{v.after}}</strong>
                </div>
                <div class="change" v-if="current.result.hand">
                  <span>玩家 1 · 手牌张数</span><strong>{{current.result.hand[0]}} → {{current.result.hand[1]}}</strong>
                </div>
                <p v-if="!current.result.changes.length">这一步没有改变资源数量。</p>
              </template>
            </div>
            <small>{{base.profile}} · {{base.players}} 人。假设玩家 1 开局先做这一步，保留即时失败条件，不结算整局。</small>
            <section v-if="base.hand||base.phases[0].moves[0].draw" class="sampling">
              <button v-if="!running" :disabled="!!current.error" @click="run">连续试发 100 次</button>
              <button v-else @click="stop">停止试发</button>
              <small v-if="!batch">从这个编号开始分散取样，看看有多少次能执行。</small>
              <div v-else role="status">
                <p>试发 {{batch.done}} 次，能执行 <strong>{{batch.legal}} 次</strong>，其中全员失败 {{batch.losses}} 次。</p>
                <small v-if="!running">编号 {{batchSeed}} 起分散取样，仅代表本批结果。</small>
                <small v-for="(n,reason) in batch.blockers" :key="reason">{{reason}} · {{n}} 次</small>
                <div v-if="!running" class="examples">
                  <button v-if="batch.firstLegal&&batch.firstLegal!==seed" @click="seed=batch.firstLegal">试可用编号 {{batch.firstLegal}}</button>
                  <button v-if="batch.firstBlocked&&batch.firstBlocked!==seed" @click="seed=batch.firstBlocked">试受阻编号 {{batch.firstBlocked}}</button>
                </div>
              </div>
              <p v-if="issue" role="alert">{{issue}}</p>
            </section>
          </div>
        </div>
      </template>
    </div>
    <div class="benchFoot">
      <button @click="emit('edit',selected?.stage??0,selected?.action??0)">{{selected?'编辑这条行动':'去机制编排'}}</button>
      <button v-if="selected&&base" @click="emit('save',selected.stage,selected.action)">存为行为资产</button>
      <button v-if="current?.result" class="primary" :disabled="running" @click="evidence">记为待验证问题</button>
    </div>
  </dialog>
</template>
<style scoped>
#app .bench {padding:0;width:min(822px,96vw);max-height:92dvh;border:1px solid var(--line);border-radius:16px;background:white;color:var(--ink);font-size:14px;line-height:1.55;overflow:hidden;overflow-wrap:anywhere}
#app .bench[open] {display:flex;flex-direction:column}
.bench::backdrop {background:rgb(10 33 34 / 35%)}
.benchHead,.benchFoot,.examples {display:flex;align-items:center;gap:10px}
.benchHead,.benchFoot {flex:none;padding:10px 20px}
.benchHead {border-bottom:1px solid var(--line)}
.benchHead .glyph {width:32px;height:32px;padding:6px;border-radius:9px}
#app .benchHead button {margin-left:auto;font-size:20px;background:transparent;border-color:transparent;min-width:44px}
#app .bench h2 {margin:0;font-size:20px}
#app .bench h3 {font-size:16px;margin:0 0 8px}
#app .bench :is(input,select,button) {min-height:44px;max-width:100%;font-size:14px}
#app .bench :is(input,select) {min-width:0;width:100%;margin:4px 0 0}
#app .bench label {margin:0;min-width:0;color:var(--muted);font-size:13px}
#app .bench p {margin:6px 0}
#app .bench small,.benchHead span {color:var(--muted);font-size:13px;display:block}
.benchScroll {padding:16px 20px 20px;overflow:auto;min-height:0;overscroll-behavior:contain}
.pair,.work,.custom {display:grid;gap:12px;grid-template-columns:minmax(0,1fr) minmax(110px,24%)}
.work {grid-template-columns:minmax(0,1fr) minmax(0,1.22fr);gap:22px;margin-top:12px;border-top:1px solid var(--line);padding-top:16px}
#app .cases button {display:flex;gap:4px;align-items:center;justify-content:space-between;margin:3px 0;width:100%;text-align:left;border-color:transparent;background:var(--paper);white-space:normal}
#app .cases button[aria-pressed=true] {box-shadow:inset 3px 0 var(--green);color:#144a3b;background:#dff1ea}
#app .cases button small {display:inline}
.casePager {display:flex;align-items:center;gap:6px;justify-content:space-between}
#app .casePager button {width:auto;background:white;border-color:var(--line)}
.cases span {color:#145640;flex:none;font-size:13px}
.cases .blocked {color:#824600}
.custom {grid-template-columns:minmax(0,1.4fr) minmax(0,1fr);margin-top:10px}
.proof,.caution {background:#eff7f4;border-radius:10px;padding:16px;margin-bottom:10px;color:#154c3f}
.proof.risk,.caution {background:#fff4e3;color:#723b0a}
#app .proof h3 {font-size:22px;margin:3px 0 8px}
.change {display:flex;justify-content:space-between;gap:8px;padding-block:6px;border-top:1px solid #173a361a}
.change strong {flex:none;font-size:16px;font-variant-numeric:tabular-nums}
.sampling {margin-top:12px;display:grid;justify-items:start;gap:6px}
.examples,.benchFoot {flex-wrap:wrap}
.benchFoot {border-top:1px solid var(--line)}
.benchFoot .primary {margin-left:auto}
@media(max-width:660px){
  #app .bench {border-radius:0;border:0;width:100vw;max-width:100vw;max-height:100dvh;height:100dvh}
  .benchHead,.benchFoot {padding:6px 12px;gap:6px}
  #app .benchHead span {font-size:12px}
  #app .benchHead h2 {font-size:17px;flex:none}
  .benchHead {gap:6px}
  .benchScroll {padding:12px}
  .work {grid-template-columns:1fr;gap:10px}
  .pair {grid-template-columns:minmax(0,1fr) 94px;gap:7px}
  #app .benchFoot button {padding-inline:7px;font-size:13px;flex:1 1 auto}
  .proof {padding:12px}
}
</style>
