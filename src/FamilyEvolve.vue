<script setup lang="ts">
import { ref,computed,nextTick,watch } from "vue";
import { layer,withDependencies,type Game } from "./family";
import { editionPreview,evolve,lineage,type EditionChoices } from "./familyEdition";
import { roles180 } from "./familyTag";
import FamilyReview from "./FamilyReview.vue";

const props=defineProps<{base:Game;games:Game[];roots:Game[];busy:boolean}>();
const emit=defineEmits<{save:[()=>Promise<Game[]>];select:[Game];open:[Game];clear:[]}>();
const members=computed(()=>props.games.filter(layer));
const linked=computed(()=>props.roots.filter(g=>g.id!==props.base.id&&lineage(g)===lineage(props.base)));
const history=computed(()=>props.base.family.history?.slice().reverse()??[]);
const selected=ref(members.value.map(g=>g.family.key));
const choices=ref<EditionChoices>({});
const pick=ref(""),edition=ref(""),note=ref(""),confirm=ref(false);
const panel=ref<HTMLElement>();
const used=computed(()=>new Set([props.base.family.edition,...history.value.map(h=>h.from),...linked.value.map(g=>g.family.edition)]));
const duplicate=computed(()=>used.value.has(edition.value.trim()));
const data=computed(()=>{
  try{return {report:editionPreview(props.base,props.games,selected.value,choices.value)}}
  catch(e){return {error:e instanceof Error?e.message:String(e)}}
});
const report=computed(()=>data.value.report);
const active=computed(()=>report.value?.rows.find(r=>r.game.family.key===pick.value));
const issues=computed(()=>[...report.value?.issues??[],...report.value?.check.errors??[]]);
const blocked=computed(()=>report.value?.rows.find(r=>r.pending||r.check.errors.length));
const need=computed(()=>withDependencies(members.value,selected.value));
const disabled=computed(()=>props.busy||!!report.value?.count||!report.value||!edition.value.trim()||duplicate.value);
const summary=computed(()=>report.value?.rows.map(r=>({
  title:r.game.title,key:r.game.family.key,pending:r.pending+r.check.errors.length,
  conflicts:r.conflicts.length,old:r.check.before.cards,next:r.check.after.cards,
  warnings:r.check.warnings.length,
}))??[]);
function focus(key:string){
  pick.value=key;
  nextTick(()=>{panel.value?.scrollTo(0,0);panel.value?.scrollIntoView({block:"start"})});
}
function toggleAll(){
  emit("clear");
  confirm.value=false;
  if(selected.value.length===members.value.length){
    selected.value=[];pick.value="";choices.value={};
  }else selected.value=members.value.map(g=>g.family.key);
}
function toggle(key:string){
  emit("clear");confirm.value=false;
  const ids=selected.value;
  if(ids.includes(key)){
    selected.value=ids.filter(k=>k!==key);
    delete choices.value[key];
    if(pick.value===key)pick.value="";
  }else selected.value=[...ids,key];
}
function choose(key:string,id:string){
  emit("clear");
  const member=pick.value;
  const next={...choices.value[member]};
  if(id)next[key]=id;
  else delete next[key];
  choices.value={...choices.value,[member]:next};
}
function save(){
  if(disabled.value)return;
  if(!confirm.value){confirm.value=true;focus("");return}
  emit("save",()=>evolve(props.base,props.games,selected.value,choices.value,edition.value,note.value));
}
watch([edition,note],()=>{emit("clear");confirm.value=false});
watch(()=>[props.base,...members.value].map(d=>d.date).join(","),()=>{
  if(!props.busy){choices.value={};confirm.value=false}
});
</script>

<template>
 <div class="seriesPane" :inert="busy">
  <div class="seriesPanel">
   <div class="seriesHead"><h3>基础版 {{base.family.edition}}</h3><button @click="emit('open',base)">编辑基础稿</button></div>
   <label>新版本名称<input maxlength="48" v-model="edition" placeholder="例如 1.1 或二刷修订版" /></label>
   <div v-if="duplicate" class="seriesWarn" role="alert">本系列已有这个版本，请更换名称。</div>
   <label>版本说明<textarea maxlength="500" rows="2" v-model="note" placeholder="这次改了什么，下一局要复测什么？"></textarea></label>
   <div v-if="members.length" class="seriesSection">
    <div class="seriesHead"><h4>带入新版 · {{selected.length}}</h4>
     <button @click="toggleAll">{{selected.length===members.length?'全部取消':'全部选中'}}</button>
    </div>
    <div class="seriesList">
     <button v-for="g in members" :key="g.id" :aria-label="'带入 '+g.title" :aria-pressed="selected.includes(g.family.key)" @click="toggle(g.family.key)">
      <span><b>{{g.title}}</b><small>{{roles180[g.family.kind]}}</small></span><span class="fdTick">{{selected.includes(g.family.key)?'✓':''}}</span>
     </button>
    </div>
    <button v-if="need.length>selected.length" @click="selected=need;emit('clear')">补齐前置成员</button>
   </div>
   <details class="seriesSection" v-if="history.length||linked.length" open>
    <summary>系列版本记录</summary>
    <div v-if="linked.length" class="seriesList">
     <button v-for="g in linked" :key="g.id" @click="emit('select',g)">查看 {{g.family.edition}} <small>{{new Date(g.date).toLocaleDateString()}}</small></button>
    </div>
    <div v-for="h in history" class="seriesLine" :key="h.stamp">
     <b>{{h.from}} → {{h.to}}</b>
     <small>{{new Date(h.date).toLocaleDateString()}} · {{h.changes}} 项基础改动 · {{h.members.length}} 份成员稿</small>
     <p>{{h.note}}</p>
     <details v-if="h.members.length"><summary>查看迁移记录</summary>
      <small v-for="m in h.members" :key="m.key">{{m.title}} · 裁决 {{m.conflicts}} 项 · 局部选择 {{m.overrides}} 项</small>
     </details>
    </div>
   </details>
  </div>
  <div class="seriesPage" ref="panel">
   <div v-if="data.error" class="seriesWarn" role="alert">{{data.error}}</div>
   <template v-if="report">
    <div class="seriesResult">
     <div><h3>{{base.family.edition}} → {{edition.trim()||'新版本'}}</h3>
      <small>{{report.changes.length}} 项基础改动 · {{report.rows.length}} 个成员 · 旧稿保留</small></div>
     <strong>{{report.count?report.count+' 项待处理':confirm?'最后确认':'检查通过'}}</strong>
    </div>
    <div v-if="issues.length" class="seriesWarn" role="alert"><div v-for="msg in issues" :key="msg">{{msg}}</div></div>
    <div v-if="confirm" class="seriesNote">
     将锁定当前基础稿，另存 {{report.rows.length+1}} 份设计。已有组合、试玩和制作记录留在 {{base.family.edition}}。请在新版中重新试装并复测。
     <p v-if="note.trim()">{{note}}</p>
    </div>
    <template v-if="active">
     <div class="seriesHead"><h3>{{active.game.title}}</h3><button @click="focus('')">返回版本概览</button></div>
     <FamilyReview :key="active.game.id" :title="active.game.title" :changes="active.changes" :conflicts="active.conflicts" :check="active.check" :issues="[]" edition @choose="choose"/>
    </template>
    <template v-else>
     <p v-if="!confirm">把当前基础稿和每个成员分别比较。独有改动自动保留，双方都改过的地方由你选择。已存组合留在旧版。</p>
     <details v-if="report.changes.length||report.check.warnings.length" class="seriesSection">
      <summary>基础稿差异 · {{report.changes.length}} 项<span v-if="report.check.warnings.length"> · {{report.check.warnings.length}} 条建议</span></summary>
      <div v-for="w in report.check.warnings" class="seriesWarn" :key="w">{{w}}</div>
      <div v-for="c in report.changes" :key="c.key" class="seriesLine"><b>{{c.label}}</b> · {{c.before}} → {{c.options[0]?.value}}</div>
     </details>
     <div v-else-if="!report.changes.length" class="seriesNote">基础稿与锁定版相同。可以先编辑基础稿，或沿用原设计建立新分支。</div>
     <div class="seriesList" v-if="summary.length">
      <div class="seriesHead"><h3>逐稿核对</h3><small>计划印牌 · 旧稿 → 新稿</small></div>
      <button v-for="r in summary" :key="r.key" :aria-label="'核对 '+r.title" @click="confirm=false;focus(r.key)">
       <span><b>{{r.title}}</b><small>{{r.old}} → {{r.next}} 张<span v-if="r.warnings"> · 建议 {{r.warnings}} 条</span></small></span>
       <span :class="{seriesCount:r.pending}">{{r.pending?r.pending+' 项待处理':r.conflicts?'已裁决 '+r.conflicts+' 项':'可带入'}} ›</span>
      </button>
     </div>
     <p v-else>本次只建立基础稿。之后仍可从它创建新的扩展和系列作品。</p>
    </template>
   </template>
  </div>
 </div>
 <footer class="seriesControl">
  <span>{{!edition.trim()?'请填写新版本名称。':'新旧版本可分别打开，互不覆盖。'}}</span>
  <button v-if="confirm" :disabled="busy" @click="confirm=false">继续核对</button>
  <button v-if="blocked" class="primary" :disabled="busy" @click="focus(blocked.game.family.key)">处理 {{blocked.game.title}}</button>
  <button v-else class="primary" @click="save" :disabled="disabled">{{confirm?'确认建立新版':'核对并另存'}}</button>
 </footer>
</template>
<style scoped>
.fdTick{display:grid;place-items:center;width:20px;height:20px;border:1px solid #6c8880;border-radius:5px;font-weight:bold;flex:none}
button[aria-pressed=true] .fdTick{background:#146451;color:white;border-color:#146451}
.seriesList button>span:first-child{min-width:0}
.seriesControl button{max-height:66px;overflow:auto}
</style>
