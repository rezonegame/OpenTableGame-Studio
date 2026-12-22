<script setup lang="ts">
import {computed,ref,watch} from "vue";
import {looseCount,sizeOf,type Tile} from "./atlas";
import type {Draft} from "./model";
import Qty from "./Qty.vue";
import {output} from "./io";
const props=defineProps<{d:Draft;t:Tile;placed:number}>();
defineEmits<{layout:[t:Tile]}>();
const dimensions=computed(()=>sizeOf(props.d.atlas,props.t));
const expanded=ref(false), busy=ref(false),status=ref("");
const name=ref<HTMLInputElement>();
watch(()=>props.t.id,()=>status.value="");
async function proof(){
  if(busy.value)return;
  busy.value=true;
  const id=props.t.id;
  status.value="";
  try{
    const d=JSON.parse(JSON.stringify(props.d)) as Draft;
    const bytes=await (await import("./print")).partProof(d,id);
    if(await output(d.title+"-单件试印","pdf",bytes) && id===props.t.id)
      status.value="已导出一件试样 · 按实际大小打印，不登记制作批次";
  }catch(e){if(id===props.t.id)status.value=e instanceof Error?e.message:String(e)}
  finally{busy.value=false}
}
function toggle(){
  expanded.value=!expanded.value;
  if(expanded.value)requestAnimationFrame(()=>name.value?.select());
}
</script>
<template>
  <section class="workStrip partStrip" aria-label="当前配件">
    <div class="actions">
      <b class="activeTitle">{{t.title || "未命名"}}</b>
      <button class="primary" :aria-expanded="expanded" @click="toggle">{{expanded?"完成编辑":"快速编辑"}}</button>
      <button @click="$emit('layout',t)">排版</button>
      <button :disabled="busy" @click="proof">{{busy?"正在生成…":"单件试印"}}</button>
    </div>
    <small>{{+dimensions.w.toFixed(2)}} × {{+dimensions.h.toFixed(2)}} mm · 当前版图放置 {{placed}} 处 · 清单另印 {{looseCount(d,t)}} 件</small>
    <div v-if="expanded" class="cardFields" @keydown.esc="e=>{if(!e.isComposing){expanded=false;e.stopPropagation()}}">
      <label>名称<input ref="name" v-model="t.title" aria-label="快速编辑配件名"/></label>
      <Qty v-model="t.n" :max="99">{{t.perPlayer?'每人散件':'每套散件'}}</Qty>
      <label>效果与说明<textarea v-model="t.text" rows="2" placeholder="例如 经过雪地时消耗 1 点行动力"></textarea></label>
    </div>
    <label v-if="expanded && t.part" class="perPlayer"><input type="checkbox" v-model="t.perPlayer" />按玩家人数配发</label>
    <small v-if="expanded">{{t.perPlayer&&!d.setup?'尚未配置人数，暂按一人计算。':''}}散件设为 0 时，仅输出放在版图上的内容。</small>
    <small role="status" v-if="status">{{status}}</small>
  </section>
</template>
<style scoped>
.perPlayer{display:flex;gap:8px;align-items:center;margin:0}
.perPlayer input{width:20px;height:20px}
</style>
