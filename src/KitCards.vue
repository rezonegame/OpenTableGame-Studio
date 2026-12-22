<script setup lang="ts">
import {editorContext} from "./editorContext";
import { computed, ref, watch, onBeforeUnmount } from "vue";
import type { manifest, Piece, Draft } from "./model";
const props = defineProps<{ d:Draft; rows: ReturnType<typeof manifest> }>();
defineEmits<{ edit: [p: Piece] }>();
const saved=editorContext(props.d).kitCards;
const size = 48, page = ref(saved?.page??1), query = ref(saved?.query??""), missing = ref(saved?.missing??false);
onBeforeUnmount(()=>editorContext(props.d).kitCards={page:page.value,query:query.value,missing:missing.value});
const filtered = computed(() => {
  const q = query.value.trim().toLowerCase();
  if (!q && !missing.value) return props.rows;
  return props.rows.filter(({p,n}) => (!missing.value || n>0) &&
    (!q || (p.title+" "+(p.pile??"")+" "+p.text).toLowerCase().includes(q)));
});
const pages = computed(() => Math.max(1,Math.ceil(filtered.value.length/size)));
const visible = computed(() => filtered.value.slice((page.value-1)*size,page.value*size));
page.value=Math.min(page.value,pages.value);
watch([query,missing],()=>page.value=1);
watch(pages,n=>page.value=Math.min(n,page.value));
</script>
<template>
  <div v-if="rows.length>size || missing || query" class="listControls">
    <input type="search" v-model="query" aria-label="搜索制作清单卡牌" placeholder="查牌名、牌堆或牌文" />
    <button :aria-pressed="missing" @click="missing=!missing">只看待制作</button>
    <small>{{filtered.length}} / {{rows.length}} 款 · 筛选只影响列表，打印和确认仍按完整清单。</small>
    <div v-if="pages>1" class="listPages">
      <button :disabled="page===1" @click="page=1">首页</button>
      <button :disabled="page===1" @click="page--">上页</button>
      <span>{{page}} / {{pages}}</span>
      <button :disabled="page===pages" @click="page++">下页</button>
      <button :disabled="page===pages" @click="page=pages">末页</button>
    </div>
    <button v-if="!filtered.length" @click="missing=false;query=''">没有匹配卡牌 · 清除筛选</button>
  </div>
  <button class="row" v-for="{p,n,total} in visible" :key="p.id" @click="$emit('edit',p)">
    <b>{{p.title}}<small v-if="p.layout"> · {{p.layout.width}} × {{p.layout.height}} mm</small></b>
    <span>共 {{total}} 张</span>
    <small>{{!total ? "本次不用" : n ? "待制作 "+n+" 张" : "已备齐"}}</small>
  </button>
</template>
