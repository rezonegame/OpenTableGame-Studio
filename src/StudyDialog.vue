<script setup lang="ts">
import {computed,onMounted,ref,watch} from "vue";
import type {Draft} from "./model";
import type {Session} from "./design";
import {originLabel,elapsed} from "./trialLog";
import {activeGoal,createGoal,saveDecision,saveReview,human,measured,goalTest,cautions,comparison,outcomes,strategies,type Note,type Decision} from "./study";
import TargetChange from "./TargetChange.vue";
import type {TargetChangeSet,TargetLocation} from "./target160";
const props=defineProps<{d:Draft;mode:"goal"|"decision"|"review";note?:Note}>();
const emit=defineEmits<{close:[msg?:string];source:[v:TargetLocation];checkpoint:[];retest:[a:Decision];decide:[]}>();
const dialog=ref<HTMLDialogElement>();
const heading={goal:"设计目标",decision:"修改决策",review:"目标与复测"}[props.mode];
const goal=computed(()=>activeGoal(props.d));
const issue=props.d.items.find(p=>p.id===props.d.playIssue&&p.issue);
const title=ref(""),criterion=ref(""),hypothesis=ref(""),metric=ref(""),track=ref(false),linked=ref(!!issue);
const threshold=ref(1),direction=ref<"min"|"max">("min");
const target=ref<TargetChangeSet>(),blocked=ref(false),warning=ref("");
const actions=computed(()=>props.d.decisions?.filter(a=>a.goalId===goal.value?.id)??[]);
const sessions=computed(()=>props.d.sessions?.filter(s=>s.id&&s.end&&s.goalId===goal.value?.id)??[]);
const actionId=ref(sessions.value[0]?.decisionId??"");
const action=computed(()=>actions.value.find(a=>a.id===actionId.value)??actions.value[0]);
const retests=computed(()=>action.value?sessions.value.filter(s=>s.decisionId===action.value?.id):[]);
const rightId=ref("");
const right=computed(()=>retests.value.find(s=>s.id===rightId.value)??retests.value[0]);
const left=computed(()=>sessions.value.find(s=>s.id===action.value?.baseline));
const pair=computed(()=>left.value&&right.value?comparison(props.d,left.value,right.value):[]);
const outcome=ref<typeof outcomes[number]>("证据不足");
const conclusion=ref("");
watch(right,()=>{conclusion.value="";outcome.value="证据不足"});
const plan=ref(""),reason=ref(""),strategy=ref<Decision["strategy"]>("试改");
const base=ref(sessions.value.find(s=>s.id===props.note?.sessionId)?.id??sessions.value[0]?.id??"");
const original=computed(()=>sessions.value.find(s=>s.id===base.value)?.test?.target??goal.value?.target);
const picked=ref<Note[]>(props.note?[props.note]:[]);
const search=ref(""),limit=ref(20);
const eligible=computed(()=>props.d.plays.filter(v=>(!v.goalId||v.goalId===goal.value?.id)));
const notes=computed(()=>{
  const q=search.value.trim().toLowerCase();
  return eligible.value.filter(v=>!q||[v.text,v.tag,v.role,v.goalTitle,originLabel(v)].join(" ").toLowerCase().includes(q));
});
const sources=computed(()=>new Map(props.d.plays.map(v=>[v.id,v])));
const stamp=(n:number)=>new Date(n).toLocaleString();
const label=(s:Session)=>[s.edition,s.title,stamp(s.start)].filter(Boolean).join(" · ");
const witnesses=(s:Session)=>props.d.plays.filter(v=>v.sessionId===s.id&&human(v));
const sessionPairs=computed(()=>[left.value,right.value].map((s,i)=>({s,title:i?"复测":"原场次",notes:s?witnesses(s):[]})));
const summary=(v:Note)=>[originLabel(v),v.role,v.round===undefined?"":v.round?"第 "+v.round+" 回合":"开局",stamp(v.date)].filter(Boolean).join(" · ");
const oldReview=computed(()=>action.value?.reviews?.filter(r=>r.sessionId===right.value?.id)??[]);
function save(){
  const d=props.d;
  try{
    emit("checkpoint");
    if(props.mode==="goal"){
      createGoal(d,{title:title.value,criterion:criterion.value,hypothesis:hypothesis.value,
        metric:track.value?{name:metric.value.trim(),threshold:threshold.value,direction:direction.value}:undefined,
        target:target.value,issueId:linked.value?issue?.id:undefined});
      emit("close","目标已设定。开始计时后，记录和问卷会归入本局。");
    }else if(props.mode==="decision"){
      saveDecision(d,{strategy:strategy.value,reason:reason.value,plan:plan.value,baseline:base.value||undefined,target:target.value},picked.value);
      emit("close",target.value?.after?"改稿与决策已一起保存，可一次撤销。":"决策已记录，未改动原稿。");
    }else if(action.value&&right.value){
      saveReview(d,action.value,right.value,outcome.value,conclusion.value);
      emit("close","已保存复测判断 · "+outcome.value);
    }
  }catch(e){warning.value=e instanceof Error?e.message:String(e)}
}
function close(){
  if([title,criterion,hypothesis,plan,reason,conclusion,metric].some(t=>t.value.trim())||target.value?.after)
    if(!confirm("本次填写尚未保存，确定放弃吗？"))return;
  emit("close");
}
onMounted(()=>dialog.value?.showModal());
</script>
<template>
<dialog class="study160" ref="dialog" :aria-label="heading" @cancel.prevent="close">
  <header><h2>{{heading}}</h2><button @click="close" aria-label="关闭目标面板">×</button></header>
  <div class="studyBody" @input="warning=''" @change="warning=''">
    <template v-if="mode==='goal'">
      <p>选一个能观察到的行为。每局都会保留当时的目标和关联内容。</p>
      <label>目标名称<input v-model="title" autofocus maxlength="160" placeholder="例如，让工程师也能独立参与救援"/></label>
      <label>观察标准<textarea v-model="criterion" rows="2" maxlength="600" placeholder="第二轮结束前，工程师不等队友提示就发起一次救援。"></textarea></label>
      <label>设计假设（可选）<input v-model="hypothesis" maxlength="600" placeholder="如果可以用燃料替代列车牌，玩家就能主动出手。"/></label>
      <label class="tick"><input type="checkbox" v-model="track"/>现场计数</label>
      <div class="measureLine" v-if="track">
        <label>观察行为<input v-model="metric" maxlength="64" placeholder="独立救援"/></label>
        <label>每局<select v-model="direction"><option value="min">至少</option><option value="max">至多</option></select></label>
        <label>次数<input type="number" min="0" max="9999" v-model.number="threshold"/></label>
      </div>
      <label v-if="issue" class="tick"><input type="checkbox" v-model="linked"/>关联画板问题 · {{issue.title}}</label>
      <TargetChange :d="d" v-model="target" @invalid="blocked=$event"/>
    </template>
    <template v-else-if="goal">
      <div class="purpose">
        <h3>{{goal.title}}</h3><p>{{goal.criterion}}</p>
        <div v-if="goal.metric">{{goalTest(goal)}}</div>
        <small v-if="goal.hypothesis">假设 · {{goal.hypothesis}}</small>
      </div>
      <template v-if="mode==='decision'">
        <label>对照场次<select aria-label="对照场次" v-model="base"><option value="">暂无原场次</option>
          <option v-for="s in sessions" :key="s.id" :value="s.id">{{label(s)}}</option></select></label>
        <h3>依据 · 已选 {{picked.length}} 条</h3>
        <small>可引用当前目标和未归类记录。原始记录不会被改写。</small>
        <input v-if="eligible.length>5" type="search" aria-label="检索决策依据" placeholder="搜原话、角色或来源" v-model="search"/>
        <div class="pickNotes" tabindex="0" aria-label="选择记录">
          <label v-for="(v,i) in notes.slice(0,limit)" :key="v.id??i" class="tick">
            <input type="checkbox" v-model="picked" :value="v"/><span><b>{{summary(v)}}</b>
            <small v-if="v.sessionId&&v.sessionId!==base">其他场次</small>
            <span class="proofNote">{{v.text}}</span></span>
          </label>
          <button v-if="notes.length>limit" @click="limit+=20">显示更多依据</button>
          <p v-if="!notes.length">暂无符合条件的记录。请先保存一条观察。</p>
        </div>
        <p v-if="picked.length&&!picked.some(human)" class="notice160">所选依据中没有独立的现场笔记或问卷，建议用下一局真人试玩核对。</p>
        <label>决定怎么做<select aria-label="决定怎么做" v-model="strategy"><option v-for="s in strategies" :key="s">{{s}}</option></select></label>
        <label>修改理由<textarea v-model="reason" maxlength="2400" rows="2" placeholder="哪条证据影响了判断？还可能有其他解释吗？"></textarea></label>
        <label>下一步<input v-model="plan" maxlength="1200" placeholder="例如，降低救援费用，复测第 2 轮能否独立出手。"/></label>
        <TargetChange :key="base" :d="d" v-model="target" :initial="original" :editable="strategy==='试改'" @invalid="blocked=$event"/>
      </template>
      <template v-else>
        <label v-if="actions.length>1">查看决策<select aria-label="查看决策" :value="action?.id" @change="actionId=($event.target as HTMLSelectElement).value">
          <option v-for="a in actions" :value="a.id" :key="a.id">{{a.strategy}} · {{a.plan}}</option></select></label>
        <template v-if="action">
          <h3>{{action.strategy}} · {{action.plan}}</h3><p>{{action.reason}}</p>
          <div v-if="right" class="compareSummary">
            <span>{{left?.edition||'原场次'}} → {{right.edition||'复测'}}</span>
            <strong v-if="left?.test?.metric && right.test?.metric">{{measured(left)}} → {{measured(right)}}</strong>
            <strong v-else>{{sessionPairs[0].notes.length}} → {{sessionPairs[1].notes.length}} 条现场笔记与问卷</strong>
            <span v-if="oldReview.length">{{oldReview[0].outcome}} · {{oldReview[0].reason}}</span>
          </div>
          <template v-if="left&&right">
            <p v-if="cautions(left,right).length" class="notice160">{{cautions(left,right).join("，")}}。复测差异可能有多种原因。</p>
            <div v-for="row in pair" :key="row.q" class="scorePair">
              <b>{{row.q}}</b><div>{{row.left}} → {{row.right}}</div>
            </div>
            <small v-if="pair.length">只对照相同题目的平均分，跳过的回答不计入。</small>
          </template>
          <details><summary>引用依据 · {{action.evidence.length}} 条</summary>
            <div class="proof" v-for="id in action.evidence" :key="id">
              <small>{{summary(sources.get(id)!)}}</small><p>{{sources.get(id)?.text}}</p>
            </div>
          </details>
          <details v-if="action.target" :open="!right"><summary>关联原稿 · {{action.target.before.label}}</summary>
          <TargetChange :key="action.id" :d="d" :model-value="action.target" readonly @locate="emit('source',$event)"/></details>
          <label v-if="retests.length>1">复测场次<select v-model="rightId"><option disabled value="">最近复测</option><option v-for="s in retests" :key="s.id" :value="s.id">{{label(s)}}</option></select></label>
          <div class="paired">
            <section v-for="col in sessionPairs" :key="col.title">
              <h3>{{col.title}}<template v-if="col.s?.edition"> · {{col.s.edition}}</template></h3>
              <template v-if="col.s">
                <b v-if="col.s.test?.metric">{{measured(col.s)}}</b>
                <small>{{col.s.title}} · {{stamp(col.s.start)}} · {{elapsed(col.s.end!-col.s.start)}}</small>
                <small>{{col.s.config}} · 价格 {{col.s.price}}</small>
                <small>{{col.s.batches?.join(" / ")||"未指定制作批次"}}</small>
                <p v-if="col.s.test?.target">当时 · {{col.s.test.target.before.label}}<br/>{{col.s.test.target.before.resolved??col.s.test.target.before.text}}</p>
                <details v-if="col.notes.length" open><summary>真人记录 · {{col.notes.length}}</summary>
                  <div v-for="v in col.notes" :key="v.id" class="proof"><small>{{summary(v)}}</small><p>{{v.text}}</p></div>
                </details>
                <small v-else>无单独记录的现场笔记或问卷。</small>
              </template>
              <small v-else>{{col.title==='复测'?'开始复测后将保留新场次。':'这项决策未指定原场次。'}}</small>
            </section>
          </div>
          <template v-if="right">
            <div v-for="r in oldReview" :key="r.at" class="proof"><b>{{r.outcome}} · {{stamp(r.at)}}</b><p>{{r.reason}}</p></div>
            <label>复测判断<select aria-label="复测判断" v-model="outcome"><option v-for="x in outcomes" :key="x">{{x}}</option></select></label>
            <label>判断依据<textarea aria-label="判断依据" v-model="conclusion" maxlength="2400" rows="2" placeholder="发生了什么变化？还有哪些不确定的地方？"></textarea></label>
            <small>按本次记录追加判断，保留以往结论。不会自动改变画板问题的状态。</small>
          </template>
        </template>
        <template v-else>
          <TargetChange v-if="goal.target" :d="d" :model-value="goal.target" readonly @locate="emit('source',$event)"/>
          <h3>已完成 {{sessions.length}} 场</h3>
          <p v-for="s in sessions" :key="s.id">{{label(s)}} {{s.test?.metric?measured(s):''}}</p>
          <p>选一条反馈作为依据，保存决策后就能复测这项修改。</p>
        </template>
      </template>
    </template>
  </div>
  <footer>
    <p role="alert" v-if="warning">{{warning}}</p>
    <button @click="close">{{mode==='review'?'返回':'取消'}}</button>
    <template v-if="mode==='review'">
      <button v-if="action" :class="{primary:!right}" @click="emit('retest',action)">准备复测</button>
      <button v-else-if="d.plays.length" class="primary" @click="emit('decide')">记录决策</button>
      <button v-if="right" class="primary" @click="save">保存判断</button>
    </template>
    <button v-else class="primary" :disabled="blocked" @click="save">{{mode==='goal'?'保存目标':target?.after?'确认改稿并保存决策':'保存决策'}}</button>
  </footer>
</dialog>
</template>
<style scoped>
#app dialog.study160{width:min(760px,calc(100vw - 24px));height:auto;max-height:90dvh;margin:auto;border:1px solid var(--line);padding:0;overflow:hidden;border-radius:16px;background:white;color:var(--ink);overflow-wrap:anywhere}
#app dialog.study160[open]{display:flex;flex-direction:column}
.study160::backdrop{background:rgb(15 47 43 / 38%)}
.study160 header,.study160 footer{display:flex;align-items:center;gap:8px;padding:10px 20px;flex:none;position:static;background:white;height:auto}
.study160 header{justify-content:space-between;border-bottom:1px solid var(--line)}
.study160 footer{justify-content:flex-end;border-top:1px solid var(--line);flex-wrap:wrap}
.compareSummary{display:grid;gap:6px;padding:14px;background:#103f39;color:white;border-radius:10px}
.compareSummary span{font-size:14px;line-height:1.5}
.compareSummary strong{font-size:17px;color:#fff2ce}
#app .study160 header button[aria-label]{font-size:21px;width:44px;flex:none}
#app .study160 select{white-space:nowrap;text-overflow:ellipsis}
.study160 h2{margin:0;font-size:19px}
.study160 h3{margin:4px 0;font-size:16px}
.study160 p{margin:0;white-space:pre-wrap;line-height:1.6}
.study160 small{display:block;font-size:13px;line-height:1.6;color:#435f59}
.study160 .studyBody{display:grid;grid-template-columns:minmax(0,1fr);grid-auto-rows:max-content;gap:14px;padding:18px 20px;overflow:auto;overscroll-behavior:contain}
.study160 .purpose,.study160 .paired section{padding:12px;border-radius:10px;background:#edf5f2;display:grid;gap:6px;align-content:start}
.study160 .purpose{border-left:4px solid var(--green)}
.study160 label{margin:0;display:grid;gap:5px;font-size:14px;min-width:0}
#app .study160 :is(button,input:not([type=checkbox]),textarea,select,summary){min-height:44px;min-width:0;max-width:100%;font-size:14px}
#app .study160 :is(input:not([type=checkbox]),textarea,select){width:100%}
#app .study160 :is(input,button,select,textarea,summary):focus-visible{outline:2px solid #9b6824;outline-offset:1px}
#app .study160 button{white-space:normal;min-width:44px}
.study160 summary{cursor:pointer;padding-block:10px;font-weight:600}
.study160 .measureLine,.paired{display:grid;gap:10px;grid-template-columns:minmax(0,1fr) 100px 88px}
.study160 .tick{display:flex;gap:10px;align-items:center;min-height:44px;cursor:pointer}
#app .study160 input[type=checkbox]{width:18px;height:18px;flex:none;accent-color:var(--green)}
.study160 .pickNotes{max-height:275px;min-height:90px;overflow:auto;border-block:1px solid var(--line)}
.study160 .pickNotes .tick{align-items:start;padding:10px;border-bottom:1px solid #dce8e4}
.study160 .tick:has(:checked){background:#e7f4ed}
.study160 .proofNote{display:block;white-space:pre-wrap;max-height:120px;overflow:auto}
.study160 .notice160,.study160 [role=alert]{color:#803812;background:#fff2dd;padding:9px 12px;border-radius:6px;font-size:14px;flex-basis:100%}
.study160 .paired{grid-template-columns:repeat(2,minmax(0,1fr))}
.study160 .paired section:first-child,.scorePair{background:#f3f5f5}
.study160 .proof{border-top:1px solid #c2d9ce;padding:8px 0}
.study160 .proof p,.study160 .paired p{font-size:14px;max-height:160px;overflow:auto}
.study160 .scorePair{padding:12px}
@media(max-width:600px){
 #app dialog.study160{width:calc(100vw - 12px);max-height:96dvh}
 .study160 .studyBody{padding:12px}
 .study160 header,.study160 footer{padding:8px 10px;gap:6px}
 #app .study160 footer button{padding:6px 9px;flex:1 1 auto;font-size:13px}
 .study160 .paired{grid-template-columns:minmax(0,1fr)}
 .study160 .measureLine{grid-template-columns:repeat(2,minmax(0,1fr))}
 .study160 .measureLine label:first-child{grid-column:span 2}
 #app .study160 :is(select,input,textarea){font-size:16px}
}
</style>
