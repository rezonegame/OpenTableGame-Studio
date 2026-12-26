<script setup lang="ts">
import { computed,ref,watch,nextTick } from "vue";
import { layer, type Game } from "./family";
import { roles180 } from "./familyTag";
import { applySync,previewSync,batchSync,type SyncChoices,type SyncChoice } from "./familySync";
import type { Draft } from "./model";

const props=defineProps<{base:Game;games:Game[];current?:Draft;busy:boolean}>();
const emit=defineEmits<{apply:[Game];back:[];focus:[Game];clear:[]}>();
const targets=computed(()=>props.games.filter(g=>g.family.kind!=="mix"));
const targetId=ref(targets.value.find(g=>g.id===props.current?.id)?.id??targets.value.find(layer)?.id??props.base.id);
const target=computed(()=>targets.value.find(g=>g.id===targetId.value));
const sources=computed(()=>props.games.filter(g=>g.id!==targetId.value));
const initial=(props.current?.family?.kind==="mix"?props.current.id:undefined);
const sourceId=ref(sources.value.find(g=>g.id===initial)?.id??sources.value.find(layer)?.id??sources.value[0]?.id??"");
const source=computed(()=>sources.value.find(g=>g.id===sourceId.value));
const choices=ref<SyncChoices>({});
const error=ref(""),group=ref(""),search=ref(""),page=ref(1);
const panel=ref<HTMLElement>();
const active=computed(()=>target.value?.id===props.current?.id);
const data=computed(()=>{
  if(!target.value||!source.value)return {};
  try{return {report:previewSync(props.base,target.value,source.value,choices.value)}}
  catch(e){return {error:e instanceof Error?e.message:String(e)}}
});
const report=computed(()=>data.value.report);
const rows=computed(()=>report.value?.rows??[]);
const groups=computed(()=>[...new Set(rows.value.map(r=>r.group))]);
const filtered=computed(()=>{
  const query=search.value.trim().toLowerCase();
  return rows.value.filter(r=>(!group.value||r.group===group.value)&&(!query||[r.label,r.group,r.incoming].some(t=>t.toLowerCase().includes(query))));
});
const pageSize=8;
const pages=computed(()=>Math.ceil(filtered.value.length/pageSize));
const history=computed(()=>target.value?.family.updates?.slice().reverse()??[]);
watch([sourceId,targetId],()=>{
  if(!source.value)sourceId.value=sources.value[0]?.id??"";
  reset();
});
watch([group,search],()=>{page.value=1});
function reset(){
  emit("clear");choices.value={};group.value="";search.value="";page.value=1;error.value="";
}
function choose(key:string,action:SyncChoice){
  emit("clear");error.value="";choices.value={...choices.value,[key]:action};
}
function batch(action:SyncChoice){
  emit("clear");error.value="";
  choices.value=batchSync(filtered.value,choices.value,undefined,action);
}
function jump(){
  group.value=search.value="";
  nextTick(()=>{
    page.value=1+Math.floor(Math.max(0,rows.value.findIndex(r=>!r.choice))/pageSize);
    nextTick(()=>panel.value?.querySelector(".suPending")?.scrollIntoView({block:"center"}));
  });
}
function apply(){
  if(!source.value||!target.value||!report.value||!active.value)return;
  try{
    const p=report.value;
    const next=applySync(props.base,target.value,source.value,choices.value,p);
    next.family.updates=[...next.family.updates??[],{
      date:Date.now(),source:source.value.title.trim().slice(0,180)||"未命名",
      count:p.taken,kept:p.rows.length-p.taken,
    }].slice(-20);
    reset();
    emit("apply",next);
    panel.value?.scrollTo(0,0);
  }catch(e){error.value=e instanceof Error?e.message:String(e)}
}
</script>
<template>
 <div class="seriesPane" :inert="busy">
  <div class="seriesPanel">
   <h3>选择更新方向</h3>
   <label>更新到
    <select v-model="targetId" aria-label="更新目标">
     <option v-for="g in targets" :key="g.id" :value="g.id">{{g.title}} · {{roles180[g.family.kind]}}</option>
    </select>
   </label>
   <label v-if="sources.length">从这里取用
    <select v-model="sourceId" aria-label="更新来源">
     <option v-for="g in sources" :key="g.id" :value="g.id">{{g.title}} · {{roles180[g.family.kind]}}</option>
    </select>
   </label>
   <p>只比较来源相对锁定版的改动。目标独有的修改、试玩记录和制作历史会保留。</p>
   <details v-if="history.length" class="seriesSection" open>
    <summary>近期更新 · {{history.length}}</summary>
    <div class="seriesLine" v-for="(h,i) in history" :key="i">
     <b>{{h.source}}</b>
     <small>{{new Date(h.date).toLocaleDateString()}} · 采用 {{h.count}} 项 · 保留 {{h.kept}} 项</small>
    </div>
   </details>
  </div>
  <div ref="panel" class="seriesPage">
   <div v-if="error||data.error" role="alert" class="seriesWarn">{{error||data.error}}</div>
   <template v-if="report&&target&&source">
    <div class="seriesResult">
     <div><h3>{{source.title}} → {{target.title}}</h3><small>采用 {{report.taken}} 项 · 保留 {{rows.length-report.taken-report.pending}} 项</small></div>
     <strong>{{report.pending?report.pending+' 项待选':report.check.errors.length?'需要核对':!rows.length?'已对齐':'已核对'}}</strong>
     <div class="seriesNumbers">
      <div>价格 <b>{{report.check.before.price}} → {{report.check.after.price}}</b></div>
      <div>印牌 <b>{{report.check.before.cards}} → {{report.check.after.cards}}</b></div>
     </div>
    </div>
    <div v-if="report.check.errors.length" class="seriesWarn" role="alert">
     <b>应用前需处理</b><div v-for="msg in report.check.errors" :key="msg">{{msg}}</div>
    </div>
    <details v-if="report.check.warnings.length"><summary>建议核对 · {{report.check.warnings.length}}</summary><div v-for="v in report.check.warnings" :key="v">{{v}}</div></details>
    <template v-if="rows.length">
     <div class="seriesTools">
      <select aria-label="按资产领域筛选" v-model="group"><option value="">全部领域 · {{rows.length}}</option><option v-for="g in groups" :key="g">{{g}}</option></select>
      <input aria-label="搜索资产改动" v-model="search" type="search" placeholder="搜索配件、规则或数值">
     </div>
     <div class="seriesHead">
      <b>显示 {{filtered.length}} 项</b>
      <div class="seriesActions"><button @click="batch('keep')">保留所列</button><button @click="batch('take')">采用无冲突项</button></div>
     </div>
     <small>批量选择作用于全部筛选结果。批量采用会跳过冲突和删除项。</small>
     <div v-for="r in filtered.slice((page-1)*pageSize,page*pageSize)" :key="r.key" class="suRow" :class="{suPending:!r.choice}">
      <div class="seriesHead"><h4>{{r.label}}</h4><small>{{r.group}} · {{r.remove?'含移除或整体替换':r.conflict?'双方都改过':'来源改动'}}</small></div>
      <small v-if="r.conflict">锁定版 · {{r.before}}</small>
      <div class="seriesActions">
       <button :aria-pressed="r.choice==='keep'" @click="choose(r.key,'keep')"><small>保留本稿</small><b>{{r.current}}</b></button>
       <button :aria-pressed="r.choice==='take'" @click="choose(r.key,'take')"><small>{{r.remove?'确认替换':'采用来源'}}</small><b>{{r.incoming}}</b></button>
      </div>
     </div>
     <div v-if="pages>1" class="seriesPager"><button @click="page--" :disabled="page<=1">上一页</button>{{page}} / {{pages}}<button @click="page++" :disabled="page>=pages">下一页</button></div>
    </template>
    <div v-else class="seriesNote">没有可带入的新改动。可换一个来源，或回到预演编辑来源。</div>
   </template>
   <div class="seriesEmpty" v-else-if="!data.error"><h3>先建立一份扩展或系列作品</h3><p>有两份设计后，就可以在这里比较并选用改动。</p><button @click="emit('back')">返回组合预演</button></div>
  </div>
 </div>
 <footer class="seriesControl">
  <span>{{active?'应用后可在工作台撤销。':'请先打开目标稿，再核对和应用。'}}</span>
  <button @click="reset" :disabled="!rows.length">重置选择</button>
  <button v-if="!active&&target&&source" class="primary" @click="emit('focus',target)">打开目标稿</button>
  <button v-else-if="report?.pending" class="primary" @click="jump">处理 {{report.pending}} 项</button>
  <button v-else class="primary" @click="apply" :disabled="!report?.ready||busy">应用 {{report?.taken??0}} 项更新</button>
 </footer>
</template>
<style scoped>
.suRow{padding:12px 0;border-top:1px solid var(--line);scroll-margin-block:16px}
.suRow .seriesActions{display:grid;grid-template-columns:1fr 1fr;margin-top:8px}
.suRow button{text-align:left;padding:9px 12px;line-height:1.55}
.suRow button[aria-pressed=true] small:before{content:"✓ "}
.suPending{border-left:3px solid #ac5b17;padding:12px;background:#fff9ed}
@media(max-width:520px){.suRow .seriesActions{grid-template-columns:1fr}}
</style>
