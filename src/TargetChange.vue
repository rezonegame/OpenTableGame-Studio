<script setup lang="ts">
import { computed, ref, watch } from "vue";
import type { Draft } from "./model";
import {
  currentTarget, targetOptions, sameTarget, targetLocation, targetKinds,
  validTargetChange, previewTargetChange,
  type TargetChangeSet, type TargetSnapshot, type TargetLocation,
} from "./target160";
const props=defineProps<{
  d:Draft;
  modelValue?:TargetChangeSet;
  initial?:TargetChangeSet;
  editable?:boolean;
  readonly?:boolean;
}>();
const emit=defineEmits<{
  "update:modelValue":[value:TargetChangeSet|undefined];
  invalid:[blocked:boolean];
  locate:[location:TargetLocation];
}>();
type Kind=TargetSnapshot["kind"];
const kind=ref<Kind|"">(""), chosen=ref<TargetSnapshot>();
const query=ref(""),limit=ref(50);
const edit=ref(false),draft=ref(""),effect=ref("");
const rows=computed(()=>kind.value&&!props.readonly?targetOptions(props.d,kind.value):[]);
const filtered=computed(()=>{
  const needle=query.value.trim().toLowerCase();
  return needle?rows.value.filter(v=>v.name.toLowerCase().includes(needle)):rows.value;
});
const visible=computed(()=>{
  const list=filtered.value.slice(0,limit.value);
  const also=rows.value.find(t=>t.id===chosen.value?.id);
  if(also&&!list.includes(also))list.unshift(also);
  return list;
});
watch(query,()=>{limit.value=50});
function choose(t?:TargetSnapshot){
  chosen.value=t;
  edit.value=false;
  effect.value=t?.effects?.[0]?.id??"";
  draft.value=t?.kind==="move"?String(t.effects?.[0]?.delta??0):t?.text??"";
}
function init(source?:TargetChangeSet){
  kind.value=source?.before.kind??"";
  query.value="";
  choose(source?.before);
}
init(props.initial??props.modelValue);
watch(()=>props.initial,source=>init(source));
watch(()=>props.editable,allowed=>{if(!allowed)edit.value=false});
function select(id:string){
  choose(kind.value&&id?currentTarget(props.d,{kind:kind.value,id}):undefined);
}
function selectKind(e:Event){
  kind.value=(e.target as HTMLSelectElement).value as Kind|"";
  query.value="";limit.value=50;
  select(kind.value==="price"?"price":"");
}
const original=computed(()=>props.readonly?props.modelValue?.before:chosen.value);
const expected=computed(()=>props.readonly?props.modelValue?.after??original.value:original.value);
const current=computed(()=>expected.value?currentTarget(props.d,expected.value):undefined);
const location=computed(()=>expected.value?targetLocation(props.d,expected.value):undefined);
const changed=computed(()=>!!(expected.value&&current.value&&!sameTarget(expected.value,current.value)));
const result=computed<{value?:TargetChangeSet;error?:string}>(()=>{
  if(props.readonly)return {};
  const b=original.value;
  if(!b)return kind.value?{error:rows.value.length?"请选择关联对象，或取消关联。":"本稿没有这种对象，请切换类型。"}:{};
  const snapshot={before:b,impact:""};
  if(!validTargetChange(snapshot))return {error:"这段内容过长，请缩小关联范围或选择其他对象。"};
  if(!props.editable||!edit.value)return {value:snapshot};
  try{return {value:previewTargetChange(props.d,b,draft.value,effect.value)}}
  catch(e){return {error:e instanceof Error?e.message:String(e)}}
});
watch(result,r=>{
  if(props.readonly)return;
  emit("invalid",!!r.error);
  emit("update:modelValue",r.value);
},{immediate:true,flush:"sync"});
const display=computed(()=>props.readonly?props.modelValue:result.value.value);
const content=(s:TargetSnapshot)=>s.resolved??s.text;
</script>
<template>
  <div class="targetEditor">
    <div class="targetSelect" v-if="!readonly">
      <label>关联类型
        <select aria-label="关联类型" :value="kind" @change="selectKind">
          <option value="">暂不关联</option>
          <option v-for="(name,k) in targetKinds" :key="k" :value="k">{{name}}</option>
        </select>
      </label>
      <template v-if="kind&&kind!=='price'">
        <label v-if="rows.length>12">查找对象
          <input v-model="query" type="search" placeholder="按名称或段落查找" />
        </label>
        <label>关联对象
          <select aria-label="关联对象" :value="chosen?.id??''" @change="select(($event.target as HTMLSelectElement).value)">
            <option value="">选择{{targetKinds[kind]}}</option>
            <option v-for="t in visible" :value="t.id" :key="t.id">{{t.name}}</option>
          </select>
        </label>
        <button type="button" v-if="filtered.length>limit" @click="limit+=50">再显示 50 项</button>
        <small v-if="query&&!filtered.length">没有匹配的对象</small>
      </template>
    </div>
    <template v-if="original">
      <div class="source">
        <b>{{targetKinds[original.kind]}} · {{original.label||'未命名'}}</b>
        <button type="button" v-if="readonly&&location" @click="emit('locate',location)">定位原稿 ↗</button>
      </div>
      <div class="snapshot">
        <small>{{display?.after?'修改前':readonly?'当时内容':'关联内容'}}</small>
        <p>{{content(original)||'正文为空'}}</p>
        <small v-if="original.resolved!==undefined">原文 · {{original.text}}</small>
      </div>
      <div v-if="!location" class="targetWarning">原对象已移除或位置变化，保留当时记录。</div>
      <div v-else-if="changed&&current" class="snapshot newer">
        <small>当前原稿有变化 · {{current.label}}</small>
        <p>{{content(current)||'正文为空'}}</p>
        <small v-if="current.resolved!==undefined">原文 · {{current.text}}</small>
        <button type="button" v-if="!readonly" @click="choose(current)">按当前原稿重新关联</button>
      </div>
      <small v-else-if="readonly">与当前原稿一致</small>
      <template v-if="editable&&!readonly&&location&&!changed">
        <small v-if="original.kind==='move'&&!original.effects?.length">该行动没有可独立调整的资源变化量。价格绑定请选「共享价格」。</small>
        <label class="also" v-else>
          <input type="checkbox" v-model="edit" aria-label="同时修改原稿" />
          同时修改原稿
        </label>
        <template v-if="edit">
          <label v-if="original.kind==='move'">调整资源
            <select v-model="effect" @change="draft=String(original.effects?.find(v=>v.id===effect)?.delta??0)">
              <option v-for="e in original.effects" :key="e.id" :value="e.id">{{e.name}}</option>
            </select>
          </label>
          <label v-if="original.kind==='move'||original.kind==='price'">
            {{original.kind==='move'?'变化量（正数获得，负数消耗）':'交易价格（金币）'}}
            <input type="number" aria-label="修改后的数值" :value="draft" @input="draft=($event.target as HTMLInputElement).value" :min="original.kind==='move'?-9999:1" max="9999" />
          </label>
          <label v-else>修改后的文字
            <textarea rows="3" aria-label="修改后的文字" v-model="draft" />
          </label>
        </template>
      </template>
      <div v-if="display?.after" class="snapshot newer">
        <small>{{readonly?'修改后':'写入预览'}}</small>
        <p>{{content(display.after)}}</p>
        <small v-if="display.after.resolved!==undefined">原文 · {{display.after.text}}</small>
        <small>{{display.impact}}</small>
      </div>
    </template>
    <div v-if="result.error" role="status" class="targetWarning">{{result.error}}</div>
  </div>
</template>
<style scoped>
.targetEditor{display:grid;gap:8px;margin:4px 0 12px;min-width:0;container-type:inline-size;overflow-wrap:anywhere}
.targetEditor>*{min-width:0}
.targetSelect{display:grid;gap:8px;align-items:end;grid-template-columns:minmax(0,1fr)}
@container(min-width:410px){
  .targetSelect:has(label:nth-child(2)){grid-template-columns:minmax(120px,1fr) minmax(0,2fr)}
  .targetSelect>:nth-child(n+3){grid-column:1/-1}
}
#app .targetEditor label{display:grid;gap:5px;min-width:0;margin:0}
#app .targetEditor :is(input,textarea,select,button){min-width:0;max-width:100%;min-height:44px;margin:0}
#app .targetEditor :is(input:not([type=checkbox]),textarea,select){width:100%;box-sizing:border-box}
#app .targetEditor .also,.source{display:flex;gap:8px;align-items:center;flex-wrap:wrap;min-height:44px}
#app .targetEditor .also input{width:20px;height:20px;min-height:20px}
#app .targetEditor .also{cursor:pointer;color:var(--green);font-weight:600}
.source{justify-content:space-between;min-height:0}
.targetEditor small{display:block;color:var(--muted);line-height:1.55;white-space:pre-wrap;max-height:9em;overflow:auto}
.snapshot,.targetWarning{border-left:3px solid #9bb6af;padding:9px 12px;background:#f3f6f5}
.snapshot p{white-space:pre-wrap;overflow:auto;max-height:8em;line-height:1.55;margin:3px 0}
.snapshot.newer{border-left-color:var(--green);background:#e7f5ef}
.targetWarning{border-left-color:#a05c17;background:#fff4e5;color:#783408}
#app .targetEditor :focus-visible{outline:2px solid #105342;outline-offset:1px}
</style>
