<script setup lang="ts">
import {legacyCardStock,confirmLegacyCard} from "./production";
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
const reviews=computed(()=>{
  const list=new Map<string,{count:number;waiting:boolean}>();
  for(const row of visible.value){
    const stock=legacyCardStock(props.d,row);
    if(stock)list.set(row.p.id,stock);
  }
  return list;
});
function accept(row:ReturnType<typeof manifest>[number]){
  const stock=reviews.value.get(row.p.id);
  if(!stock||stock.waiting)return;
  if(confirm("已核对「"+row.p.title+"」的正反面图片、尺寸与文字，且仍有 "+stock.count+" 张可用？确认后只补差额，原始批次保持不变。"))
    confirmLegacyCard(props.d,row);
}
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
  <template v-for="row in visible" :key="row.p.id">
    <button class="row" @click="$emit('edit',row.p)">
      <b>{{row.p.title}}<small v-if="row.p.layout"> · {{row.p.layout.width}} × {{row.p.layout.height}} mm</small></b>
      <span>共 {{row.total}} 张</span>
      <small>{{!row.total ? "本次不用" : row.n ? "待制作 "+row.n+" 张" : "已备齐"}}</small>
    </button>
    <div v-if="reviews.has(row.p.id)" class="legacyStock">
      <div><b>请核对旧牌 · {{row.p.title}}</b>
        <p>旧版记录了 {{reviews.get(row.p.id)?.count}} 张，无法确认图片是否变过。核对前先按全数计算。</p>
        <p v-if="reviews.get(row.p.id)?.waiting">请先在「打样批次」处理这款牌的待确认批次，再核对实物。</p>
      </div>
      <button v-if="!reviews.get(row.p.id)?.waiting" @click="accept(row)">实物一致，沿用 {{reviews.get(row.p.id)?.count}} 张</button>
    </div>
  </template>
</template>
<style scoped>
.legacyStock{display:flex;align-items:center;flex-wrap:wrap;gap:8px;background:#fff6e5;border-left:3px solid #b67817;padding:10px 14px;color:#67400e}
.legacyStock div{flex:1 1 230px;min-width:0;overflow-wrap:anywhere}
.legacyStock p{margin:3px 0;font-size:13px;line-height:1.5;color:#67400e}
.legacyStock button{min-height:44px;color:#195240}
</style>
