<script setup lang="ts">
import { computed } from "vue";
import type { Draft } from "./model";
import { currentSetup, openingHand } from "./setup";
import { dealSummary, stacks } from "./engine";
import Qty from "./Qty.vue";

const props=defineProps<{d:Draft}>();
defineEmits<{cards:[]}>();
const profile=computed(()=>currentSetup(props.d));
const hand=computed(()=>openingHand(props.d));
const piles=computed(()=>stacks(props.d));
const deal=computed(()=>dealSummary(props.d));

function change(pile:string,start=hand.value?.start??2,limit=hand.value?.limit??5){
  const value=pile?{pile,start,limit}:undefined;
  if(profile.value)profile.value.hand=value??null;
  else if(props.d.sequence)props.d.sequence.hand=value;
}
</script>
<template>
  <section class="workStrip opening" aria-label="起手分配">
    <div class="actions">
      <b>起手分配</b>
      <small>仅调整当前方案 · 机制推演和起手概率共用</small>
      <button @click="$emit('cards')">管理卡牌</button>
    </div>
    <div class="handInputs">
      <label>手牌来源<select data-jump="hand" :value="hand?.pile || ''"
        @change="change(($event.target as HTMLSelectElement).value)">
        <option value="">不使用手牌</option>
        <option v-if="hand && !piles.has(hand.pile)" :value="hand.pile">{{hand.pile}} · 已缺失</option>
        <option v-for="name in piles.keys()" :value="name" :key="name">{{name}}</option>
      </select></label>
      <template v-if="hand">
        <Qty :model-value="hand.start" :max="30" @update:model-value="n=>change(hand!.pile,n)">起始手牌</Qty>
        <Qty :model-value="hand.limit" :min="1" :max="30" @update:model-value="n=>change(hand!.pile,hand!.start,n)">手牌上限</Qty>
      </template>
    </div>
    <div v-if="deal" role="status" class="dealResult" :class="{warn:deal.issue}">
      {{deal.players}} 人 × {{deal.hand.start}} 张 · 共需 {{deal.need}} 张 / 可用 {{deal.total}} 张
      <strong>{{deal.issue || '发完剩 '+deal.remaining+' 张'}}</strong>
    </div>
    <small v-else>{{piles.size?'选择一个牌堆，检查所有玩家能否发到起手牌。':'先添加卡牌，或保留无手牌开局。'}}</small>
  </section>
</template>
<style scoped>
.handInputs{display:grid;grid-template-columns:minmax(0,2fr) repeat(2,minmax(84px,1fr));gap:10px}
.handInputs :deep(label){display:grid;font-size:13px;min-width:0;gap:4px;margin:0}
.handInputs :deep(:is(input,select)){box-sizing:border-box;width:100%;min-width:0;max-width:none;background:white;min-height:40px;border:1px solid #bfd6ce;padding:7px;border-radius:8px;font-size:16px}
.dealResult{display:flex;gap:8px;flex-wrap:wrap;justify-content:space-between}
.dealResult.warn{color:#973a12}
@container(max-width:400px){
 .handInputs{grid-template-columns:1fr 1fr}
 .handInputs>label:first-child{grid-column:1/-1}
 .handInputs :deep(:is(input,select)){min-height:44px}
}
</style>
