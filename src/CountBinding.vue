<script setup lang="ts">
import { computed, ref, watch } from "vue";
import type { Draft, Piece } from "./model";
import { countResult } from "./variables";
import { runCount } from "./setup";
const props = defineProps<{d:Draft;p:Piece}>();
const input=ref("");
watch(()=>[props.p.id,props.p.countLink?.formula],()=>input.value=props.p.countLink?.formula ?? "",{immediate:true});
const result=computed(()=>countResult(props.d,input.value.trim()));
function apply(){
  if(result.value===undefined)return;
  props.p.countLink={formula:input.value.trim()};
  props.p.n=result.value;
}
</script>
<template>
  <details class="studioBox" :open="!!p.countLink">
    <summary>绑定制作张数{{ p.countLink?.override ? " · 局部覆盖" : "" }}</summary>
    <p>让基础张数跟随人数或共享变量。开局方案指定的张数优先。</p>
    <form @submit.prevent="apply">
      <label>张数公式<input v-model="input" maxlength="64" placeholder="如 人数*2+1" /></label>
      <div class="choices">
        <button type="button" v-for="key in ['人数','价格','起始金币',...(d.variables??[]).map(v=>v.name)]" :key="key" @click="input=key">{{key}}</button>
      </div>
      <p v-if="result!==undefined">基础 {{p.n}} → {{result}} 张 · 制作清单 {{runCount(d,p)}} → {{runCount(d,{...p,n:result})}} 张</p>
      <p v-else-if="input">检查变量名和开局配置，结果须为 1 至 99。</p>
      <button :disabled="result===undefined" type="submit">应用张数公式</button>
    </form>
    <template v-if="p.countLink">
      <p>已绑定 {{p.countLink.formula}} · {{p.countLink.override ? "当前单独设置" : "手改张数只影响此牌"}}</p>
      <button v-if="p.countLink.override" :disabled="countResult(d,p.countLink.formula)===undefined" @click="delete p.countLink.override">恢复张数跟随</button>
      <button @click="delete p.countLink">解除并保留张数</button>
    </template>
  </details>
</template>
<style scoped>
.choices{display:flex;gap:4px;flex-wrap:wrap;margin:6px 0;max-height:120px;overflow:auto}
.choices button{font-size:12px;overflow-wrap:anywhere;max-width:100%}
</style>