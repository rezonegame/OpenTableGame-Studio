<script setup lang="ts">
import {computed} from "vue";
import {type Draft,manifest} from "./model";
import {plan,sizeOf} from "./atlas";
import {sheetGrid,defaults} from "./press";
import {tokenPlan} from "./setup";
const props=defineProps<{d:Draft}>();
// Output is ordered. A change of dimensions starts a fresh sheet.
function sheets(rows:{key:string;n:number;per:number}[]){
 let last="",used=0,count=0;
 for(const {key,n,per} of rows){
   if(!n)continue;
   if(!per)throw Error("尺寸超出 A4");
   if(last!==key){used=0;last=key}
   count+=Math.ceil((used+n)/per)-Math.ceil(used/per);
   used+=n;
 }
 return count;
}
const paper=computed(()=>{
 const d=props.d, spec=d.press??defaults(), atlas=plan(d),tokens=tokenPlan(d);
 try{
  const cards=manifest(d).filter(r=>r.total);
  const cardPages=sheets(cards.map(({p,total})=>{
    const {width:w,height:h}=p.layout??{width:63,height:88};
    return {key:w+"x"+h,n:total,per:sheetGrid(w,h,spec).per};
  }))*(spec.flip==="single"?1:2);
  const loose=sheets([...atlas.loose].sort((a,b)=>a.t.shape.localeCompare(b.t.shape)).map(({t,total})=>{
    const {w,h}=sizeOf(d.atlas,t);
    return {key:t.shape+"-"+w+"-"+h,n:total,per:Math.floor(192/(w+2))*Math.floor(279/(h+2))};
  }));
  const maps=atlas.boards.reduce((sum,b)=>sum+b.total*b.pages.length,0);
  const markers=Math.ceil(tokens.reduce((s,r)=>s+r.print,0)/108);
  return {cardPages,n:cards.reduce((s,r)=>s+r.total,0),loose,maps,markers,boards:atlas.boards,
   total:cardPages+loose+maps+markers,missing:tokens.filter(v=>v.gap&&!v.print)};
 }catch{return null}
});
</script>
<template>
<section class="paperPlan">
 <b>打印前核对 · 全量输出{{paper?'预计 '+paper.total+' 页 A4':'尺寸异常，请检查印件'}}</b>
 <template v-if="paper">
 <div class="parts"><span>卡牌 {{paper.n}} 张 · {{paper.cardPages}} 页</span><span>标记 {{paper.markers}} 页</span><span>散件 {{paper.loose}} 页 ＋ 版图 {{paper.maps}} 页</span></div>
 <small>卡牌、标记、板块与版图分别导出。双面计正反两页，放入版图的散件仍会按清单单独输出。</small>
 <p v-for="v in paper.missing" :key="v.s.id">需自备「{{v.s.name}}」{{v.gap}} 件 · 未勾选打印</p>
 <details v-for="b in paper.boards" :key="b.id">
  <summary>{{b.width}} × {{b.height}} mm 版图 · 每份 {{b.pages.length}} 页 × {{b.total}} 份 · 查看拼接</summary>
  <small>深色区域为摆件占位，空页可保留作拼接定位。相邻页重叠 6 mm。</small>
  <div class="mapGrid" :style="{gridTemplateColumns:'repeat('+b.pages[0].nx+',minmax(66px,1fr))'}">
   <div v-for="(p,i) in b.pages" :key="i">
    <svg :viewBox="[p.x,p.y,p.w,p.h].join(' ')" width="100%" style="background:#fff;overflow:hidden">
      <rect v-for="(o,j) in b.objects" :key="j" :x="o.x" :y="o.y" :width="o.w" :height="o.h" fill="#508379" stroke="white"/>
    </svg>
    第 {{i+1}} 页 {{b.objects.some(o=>o.x<p.x+p.w&&o.y<p.y+p.h&&o.x+o.w>p.x&&o.y+o.h>p.y)?'':'· 仅标记'}}
   </div>
  </div>
 </details>
 </template>
</section>
</template>
<style scoped>
.paperPlan{padding:16px;border-radius:14px;background:#eaf4ef;border:1px solid #c6dfd4;margin:12px 0;overflow-wrap:anywhere}
.parts{display:flex;gap:6px;flex-wrap:wrap;margin:9px 0}
.parts span{background:white;color:#19574c;padding:6px 10px;border-radius:8px;font-size:13px}
.mapGrid{display:grid;gap:5px;max-width:450px;overflow:auto;font-size:12px}
summary{cursor:pointer;margin-top:9px}
p{color:#89440a}
</style>