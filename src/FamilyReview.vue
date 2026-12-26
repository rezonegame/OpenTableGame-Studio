<script setup lang="ts">
import { computed, ref, watch } from "vue";
import type { FamilyChange } from "./familyMerge";
import type { FamilyCheck } from "./familyCheck";

const props=defineProps<{
  title:string;
  edition?:boolean;
  changes:FamilyChange[];
  conflicts:FamilyChange[];
  check:FamilyCheck;
  issues:string[];
}>();
const emit=defineEmits<{choose:[key:string,id:string]}>();

// Keep the rows in place while the designer tries different choices.
const conflictKeys=computed(()=>new Set(props.conflicts.map(c=>c.key)));
const pending=computed(()=>props.conflicts.filter(c=>!c.chosen));
const single=computed(()=>props.changes.filter(c=>!conflictKeys.value.has(c.key)));
const omitted=computed(()=>single.value.filter(c=>c.chosen==="base").length);
const search=ref("");
const filtered=computed(()=>{
  const q=search.value.trim().toLowerCase();
  if(!q)return single.value;
  return single.value.filter(c=>c.label.toLowerCase().includes(q)||c.group.toLowerCase().includes(q)||
    c.options.some(o=>o.name.toLowerCase().includes(q)));
});
const conflictPage=ref(1), singlePage=ref(1), profilePage=ref(1);
const conflictSize=4, singleSize=10, profileSize=6;
const conflictPages=computed(()=>Math.ceil(props.conflicts.length/conflictSize));
const singlePages=computed(()=>Math.ceil(filtered.value.length/singleSize));
const profilePages=computed(()=>Math.ceil(props.check.profiles.length/profileSize));
const nextPending=computed(()=>{
  const index=props.conflicts.findIndex(c=>!c.chosen);
  return index<0?0:Math.floor(index/conflictSize)+1;
});
watch(()=>props.conflicts[0]?.key,()=>{conflictPage.value=1});
watch(()=>props.title,()=>{search.value="";conflictPage.value=singlePage.value=profilePage.value=1});
watch(search,()=>{singlePage.value=1});
watch(()=>single.value.length,()=>{search.value=""});
watch(conflictPages,n=>{if(conflictPage.value>n)conflictPage.value=Math.max(1,n)});
watch(singlePages,n=>{if(singlePage.value>n)singlePage.value=Math.max(1,n)});
watch(profilePages,n=>{if(profilePage.value>n)profilePage.value=Math.max(1,n)});

function choices(c:FamilyChange){
  return [{id:"base",name:props.edition?"原锁定版":"基础版",value:c.before},...c.options];
}
const metrics=[
  ["price","共享价格"],["types","卡牌款数"],["cards","计划印牌"],["piles","牌堆"],
  ["boards","版图"],["parts","独立配件"],["supplies","所需物资"],["phases","阶段"],["actions","行动"],
] as const;
const visibleMetrics=computed(()=>metrics.filter(([k])=>
  k==="cards" || k==="actions" || props.check.before[k]!==props.check.after[k]));
const blockers=computed(()=>[...new Set([...props.issues,...props.check.errors])]);
const messages=computed(()=>[...blockers.value,...props.check.warnings]);
const messagePage=ref(1), messageSize=6;
const messagePages=computed(()=>Math.ceil(messages.value.length/messageSize));
watch(()=>messages.value[0],()=>{messagePage.value=1});
watch(messagePages,n=>{if(messagePage.value>n)messagePage.value=Math.max(1,n)});
const selectedProfile=ref(-1);
const profileRows=computed(()=>{
  const offset=(profilePage.value-1)*profileSize;
  return props.check.profiles.slice(offset,offset+profileSize).map((p,i)=>({p,index:offset+i}));
});
const detailPage=ref(1);
const detailSize=10;
const breakdown=computed(()=>{
  const p=props.check.profiles[selectedProfile.value];
  if(!p)return [];
  return [...p.piles.map(v=>({...v,kind:"牌堆"})), ...p.supplies.map(v=>({...v,kind:"配件"}))];
});
const detailPages=computed(()=>Math.ceil(breakdown.value.length/detailSize));
watch(detailPages,n=>{if(detailPage.value>n)detailPage.value=Math.max(1,n)});
watch([profilePage,()=>props.title],()=>{selectedProfile.value=-1});
function expandProfile(i:number){
  selectedProfile.value=selectedProfile.value===i?-1:i;
  detailPage.value=1;
}
</script>

<template>
  <section class="familyReview" :aria-label="title+' · 兼容性预演'">
    <div v-if="conflicts.length" class="conflictReview">
      <div class="frHeading">
        <h3>冲突处理</h3>
        <strong aria-live="polite" :class="{unresolved:pending.length}">
          {{pending.length?'待选择 '+pending.length+' 项':'已选定全部来源'}} · 共 {{conflicts.length}} 项
        </strong>
      </div>
      <p class="frNote">每项选一个来源。{{edition?'选择只影响迁移到新版的这份成员稿。':'选择仅对当前组合生效。'}}</p>
      <div v-if="conflictPages>1" class="frPaging">
        <button type="button" :disabled="conflictPage<=1" @click="conflictPage--">上一页</button>
        <span>冲突 {{conflictPage}} / {{conflictPages}}</span>
        <button type="button" :disabled="conflictPage>=conflictPages" @click="conflictPage++">下一页</button>
        <button type="button" v-if="nextPending && nextPending!==conflictPage" @click="conflictPage=nextPending">跳到待选项</button>
      </div>
      <article v-for="c in conflicts.slice((conflictPage-1)*conflictSize,conflictPage*conflictSize)"
        :key="c.key" :aria-label="c.label" class="frConflict">
        <div class="frHeading">
          <div><small>{{c.group}}</small><b>{{c.label}}</b></div>
          <button v-if="c.chosen" type="button" class="cancelResolution" @click="emit('choose',c.key,'')">取消选择</button>
          <strong v-else class="unresolved">待选择</strong>
        </div>
        <div class="resolution" role="group" :aria-label="c.label+' · 选择来源'">
          <button v-for="v in choices(c)" :key="v.id" type="button" :data-source="v.id"
            :aria-pressed="v.id===c.chosen" @click="emit('choose',c.key,v.id)">
            <span>{{v.name}}</span>
            <b>{{v.value||'空白'}}</b>
          </button>
        </div>
      </article>
    </div>

    <div v-if="blockers.length" role="alert" class="frIssues">
      <strong>需处理 {{blockers.length}} 项</strong>
      <div v-for="(t,i) in blockers.slice(0,3)" :key="i">{{t}}</div>
    </div>
    <details v-if="check.warnings.length||blockers.length>3" class="frWarnings">
      <summary>{{blockers.length?'问题与建议':'建议核对'}} · {{messages.length}} 项</summary>
      <div v-if="messagePages>1" class="frPaging">
        <button type="button" :disabled="messagePage<=1" @click="messagePage--">上一页</button>
        <span>明细 {{messagePage}} / {{messagePages}}</span>
        <button type="button" :disabled="messagePage>=messagePages" @click="messagePage++">下一页</button>
      </div>
      <ul>
        <li v-for="(t,i) in messages.slice((messagePage-1)*messageSize,messagePage*messageSize)" :key="i">
          {{(messagePage-1)*messageSize+i<blockers.length?'需处理':'建议核对'}} · {{t}}
        </li>
      </ul>
    </details>

    <div v-if="check.profiles.length" class="frHeading">
      <h3>制作与规则</h3>
      <span>{{edition?'旧稿':'基础版'}} → {{edition?(pending.length||blockers.length?'暂定新稿':'新稿'):pending.length||blockers.length?'暂定组合':'当前组合'}}</span>
    </div>
    <div v-if="check.profiles.length" class="frMetrics">
      <div v-for="[key,label] in visibleMetrics" :key="key">
        <span>{{label}}</span>
        <span>{{check.before[key]}} → <b>{{check.after[key]}}</b></span>
      </div>
    </div>

    <details v-if="single.length" class="frSingles">
      <summary>独立变更 · {{single.length}} 项{{omitted?' · '+omitted+' 项保留原值':''}}</summary>
      <p class="frNote">这些改动没有冲突，默认采用。可逐项保留{{edition?'原锁定版':'基础版'}}。</p>
      <input v-if="single.length>singleSize" type="search" aria-label="筛选独立变更"
        placeholder="按名称、类型或来源筛选" v-model="search" />
      <div v-if="singlePages>1" class="frPaging">
        <button type="button" :disabled="singlePage<=1" @click="singlePage--">上一页</button>
        <span>变更 {{singlePage}} / {{singlePages}}</span>
        <button type="button" :disabled="singlePage>=singlePages" @click="singlePage++">下一页</button>
      </div>
      <p v-if="!filtered.length">没有匹配的变更。</p>
      <article v-for="c in filtered.slice((singlePage-1)*singleSize,singlePage*singleSize)"
        :key="c.key" class="frSingle" :aria-label="c.label">
        <div>
          <small>{{c.group}} · {{c.options.map(o=>o.name).join('、')}}</small>
          <b>{{c.label}}</b>
          <div class="frValues">{{c.before||'空白'}} → {{c.options[0]?.value||'空白'}}</div>
          <strong v-if="c.chosen==='base'" class="kept">已保留{{edition?'原锁定版':'基础版'}}</strong>
        </div>
        <button type="button" @click="emit('choose',c.key,c.chosen==='base'?'':'base')">{{c.chosen==='base'?'恢复采用':edition?'保留原锁定版':'保留基础版'}}</button>
      </article>
    </details>
    <div v-if="check.profiles.length" class="frProfiles">
      <div class="frHeading">
        <h3>核对开局方案</h3>
        <span>卡牌张数 · {{edition?'旧稿 → 新稿':'基础版 → 组合'}}</span>
      </div>
      <div v-if="profilePages>1" class="frPaging">
        <button type="button" :disabled="profilePage<=1" @click="profilePage--">上一页</button>
        <span>方案 {{profilePage}} / {{profilePages}}</span>
        <button type="button" :disabled="profilePage>=profilePages" @click="profilePage++">下一页</button>
      </div>
        <div v-for="{p,index:i} in profileRows" :key="i" class="frProfile">
          <button type="button" :aria-expanded="selectedProfile===i" @click="expandProfile(i)">
            <span><b>{{p.name}}</b> · {{p.players}} 人
              <small v-if="p.errors.length" class="unresolved">需处理 {{p.errors.length}} 项</small>
              <small v-else-if="p.warnings.length">建议核对 {{p.warnings.length}} 项</small>
            </span>
            <span>{{p.before}} → <b>{{p.cards}}</b> 张</span>
          </button>
          <div v-if="selectedProfile===i" class="frBreakdown">
            <div v-for="(t,n) in p.errors.slice(0,3)" :key="'e'+n" class="unresolved">{{t}}</div>
            <div v-for="(t,n) in p.warnings.slice(0,3)" :key="'w'+n">{{t}}</div>
            <span v-if="p.errors.length>3||p.warnings.length>3">全部提示见上方「{{blockers.length?'问题与建议':'建议核对'}}」。</span>
            <div v-if="detailPages>1" class="frPaging">
              <button type="button" :disabled="detailPage<=1" @click="detailPage--">上一页</button>
              <span>明细 {{detailPage}} / {{detailPages}}</span>
              <button type="button" :disabled="detailPage>=detailPages" @click="detailPage++">下一页</button>
            </div>
            <div v-for="(m,j) in breakdown.slice((detailPage-1)*detailSize,detailPage*detailSize)" :key="j" class="frFeed">
              <span>{{m.kind}} · {{m.name}}</span><span>{{m.before}} → <b>{{m.after}}</b></span>
            </div>
            <span v-if="!breakdown.length">此方案没有牌堆或配件。</span>
          </div>
        </div>
    </div>
  </section>
</template>
<style scoped>
.familyReview {
  container-type:inline-size;
  min-width:0;
  font-variant-numeric:tabular-nums;
  color:var(--ink);
  overflow-wrap:anywhere;
  line-height:1.55;
  font-size:14px;
}
.familyReview :is(button, input, summary){
  min-width:0;
  min-height:44px;
  max-width:100%;
  white-space:normal;
  overflow-wrap:anywhere;
}
.familyReview summary{padding:11px 0;cursor:pointer;color:#135744;font-weight:600}
.familyReview input[type=search]{width:100%;margin:8px 0}
.familyReview :is(.frHeading span,small,.frNote){font-size:13px;color:#455e59}
.familyReview small{display:block}
.familyReview .unresolved{color:#884208}
.familyReview .frNote{margin:0 0 8px}
.frHeading,.frPaging,.frSingle,.frFeed,.frMetrics>div {
  display:flex;
  align-items:center;
  justify-content:space-between;
  flex-wrap:wrap;
  gap:4px 10px;
}
.frHeading{margin:12px 0 6px}
.frHeading h3{margin:0;font-size:16px;line-height:1.5}
.frHeading strong{font-size:13px;color:var(--green)}
.frHeading>div,.frSingle>div{flex:1 1 55%;min-width:0}
.frPaging{margin:8px 0;gap:4px;font-size:13px}
.frPaging button{padding:6px 9px}
#app .frConflict{padding:12px 14px;border:1px solid var(--line);border-radius:10px;margin-bottom:8px}
#app .frSingle{border-inline:none;border-bottom:none;border-radius:0;background:transparent}
#app .frConflict small{margin:0}
.frConflict:has(.unresolved){background:#fffaf1}
.frConflict .frHeading{margin-top:0;min-height:44px}
.frConflict .cancelResolution{padding:6px 10px}
.resolution{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,150px),1fr));gap:8px}
.familyReview .resolution button{
  display:grid;
  gap:2px;
  text-align:left;
  padding:8px 10px;
  align-content:start;
  margin:0;
  font-size:14px;
  color:var(--ink);
}
.resolution span{font-size:13px}
.resolution b,.frValues{white-space:pre-wrap}
.familyReview .resolution button[aria-pressed=true]{
  background:#e0f1eb;
  border-color:#176950;
  color:#104838;
  box-shadow:inset 0 0 0 1px #176950;
}
.resolution [aria-pressed=true] span:before{content:"✓ ";font-weight:bold}
.frIssues,.frWarnings{
  background:#fff2df;
  border-radius:8px;
  color:#78370f;
  padding:10px 12px;
  margin:10px 0;
}
.frWarnings{padding-block:0}
.frWarnings summary{color:inherit}
.frWarnings ul{padding:0 0 10px 20px;margin:0}
.frMetrics{
  display:grid;
  grid-template-columns:repeat(auto-fit,minmax(min(100%,186px),1fr));
  gap:4px 20px;
  background:#eaf3ef;
  color:#204c43;
  border-radius:9px;
  margin-bottom:8px;
  padding:10px 14px;
}
.frSingles,.frSingle,.frProfile,.frFeed+.frFeed{border-top:1px solid var(--line)}
.frSingles{border-bottom:1px solid var(--line)}
.frSingle{padding:10px 0}
.frSingle button{padding:6px 10px}
.frValues{color:#415954}
.kept{font-size:13px;color:#145749}
.familyReview .frProfile>button{
  display:grid;
  grid-template-columns:auto minmax(0,1fr) auto;
  align-items:center;
  gap:8px;
  background:transparent;
  border:none;
  border-radius:0;
  width:100%;
  padding:10px 0;
  text-align:left;
}
.frProfile>button:before{content:"▸";color:var(--green)}
.frProfile>button[aria-expanded=true]:before{content:"▾"}
.familyReview .frProfile>button:hover{background:#edf5f1}
.frBreakdown{padding:0 12px 10px 20px;color:#415954;font-size:13px}
.frFeed{padding:6px 0}
@container(max-width:390px){
  .familyReview .resolution{grid-template-columns:1fr;gap:6px}
  .familyReview .resolution button{grid-template-columns:1fr minmax(0,1fr);align-items:center}
  .frSingle button{width:100%}
  .frHeading>div{flex-basis:52%}
  .frBreakdown{padding-inline:8px}
  .frProfile>button span:last-child{max-width:9em}
}
</style>
