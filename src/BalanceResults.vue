<script setup lang="ts">
import { computed, defineAsyncComponent, ref, shallowRef, watch } from "vue";
import type { Draft } from "./model";
import { activeGoal } from "./study";
import { exampleFor, gap, headline, overview, reportMarkdown, share, shift, simulationNote, type Report } from "./arenaReport";
import { output } from "./io";
const props=defineProps<{reports:Report[];d:Draft}>();
const emit=defineEmits<{go:[i:number];checkpoint:[]}>();
const Replay=defineAsyncComponent(()=>import("./Replay.vue"));
const view=ref<"players"|"seats"|"actions">("players");
const labels={players:"玩家策略",seats:"座位",actions:"行动机会"};
const group=ref(0),example=ref(0),note=defineModel<string>("question",{required:true}),status=ref(""),saved=ref("");
const current=computed(()=>props.reports[group.value]);
const result=computed(()=>current.value.result);
const first=computed(()=>props.reports[0].result);
const replay=shallowRef<ReturnType<typeof exampleFor>>();
const rows=computed(()=>view.value==="actions"?[]:result.value[view.value].map((r,i)=>({
  ...r,label:view.value==="players"?"P"+(i+1)+" · "+current.value.plan.strategies[i].name:(i+1)+" 号座",
  delta:group.value?shift(first.value[view.value==="players"?"players":"seats"][i].win,r.win):"",
})));
const order=computed(()=>result.value.examples[example.value]?.order.map((v,i)=>(i+1)+" 号座 P"+(v+1)).join(" · "));
const goal=computed(()=>activeGoal(props.d));
const collected=computed(()=>saved.value && props.d.plays.some(p=>p.id===saved.value));
function blockedRate(r:Report["result"]){return r.visits?share(r.blocked/r.visits):"无行动机会"}
function show(){
  try{replay.value=exampleFor(current.value,result.value.examples[example.value])}
  catch(e){status.value=String(e)}
}
watch(group,()=>{example.value=0;replay.value=undefined},{flush:"sync"});
function collect(){
  const record=simulationNote(props.d,props.reports,note.value);
  emit("checkpoint");
  props.d.plays.unshift(record);
  saved.value=record.id!;
  emit("checkpoint");
  status.value="模拟证据已存入试玩记录。";
}
async function download(){
  try{
    const ok=await output(props.d.title+"-自动试玩","md",reportMarkdown(props.reports,note.value));
    status.value=ok?"已发起报告导出。":"已取消导出。";
  }catch(e){status.value=String(e)}
}
</script>
<template>
 <div class="results">
  <div class="contrast" v-if="reports.length>1">
   <b>只改一项 · {{reports[1].label.slice(4)}}</b>
   <p>座位份额差 {{gap(first.seats)}} → {{gap(reports[1].result.seats)}}<br/>
    无合法行动的比例 {{blockedRate(first)}} → {{blockedRate(reports[1].result)}}</p>
   <div class="switch"><button v-for="(r,i) in reports" :key="i" :aria-pressed="i===group" @click="group=i">{{i?'B · 查看变化':'A · 当前方案'}}</button></div>
  </div>
  <div class="metric" aria-live="polite">
   <strong>{{headline(result)}}</strong>
   <span>{{overview(result)}}</span>
  </div>
  <div class="switch" aria-label="比较维度">
   <button v-for="(label,key) in labels" :key="key" :aria-pressed="view===key" @click="view=key">{{label}}</button>
  </div>
  <div v-if="view!=='actions'" class="table">
   <p v-if="view==='seats'">座位份额差 {{gap(result.seats)}} · {{current.plan.scenario.rotate?'每轮轮换先手':'先手固定'}}。座位编号按开局顺序。</p>
   <div v-for="r in rows" :key="r.label" class="balRow">
    <b>{{r.label}}</b>
    <div class="trend"><div class="track" v-if="r.win!==null"><i :style="{width:share(r.win)}"></i></div>
     <strong>{{share(r.win)}}</strong></div>
    <span>均分 {{r.score.toFixed(2)}}</span>
    <small v-if="r.delta && r.delta!=='—'">较 A {{r.delta}}</small>
   </div>
   <p>获胜份额只计已排名局，并列平分。均分按全部对局的基础分计算。</p>
  </div>
  <div class="table" v-else>
   <p>共 {{result.visits}} 次行动机会，{{result.blocked}} 次无合法行动。被迫跳过 {{result.passes}} 次，必须行动却卡住 {{result.stalled}} 次。</p>
   <div class="balAction" v-for="a in result.actions" :key="a.phase+'-'+a.action">
    <b>{{current.plan.scenario.phases[a.phase].name}} · {{current.plan.scenario.phases[a.phase].moves[a.action].name}}</b>
    <span>进入 {{a.visits}} 次 · 可选 {{a.legal}} 次 · 选中 {{a.chosen}} 次</span>
   </div>
   <p v-if="!result.actions.length">阶段中还没有行动。请回「阶段与行动」添加选项。</p>
  </div>
  <div class="cautions" v-if="result.cautions.length">
   <div v-for="t in result.cautions" :key="t">{{t}}</div>
  </div>
  <details class="precision">
   <summary>怎么看这组数据？</summary>
   <p>参与者仅执行预设规则，结果不能预测真人表现。初始编号 {{current.plan.seed}} · 平均 {{result.rounds.toFixed(2)}} 轮 · {{result.steps.toFixed(1)}} 步。</p>
   <template v-if="rows[0]?.low!=null">
    <p>下列参考范围假设不同开局编号相互独立，同一编号换座合为一组。用来提醒取样波动，不代表真实胜率区间。</p>
    <div v-for="r in rows" :key="r.label">{{r.label}}　{{share(r.low)}} 至 {{share(r.high)}}</div>
   </template>
  </details>
  <div class="review">
   <label>回放样本<select v-model="example" aria-label="回放样本">
    <option v-for="(e,i) in result.examples" :key="i" :value="i">{{e.label}} · 编号 {{e.seed}}</option>
   </select></label>
   <button class="primary" @click="show">看决策</button>
   <small>{{order}}</small>
  </div>
  <div class="evidence">
   <strong>留给真人试玩的问题</strong>
   <p>{{goal?'关联目标 · '+goal.title:'这条记录会单独标为模拟分析，可在试玩记录中作为修改依据。'}}</p>
   <label v-if="!collected"><input v-model="note" maxlength="480" aria-label="待验证问题" placeholder="例如，后手是否经常买不到燃料？（选填）"/></label>
   <div class="tools">
    <button v-if="!collected" @click="collect">存为模拟证据</button>
    <button v-else @click="emit('go',5)">查看试玩记录</button>
    <button @click="download">导出平衡报告</button>
   </div>
   <small role="status" v-if="status">{{status}}</small>
  </div>
  <Replay v-if="replay && d.sequence" :s="{...d.sequence,run:replay.run,branches:[]}" :sample="replay.sample" :d="d"
   :c="current.plan.scenario" initial="review" @close="replay=undefined"/>
 </div>
</template>
<style scoped>
.results{font-variant-numeric:tabular-nums}
.metric{display:grid;gap:4px;padding:14px 0}
.metric strong{font-size:17px;color:#124e43}
.results p,.results small,.metric span{font-size:13px;color:#415d57;margin:6px 0}
.switch{display:flex;align-items:stretch;gap:4px;background:#e5ecea;border-radius:10px;padding:4px}
#app .switch button{flex:1;box-shadow:none;border:none;background:transparent;padding:5px;white-space:normal}
#app .results :is(button,select,input,summary){min-height:44px;max-width:100%;min-width:0}
#app .switch [aria-pressed=true]{background:#fff;color:#105142;box-shadow:inset 0 -2px #136453;font-weight:bold}
.table,.evidence{background:white;padding:6px 16px;border-radius:12px;margin:10px 0;border:1px solid var(--line)}
.balRow,.balAction{display:grid;grid-template-columns:1.1fr 1fr auto;gap:8px 18px;align-items:center;border-bottom:1px solid #e2ebe8;padding:10px 0}
.balAction{grid-template-columns:1fr auto}
.balAction:last-child{border-bottom:0}
.balRow small{grid-column:1/-1;margin:0;color:#17594e}
.trend{display:flex;align-items:center;gap:8px}
.track{flex:1;background:#e6efeb;border-radius:4px;height:10px}
.track i{display:block;background:#137260;border-radius:4px;height:100%}
.trend strong{width:4.5em;text-align:right;color:#115a50}
.cautions{background:#fff1db;color:#793e15;padding:10px 14px;border-radius:9px}
.precision summary{padding:12px 0;color:#155448;cursor:pointer}
.review,.contrast{background:#e6f2ed;padding:14px;border-radius:12px;margin-top:12px}
.review{display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:end;gap:6px 10px}
#app .review label{display:grid;gap:4px;min-width:0}
#app .review select,#app .evidence input{width:100%}
.review small{grid-column:1/-1;margin:0}
.tools{display:flex;gap:8px;flex-wrap:wrap;margin:10px 0 0}
.evidence{padding-block:14px}
@container(max-width:530px){
 .balRow{grid-template-columns:minmax(0,1fr) auto;gap:8px 14px}.balRow span{white-space:nowrap}
 .trend{grid-area:2/1/3/3}
 .balAction{grid-template-columns:1fr;gap:4px}
 .review{display:flex;flex-direction:column;align-items:stretch}
 .tools button{flex:auto}
}
</style>
