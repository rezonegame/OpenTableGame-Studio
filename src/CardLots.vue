<script setup lang="ts">
import {computed,ref,watch} from "vue";
import type {manifest} from "./model";
import {cardLots,type CardLot} from "./production";
const props=defineProps<{rows:ReturnType<typeof manifest>;busy:boolean}>();
defineEmits<{print:[lot:CardLot]}>();
const only=ref(false),index=ref(0);
const lots=computed(()=>cardLots(props.rows,only.value));
const lot=computed(()=>lots.value[index.value]);
watch(only,()=>index.value=0);
watch(lots,ls=>index.value=Math.min(index.value,Math.max(0,ls.length-1)));
</script>
<template>
  <details class="studioBox lots" :open="rows.reduce((s,r)=>s+r.total,0)>1200">
    <summary>分批导出卡牌 · {{lots.length}} 批</summary>
    <p>每批最多 96 款、1,200 张，按制作清单顺序分组。筛选列表不改变分组。先选范围，再逐批导出和确认。</p>
    <div class="actions">
      <button :aria-pressed="!only" @click="only=false">完整清单</button>
      <button :aria-pressed="only" @click="only=true">按待制作分批</button>
    </div>
    <template v-if="lot">
      <label>选择卡牌批次
        <select v-model.number="index" aria-label="选择卡牌批次">
          <option v-for="(v,i) in lots" :key="i" :value="i">第 {{i+1}} 批 · {{v.counts.size}} 款 · {{v.total}} 张</option>
        </select>
      </label>
      <p>{{lot.first}} → {{lot.last}} · {{lot.total}} 张</p>
      <p v-if="lot.partial">单款数量超出上限，本次只输出前 1,200 张。确认成品后，请切到「按待制作分批」继续。</p>
      <button class="primary" :disabled="busy" data-studio="导出所选卡牌批次" @click="$emit('print',lot)">导出第 {{index+1}} 批 PDF</button>
      <p>按待制作分批时，确认成品会重新分组。请按牌名核对剩余范围。</p>
    </template>
    <p v-else>当前没有需要输出的卡牌。</p>
  </details>
</template>
<style scoped>
.lots{margin-block:12px;overflow-wrap:anywhere}
.lots select{width:100%;max-width:100%;margin-top:5px}
.lots button[aria-pressed=true]{background:#d6efe6;color:#10594a;border-color:#73a997}
</style>