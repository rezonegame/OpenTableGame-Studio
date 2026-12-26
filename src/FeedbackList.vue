<script setup lang="ts">
import {computed,reactive,onBeforeUnmount,ref,watch,defineAsyncComponent} from "vue";
import {originLabel} from "./trialLog";
import {editorContext} from "./editorContext";
import type {Draft,Piece} from "./model";
import type {Destination} from "./transfer";
type Observation=Draft["plays"][number];
const TraceEvidence=defineAsyncComponent(()=>import("./TraceEvidence.vue"));
const viewing=ref<Observation["trace"]>();
const onlyGoal=ref(false);
const selectedSession=ref("");
const props=defineProps<{d:Draft}>();
defineEmits<{decide:[v:Observation];locate:[p:Piece];follow:[p:Piece];transfer:[v:Observation,to:Destination]}>();
const filters=reactive(editorContext(props.d).playFilters??{origin:"",query:"",tag:"",round:"",issue:false});
onBeforeUnmount(()=>editorContext(props.d).playFilters={...filters});
const limit=ref(30);
watch(filters,()=>limit.value=30);
watch([onlyGoal,selectedSession],()=>limit.value=30);
watch(()=>props.d.goalId,()=>{onlyGoal.value=false;selectedSession.value=""});
const issueMap=computed(()=>new Map(props.d.items.map(p=>[p.id,p])));
const origins=computed(()=>[...new Set(props.d.plays.map(originLabel))]);
const tags=computed(()=>[...new Set(props.d.plays.map(v=>v.tag).filter(Boolean))]);
const rounds=computed(()=>[...new Set(props.d.plays.flatMap(v=>v.round===undefined?[]:[v.round]))].sort((a,b)=>a-b));
const rows=computed(()=>{
  const key=filters.query.trim().toLowerCase(), issue=filters.issue&&props.d.playIssue;
  return props.d.plays.filter(v=>
    (!onlyGoal.value||v.goalId===props.d.goalId) &&
    (!selectedSession.value||v.sessionId===selectedSession.value) &&
    (!issue||v.issueId===issue||v.followUps?.includes(issue)) &&
    (!filters.origin||originLabel(v)===filters.origin) &&
    (!filters.tag||v.tag===filters.tag) &&
    (!filters.round||String(v.round)===filters.round) &&
    (!key||[v.text,v.configuration,v.issueTitle,v.tag,v.role,v.goalTitle].join(" ").toLowerCase().includes(key)));
});
const locked=computed(()=>!!props.d.sessions?.[0] && !props.d.sessions[0].end);
function reset(){selectedSession.value="";onlyGoal.value=false;Object.assign(filters,{origin:"",query:"",tag:"",round:"",issue:false})}
</script>
<template>
  <section class="observations" tabindex="-1" aria-label="反馈与修改">
    <div class="workStrip">
      <div class="actions">
        <b>记录 · {{rows.length}} / {{d.plays.length}}</b>
        <button v-if="d.playIssue" :aria-pressed="filters.issue" @click="filters.issue=!filters.issue">只看当前问题</button>
        <button v-if="d.goalId" :aria-pressed="onlyGoal" @click="onlyGoal=!onlyGoal">只看当前目标</button>
        <button v-if="onlyGoal||selectedSession||filters.origin||filters.query||filters.tag||filters.round||filters.issue" @click="reset">清除筛选</button>
      </div>
      <div class="actions">
        <select v-if="d.sessions?.some(s=>s.id)" v-model="selectedSession" aria-label="筛选试玩场次">
          <option value="">全部场次</option>
          <option v-for="s in d.sessions.filter(s=>s.id)" :key="s.id" :value="s.id">{{s.edition||new Date(s.start).toLocaleString()}} · {{s.title}}</option>
        </select>
        <input type="search" v-model="filters.query" placeholder="搜反馈、问题或方案" aria-label="搜索试玩记录"/>
        <select aria-label="筛选记录来源" v-model="filters.origin">
          <option value="">全部来源</option><option v-for="name in origins" :key="name">{{name}}</option>
        </select>
        <select aria-label="筛选记录分类" v-model="filters.tag">
          <option value="">全部分类</option><option v-for="tag in tags" :key="tag">{{tag}}</option>
        </select>
        <select aria-label="筛选记录轮次" v-model="filters.round">
          <option value="">全部轮次</option><option v-for="r in rounds" :key="r" :value="String(r)">{{r?'第 '+r+' 回合':'开局'}}</option>
        </select>
      </div>
      <small>选择一条反馈，预览后写入画板或规则。原始记录会保留。</small>
    </div>
    <p v-if="!rows.length">没有符合条件的记录，请调整筛选。</p>
    <article v-for="(v,i) in rows.slice(0,limit)" :key="v.date+'-'+i">
      <b>{{originLabel(v)}}{{v.round===undefined?'':v.round?' · 第 '+v.round+' 回合':' · 开局'}}{{v.tag?' · '+v.tag:''}}</b>
      <small>{{new Date(v.date).toLocaleString()}}<template v-if="!v.trace"> · 当时共享价格 {{v.price}}</template> · {{v.configuration||'默认方案'}}</small>
      <small v-if="v.role||v.goalTitle">{{[v.goalTitle,v.role].filter(Boolean).join(" · ")}}</small>
      <p>{{v.text}}</p>
      <div class="actions">
        <button v-if="v.trace" @click="viewing=v.trace">复看推演</button>
        <button v-if="!locked" class="primary" @click="$emit('decide',v)">作为依据</button>
        <button @click="$emit('transfer',v,'待验证问题')">转化与预览</button>
        <button @click="$emit('transfer',v,'追加规则')">预览规则修改</button>
        <button v-if="v.issueId && issueMap.has(v.issueId)" @click="$emit('locate',issueMap.get(v.issueId)!)">定位问题 · {{v.issueTitle||'未命名'}} ↗</button>
        <small v-else-if="v.issueId">原问题已移除 · {{v.issueTitle}}</small>
      </div>
      <div class="actions follow" v-for="id in v.followUps" :key="id">
        <template v-if="issueMap.has(id)">
          <button @click="$emit('locate',issueMap.get(id)!)">{{issueMap.get(id)?.issue||'画板'}} · {{issueMap.get(id)?.title}} ↗</button>
          <button v-if="issueMap.get(id)?.issue && !locked" @click="$emit('follow',issueMap.get(id)!)">继续验证</button>
        </template>
        <small v-else>跟进问题已移除</small>
      </div>
    </article>
    <TraceEvidence v-if="viewing" :value="viewing" @close="viewing=undefined"/>
    <button v-if="limit<rows.length" @click="limit+=30">显示更多记录</button>
  </section>
</template>
<style scoped>
.observations article{white-space:normal;overflow-wrap:anywhere}
.observations article>small{display:block;margin-top:6px}
.observations article>p{white-space:pre-wrap}
.observations .follow{border-top:1px solid var(--line);padding-top:10px}
.observations input{flex:1 1 175px}
.observations select{flex:1 1 100px}
</style>
