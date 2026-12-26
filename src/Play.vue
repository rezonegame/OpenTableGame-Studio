<script setup lang="ts">
import { onMounted, ref, onUnmounted, computed, defineAsyncComponent, nextTick, watch } from "vue";
import { output } from "./io";
import { currentSetup,describe } from "./setup";
import { label } from "./production";
import type { Draft,Piece } from "./model";
import type { Destination } from "./transfer";
import type { TargetLocation } from "./target160";
import { archivePlay, count, elapsed, matchingRuns, matchesPaper, selectedIssue,recordNote,activeRound,observationTags } from "./trialLog";
import { activeGoal,activePlay,chooseGoal,sessionLink,pending,goalTest,measured,cautions,type Note,type Decision } from "./study";
import FeedbackList from "./FeedbackList.vue";
import Qty from "./Qty.vue";
const Questionnaire=defineAsyncComponent(()=>import("./Questionnaire.vue"));
const StudyDialog=defineAsyncComponent(()=>import("./StudyDialog.vue"));
const props = defineProps<{ d: Draft; useKit: boolean }>();
const emit = defineEmits<{ loaded: []; kit: []; checkpoint:[];locate:[p:Piece];source:[v:TargetLocation];transfer:[v:Note,to:Destination] }>();
const goal=computed(()=>activeGoal(props.d));
const live=computed(()=>activePlay(props.d));
const next=computed(()=>pending(props.d));
const history=computed(()=>props.d.decisions?.filter(a=>a.goalId===goal.value?.id)??[]);
const edition=ref(""), decision=ref(""), status=ref("");
const question=computed(()=>props.d.items.find(p=>p.id===props.d.playIssue&&p.issue));
const issues=computed(()=>props.d.items.filter(p=>p.issue));
const issueSteps=["待验证","需调整","已解决"] as const;
const modal=ref<"goal"|"decision"|"review"|"survey">(), note=ref<Note>();
const pendingNote=ref<Note>();
const desk=ref<HTMLElement>(),writer=ref<HTMLTextAreaElement>();
const focusAction=()=>nextTick(()=>desk.value?.scrollIntoView({block:"start"}));
function setGoal(id:string){
  chooseGoal(props.d,id);
  status.value="";
}
function forDecision(v?:Note){
  if(v?.goalId && v.goalId!==props.d.goalId)setGoal(v.goalId);
  note.value=v;
  if(!goal.value)pendingNote.value=v;
  modal.value=goal.value?"decision":"goal";
}
function dialogClose(result?:string){
  const withNote=modal.value==="goal"&&pendingNote.value;
  modal.value=undefined;
  status.value=result??"";
  pendingNote.value=undefined;
  if(withNote&&result)nextTick(()=>forDecision(withNote));
}
function follow(p:Piece){
  props.d.playIssue=p.id;
  if(goal.value?.issueId!==p.id)delete props.d.goalId;
  nextTick(()=>writer.value?.focus());
}
function showFeedback(){
  nextTick(()=>{
    const el=document.querySelector<HTMLElement>(".observations");
    el?.focus({preventScroll:true});
    el?.scrollIntoView({block:"start"});
  });
}
function save(){
  if(!props.d.playDraft?.trim())return;
  recordNote(props.d);
  status.value="已记录 · "+props.d.plays[0].text.split("\n")[0].slice(0,48);
}
function submitPlay(e:KeyboardEvent){
  if(!e.isComposing&&(e.ctrlKey||e.metaKey)&&e.key==="Enter"){e.preventDefault();save()}
}
function retest(a:Decision){
  modal.value=undefined;
  decision.value=a.id;
  focusAction();
}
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
  const previous = props.d.sessions?.slice(1).find(s=>s.end && s.issueId === latest.issueId && !s.goalId && !latest.goalId);
  if (!previous) return;
  return {latest,previous,warnings:cautions(previous,latest)};
});
const reportStatus = ref("");
async function report() {
  try {
    reportStatus.value = await writeReport() ? "已提交复盘导出" : "已取消导出";
  } catch (e) { reportStatus.value = "导出失败 · " + String(e); }
}

async function writeReport() {
  const {studyReport}=await import("./studyReport");
  return output(props.d.title+"-试玩","md",studyReport(props.d));
}
watch([goal,next],()=>{
  decision.value=next.value?.id??"";
},{immediate:true});
const planned=computed(()=>history.value.find(a=>a.id===decision.value));
function start() {
  const d = props.d;
  if (d.playDraft?.trim() && !confirm("输入框里还有未提交的笔记。把它带入本局吗？取消后可先记录笔记。")) return;
  emit("checkpoint");
  now.value = Date.now();
  (d.sessions ??= []).unshift({
    ...sessionLink(d,planned.value?.id,edition.value.trim()),
    batchIds:selected.value.map(v=>v.id),
    ...selectedIssue(d),
    title: title.value.trim() || goal.value?.title || selectedIssue(d).issueTitle || "自由试玩",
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
  status.value="";
  focusAction();
}
function mark(name: string) {
  const s = recent.value;
  if (s && !s.end) s.events.push({ at: Date.now(), name });
}
function stop() {
  emit("checkpoint");
  const review=live.value?.decisionId;
  archivePlay(props.d);
  edition.value="";
  status.value=review?"复测已存档，可对照两局并写下判断。":"本局已存档";
  if(review)modal.value="review";
  focusAction();
  title.value = "";
  batch.value = "";
  extra.value = [];
}
const tags = ["新回合", "规则疑问", "等待过久", "资源不足", "平衡问题"];

function measure(n:number|undefined){
  if(!live.value)return;
  if(n===undefined)delete live.value.measure;
  else live.value.measure=Math.max(0,Math.min(n,9999));
}
</script>
<template>
  <div ref="desk" class="fieldDesk" :class="{inSession:live}">
    <section class="playSession">
      <div class="studyHead">
        <select v-if="!live && d.goals?.length" :value="d.goalId??''" aria-label="当前设计目标" @change="setGoal(($event.target as HTMLSelectElement).value)">
          <option value="">自由试玩</option>
          <option v-for="g in d.goals" :key="g.id" :value="g.id">{{g.title}}</option>
        </select>
        <b v-else>{{live?(live.decisionId?"复测中":"现场记录"):"自由试玩"}}</b>
        <button v-if="!live" @click="modal='goal'">{{goal?'新目标':'设定目标'}}</button>
        <button @click="modal='survey'">离线问卷</button>
      </div>
      <div class="goalBrief" v-if="goal">
        <strong v-if="live || goal.title.length>22">{{goal.title}}</strong><span>{{goal.criterion}}</span>
        <span v-if="goal.metric">{{goalTest(goal)}}</span>
        <div v-if="!live" class="actions">
          <button v-if="d.plays.length" @click="forDecision()">记录决策</button>
          <button @click="modal='review'">{{history.length?'复测对照':'查看目标'}}</button>
        </div>
      </div>
      <div v-if="live && recent" class="running">
        <div class="sessionLine"><strong v-if="live.title!==goal?.title">{{live.title}}</strong><b>{{ elapsed(now-live.start) }}</b>
          <button @click="stop">结束并存档</button></div>
        <small>{{live.edition||'未标版本'}} · {{live.config}} · {{rounds()?'第 '+rounds()+' 回合':'开局准备'}} </small>
        <div v-if="live.test?.metric" class="meter">
          <div><strong>{{live.test.metric.name}}</strong><small>{{measured(live)}}</small></div>
          <button v-if="live.measure===undefined" @click="measure(0)">记录 0 次</button>
          <button v-else :disabled="!live.measure" aria-label="观察减一" @click="measure(live.measure-1)">−</button>
          <button class="primary" aria-label="观察加一" @click="measure((live.measure??0)+1)">＋1</button>
          <button v-if="live.measure!==undefined" @click="measure(undefined)">清空计数</button>
        </div>
        <div class="eventKeys">
          <button v-for="s in tags" :key="s" @click="mark(s)">{{s}} {{count(live,s)}}</button>
          <button @click="live.events.pop()" :disabled="!tags.includes(live.events.at(-1)?.name??'')">撤销事件</button>
        </div>
        <details v-if="recent.scores">
        <summary>玩家计分</summary>
        <label v-for="(_, i) in recent.scores" :key="i"
          >玩家 {{ i + 1 }} <button @click="recent.scores[i]--">−</button>
          {{ recent.scores[i] }}
          <button @click="recent.scores[i]++">＋</button></label
        >
      </details>

        <small v-if="d.playDraft?.trim()">结束时，输入框里的笔记会一起存入复盘。</small>
      </div>
      <div class="sessionSetup" v-else>
        <small v-if="!goal">{{d.setup?describe(d.setup):'默认方案'}} · 可直接记笔记，也可按场次计时。</small>
        <label v-if="history.length" class="testSelection">这局要复测
          <select v-model="decision" aria-label="复测哪项决策">
            <option value="">单独记录这一局</option>
            <option v-for="a in history" :key="a.id" :value="a.id">{{a.plan}}</option>
          </select>
        </label>
        <div class="startLine">
          <input v-model="title" aria-label="试玩目标" :placeholder="goal?'场次名称（可选）':'观察重点（可选）'" />
          <button data-studio="开始计时" class="primary" @click="start">{{planned?"开始复测":"开始计时"}}</button>
        </div>
        <div class="startLine setupLine">
          <input v-model="edition" maxlength="80" aria-label="试玩版本" placeholder="版本名" />
          <select aria-label="试玩批次" v-model="batch" @change="extra = []">
        <option value="">不指定制作批次</option>
        <option v-for="r in pool" :key="r.id" :value="r.id">
          {{ label(r) }}
        </option>
      </select>

        </div>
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
            (r) => r.price !== main?.price || r.config !== main?.config || !matchesPaper(d,r),
          )
            ? "（版本差异，请核对）"
            : ""
        }}</strong>
      </div>

        <div v-if="pool.length || planned?.target?.after" class="actions">
          <button data-studio="带入最近制作" v-if="suggestions.length" @click="useRecent">带入最近制作</button>
          <button @click="emit('kit')">核对制作清单 ↗</button>
          <small v-if="planned?.target?.after">{{planned.target.impact}}</small>
        </div>
      </div>
      <div v-if="status" class="studyMessage" role="status">{{status}}</div>
    </section>

    <section class="workStrip playEntry" aria-label="快速记录">
      <div class="noteFields">
        <select aria-label="笔记类型" :value="d.playKind??(d.playDraft?.startsWith('待验证 · ')?'plan':'note')" @change="d.playKind=($event.target as HTMLSelectElement).value as Draft['playKind']">
          <option value="note">观察笔记</option><option value="quote">玩家原话</option><option value="plan">待验证假设</option>
        </select>
        <select aria-label="记录分类" :value="d.playTag||''" @change="d.playTag=($event.target as HTMLSelectElement).value">
          <option value="">一般观察</option>
          <option v-for="tag in observationTags" :key="tag">{{tag}}</option>
        </select>
        <small v-if="live">{{activeRound(d)?'第 '+activeRound(d)+' 回合':'开局'}}</small>
        <Qty v-else :model-value="d.playRound??0" @update:model-value="n=>d.playRound=n">轮次 · 0 开局</Qty>
      </div>
      <input v-if="d.playKind==='quote'" v-model="d.playRole" aria-label="发言角色" placeholder="角色或座位（可选，不填姓名）" maxlength="60"/>
      <textarea ref="writer" data-studio="撰写试玩笔记" data-guide="play" aria-label="试玩笔记"
        @keydown="submitPlay" v-model="d.playDraft" :placeholder="d.playKind==='quote'?'按原话记录，分析放到决策里。':'谁做了什么？在哪一步停住了？'"></textarea>
      <div class="actions entryActions">
        <button v-if="d.plays.length" @click="showFeedback">查看反馈 · {{d.plays.length}}</button>
        <button title="记录本轮 · Ctrl / ⌘ Enter" data-studio="记录本轮" @click="save"
          class="primary" :disabled="!d.playDraft?.trim()">记录本轮</button>
      </div>
    </section>
    <div v-if="issues.length" class="issueLine">
      <label v-if="issues.length"
          >关联试玩问题<select
            class="issuePick"
            :disabled="!!d.sessions?.[0] && !d.sessions[0].end"
            :value="d.playIssue ?? ''"
            @change="d.playIssue = ($event.target as HTMLSelectElement).value"
          >
            <option value="">常规记录</option>
            <option v-for="p in issues" :key="p.id" :value="p.id">
              {{ p.area || "画板" }} · {{ p.title }} · {{ p.issue }}
            </option>
          </select></label
        >
        <div v-if="question?.issue" class="issueProgress">
          <span>验证进度</span>
          <button v-for="step in issueSteps" :key="step"
            :aria-pressed="question?.issue === step"
            @click="question!.issue = step">{{ step }}</button>
        </div>
    </div>
    <div class="playArchive">
      <section v-if="comparisons" class="roundCompare">
      <b>{{ comparisons.latest.issueTitle || '常规试玩' }} · 前后两局</b>
      <small>{{comparisons.previous.title}} → {{comparisons.latest.title}}</small>
      <small v-if="comparisons.warnings.length">{{comparisons.warnings.join("，")}}。请结合场次明细解读。</small>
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
    <FeedbackList v-if="d.plays.length" :d="d" @locate="p=>emit('locate',p)" @follow="follow"
      @transfer="(v,to)=>emit('transfer',v,to)" @decide="forDecision"/>
    <Questionnaire @checkpoint="emit('checkpoint')" v-if="modal==='survey'" :d="d" @close="modal=undefined" @received="n=>status='已收回 '+n+' 份问卷'"/>
    <StudyDialog v-else-if="modal" :key="modal" :d="d" :mode="modal" :note="note"
      @close="dialogClose" @source="v=>{modal=undefined;emit('source',v)}" @checkpoint="emit('checkpoint')"
      @retest="retest" @decide="forDecision()"/>
  </div>
</template>
<style scoped>
.fieldDesk{container-type:inline-size;overflow-wrap:anywhere;scroll-margin-top:8px}
.fieldDesk>section,.issueLine{margin:0 0 12px}
#app .playSession{border:1px solid var(--line);background:white;border-radius:14px;padding:14px;min-width:0}
#app .fieldDesk :is(button,select,input:not([type=checkbox]),summary){min-height:44px;min-width:0;max-width:100%;white-space:normal}
#app .fieldDesk .playSession select,#app .fieldDesk .playEntry select{white-space:nowrap;text-overflow:ellipsis}
.studyHead,.sessionLine,.meter,.noteFields,.issueLine,.eventKeys,.startLine{display:flex;align-items:center;gap:8px}
.studyHead,.meter,.sessionLine,.eventKeys,.issueLine,.noteFields{flex-wrap:wrap}
.studyHead{margin-bottom:10px;padding-bottom:10px;border-bottom:1px solid var(--line)}
.studyHead>b,.sessionLine strong,.meter>div,.issueLine label{flex:1 1 110px;min-width:0}
.studyHead>b{font-size:17px}
.studyHead select{flex:1 1 200px;font-weight:650}
.startLine input,.startLine select{flex:1}
.startLine button{flex:none}
.setupLine input{flex:.68}
.goalBrief,.meter,.studyMessage{padding:10px 12px;background:#edf6f2;color:#15493c;border-radius:8px}
.goalBrief{display:grid;gap:6px;margin-bottom:10px}
.goalBrief strong{font-size:16px}
.goalBrief span,.studyMessage{font-size:14px;line-height:1.6}
.goalBrief .actions{margin-bottom:0}
.meter,.studyMessage{margin-top:8px}
.meter button{min-width:44px!important}
#app .meter button{padding-inline:8px}
#app .fieldDesk .meter>div{flex:1 1 82px}
#app .fieldDesk .meter small{margin:0}
#app .fieldDesk .meter{gap:6px}
#app .fieldDesk .meter>button:last-child:not(.primary){font-size:13px}
.running .eventKeys{margin:10px 0;gap:6px}
.sessionLine b{margin-right:auto;font-variant-numeric:tabular-nums}
.noteFields{margin-bottom:10px}
.noteFields>select{flex:1}
#app .playEntry .noteFields label{display:flex;align-items:center;gap:6px}
#app .playEntry .noteFields label input{width:72px}
.playEntry>input{margin:0 0 8px;width:100%}
.issueLine{margin:12px 0}
.playArchive summary{cursor:pointer;padding:10px 0}
.roundCompare{background:#fff;padding:12px;border-radius:10px}
.roundCompare>div{display:flex;justify-content:space-between;border-top:1px solid var(--line);padding:6px}
.roundCompare small{display:block;margin:6px 0}
@container(max-width:510px){
  #app .playSession{padding:10px}
  #app .studyHead button{flex:1 1 auto;padding:6px 8px}
  .studyHead select{flex-basis:100%}
  .studyHead>b{font-size:15px;flex:1 1 60px}
  .studyHead,.noteFields,.startLine{gap:6px}
  .eventKeys button{flex:1 1 95px}
  .noteFields select{flex-basis:100px}
  #app .fieldDesk :is(input,textarea,select){font-size:16px}
}
</style>
