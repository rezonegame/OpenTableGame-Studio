<script setup lang="ts">
import { computed,ref,watch } from "vue";
import { design,locked,member,type Game } from "./family";
import { lineage } from "./familyEdition";
import type { preview,Selection } from "./familyPreview";
import type { Draft } from "./model";
import { modes,selectProfile } from "./setup";
import { inspectFamily } from "./familyCheck";
import { delivery,deliveryMarkdown,deliveryPdf,kindLabels } from "./familyDelivery";
import { output } from "./io";

const props=defineProps<{
 base:Game;games:Game[];all:Draft[];selection:Selection;preview?:ReturnType<typeof preview>;
 previewTitle:string;recipe:string;busy:boolean;
}>();
const emit=defineEmits<{back:[];export:[()=>Promise<void>];done:[string];clear:[]}>();
const panel=ref<HTMLElement>();
const focus=ref("preview"),compare=ref<"full"|"base"|"prior">(
  props.selection.selected.length||props.selection.current?"base":"full");
const linked=computed(()=>props.all.filter(member).filter(g=>g.family.kind==="base"&&
  g.id!==props.base.id&&lineage(g)===lineage(props.base)));
const name=(g:Game)=>g.title.endsWith(" "+g.family.edition)?g.title:g.title+" · "+g.family.edition;
const samples=computed(()=>{
 const list=[props.base,...linked.value];
 return list.flatMap(b=>[
   {id:"lock/"+b.id,name:"锁定基础版 "+b.family.edition,load:()=>locked(b)},
   ...props.all.filter(member).filter(g=>g.family.group===b.family.group&&g.id!==focus.value)
    .map(g=>({id:g.id,name:name(g),load:()=>design(g)}))
 ]);
});
const prior=ref(linked.value[0]?"lock/"+linked.value[0].id:props.recipe||"lock/"+props.base.id);
const basis=computed(()=>samples.value.find(s=>s.id===prior.value));
const maker=ref(""),originalMode=ref(""),query=ref(""),filter=ref(""),page=ref(1);
const busyText=ref(""),cancel=ref(false),batch=ref(0);
const selected=computed(()=>props.games.find(g=>g.id===focus.value));
const target=computed(()=>{
 if(selected.value)return design(selected.value);
 if(!props.preview||props.preview.count)return;
 const d=design(props.preview.draft);
 d.title=(props.base.family.name+" · "+props.previewTitle).slice(0,170);
 return d;
});
const old=computed(()=>compare.value==="base"?locked(props.base):compare.value==="prior"?basis.value?.load():undefined);
function configured(d:Draft,mode:string,title:string){
 const v=design(d);
 v.title=title.slice(0,180);
 if(mode&&v.setup){
   if(mode==="box"||mode==="multi")v.setup.mode=mode;
   else{v.setup.mode="single";selectProfile(v,Number(mode))}
 }
 return v;
}
const data=computed(()=>{
 try{
   if(!target.value)return {};
   if(compare.value!=="full"&&!old.value)throw Error("请选择已有的纸样。");
   const next=configured(target.value,maker.value,target.value.title+" · "+props.base.family.edition);
   const prev=old.value?configured(old.value,originalMode.value,compare.value==="base"?"锁定基础版 "+props.base.family.edition:basis.value!.name):undefined;
   const check=inspectFamily(next);
   if(check.errors.length)throw Error(check.errors[0]);
   return {plan:delivery(next,prev),warnings:check.warnings};
 }catch(e){return {error:e instanceof Error?e.message:String(e)}}
});
const plan=computed(()=>data.value.plan);
const list=computed(()=>{
 const q=query.value.trim().toLowerCase();
 return (plan.value?.rows??[]).filter(r=>
   (filter.value==="needed"?r.make||r.remove:!filter.value||r.kind===filter.value)&&
   (!q||[r.title,r.status,r.spec].some(v=>v.toLowerCase().includes(q)))
 ).sort((a,b)=>Number(!a.make&&!a.remove)-Number(!b.make&&!b.remove));
});
const pages=computed(()=>Math.ceil(list.value.length/12));
watch([focus,compare,prior,maker,originalMode],()=>{emit("clear");page.value=1;batch.value=0});
watch(focus,()=>{
 maker.value="";query.value=filter.value="";
 if(!basis.value)prior.value="lock/"+props.base.id;
});
watch([compare,prior],()=>{originalMode.value=""});
watch([query,filter],()=>page.value=1);
function send(format:"zip"|"md"|"pdf"){
 const d=plan.value;
 if(!d||props.busy)return;
 const i=batch.value;
 const name=d.title.replace(/[\\/:*?"<>|]/g,"-").slice(0,76)+"-制作交付";
 cancel.value=false;
 emit("export",async()=>{
  try{
   busyText.value="正在生成文件…";
   const content=format==="md"?deliveryMarkdown(d):format==="pdf"?await deliveryPdf(d,i):
     await (await import("./deliveryZip")).deliveryZip(d,n=>{
       if(cancel.value)throw Error("已停止打包，未导出文件。");
       busyText.value="正在打包 · "+n+" / "+d.lots.length;
     });
   if(cancel.value)throw Error("已停止，未导出文件。");
   if(await output(name+(format==="pdf"?"-"+(i+1):""),format,content))
     emit("done","已发起 "+format.toUpperCase()+" 导出。未更改制作记录和个人库存。");
  }finally{busyText.value=""}
 });
}
</script>
<template>
 <div class="seriesPane" :inert="busy">
  <div class="seriesPanel">
   <h3>准备哪一套？</h3>
   <button v-if="plan" class="sdJump" @click="panel?.scrollIntoView({block:'start'})">打印 {{plan.totals.print}} · 自备 {{plan.totals.buy}} · 取出 {{plan.totals.remove}}　查看清单 ↓</button>
   <label>交付内容
    <select aria-label="交付内容" v-model="focus">
     <option value="preview">当前预演 · {{previewTitle}}</option>
     <option v-for="g in games" :key="g.id" :value="g.id">{{g.family.kind==='mix'?'已存组合':'独立稿'}} · {{g.title}}</option>
    </select>
   </label>
   <small v-if="selected">按稿件当前实际内容制作。需要叠加其他成员时，请在组合预演中启用它们。</small>
   <small v-else-if="recipe">当前预演只复现当时的选择。若修改过组合稿，请选择「已存组合」。</small>
   <label v-if="target?.setup">目标开局
    <select aria-label="目标开局" v-model="maker">
     <option value="">沿用稿件 · {{modes[target.setup.mode]}}</option>
     <option v-for="(p,i) in target.setup.profiles" :key="i" :value="String(i)">{{p.name}} · 单桌</option>
     <option value="box">完整盒装</option>
     <option value="multi">多桌测试</option>
    </select>
   </label>
   <div class="seriesSection">
    <h4>手里已有的纸样</h4>
    <div class="seriesList">
     <button :aria-pressed="compare==='full'" @click="compare='full'"><span><b>整套制作</b><small>从零开始，备齐所有配件</small></span></button>
     <button :aria-pressed="compare==='base'" @click="compare='base'"><span><b>扩展增补</b><small>已有锁定基础版 {{base.family.edition}}</small></span></button>
     <button :aria-pressed="compare==='prior'" @click="compare='prior'"><span><b>修订替换</b><small>对照上一版或已存组合</small></span></button>
    </div>
    <label v-if="compare==='prior'">对照纸样
     <select aria-label="对照纸样" v-model="prior"><option v-for="s in samples" :key="s.id" :value="s.id">{{s.name}}</option></select>
    </label>
    <label v-if="old?.setup">已有开局
     <select aria-label="已有开局" v-model="originalMode">
      <option value="">沿用稿件 · {{modes[old.setup.mode]}}</option>
      <option v-for="(p,i) in old.setup.profiles" :key="i" :value="String(i)">{{p.name}} · 单桌</option>
      <option value="box">完整盒装</option>
      <option value="multi">多桌测试</option>
     </select>
    </label>
   </div>
   <small>只计算两套设计之间的实物差额。若已存稿件改过，请确认它仍与手里的纸样一致。</small>
  </div>
  <div class="seriesPage" ref="panel">
   <div v-if="data.error" class="seriesWarn" role="alert">{{data.error}}</div>
   <div v-else-if="!plan" class="seriesEmpty"><h3>当前组合还有待处理项</h3><p>先选择冲突来源或检查依赖，也可以直接选择已存稿件。</p><button @click="emit('back')">回到组合预演</button></div>
   <template v-else>
    <div class="seriesResult">
     <div><h3>{{plan.title}}</h3><small>{{plan.config}}</small></div>
     <div class="seriesNumbers">
      <div>打印 <b>{{plan.totals.print}}</b></div><div>自备 <b>{{plan.totals.buy}}</b></div>
      <div>沿用 <b>{{plan.totals.reuse}}</b></div><div>取出 <b>{{plan.totals.remove}}</b></div>
     </div>
    </div>
    <div v-if="plan.prior" class="seriesNote">已备齐 {{plan.prior}} · {{plan.priorConfig}}。<span v-if="plan.totals.remove">组装前先取出旧件。</span>沿用数包含自备物资。</div>
    <details v-if="data.warnings?.length" class="seriesWarn"><summary>印前建议 · {{data.warnings.length}}</summary><div v-for="w in data.warnings" :key="w">{{w}}</div></details>
    <div class="seriesHead"><h3>印制文件 · {{plan.lots.length}} 批</h3><small>A4 原尺寸 · {{plan.press}}</small></div>
    <div class="seriesTools" v-if="plan.lots.length">
     <select v-model="batch" aria-label="打印批次"><option v-for="(lot,i) in plan.lots" :value="i" :key="i">{{i+1}} · {{lot.label}}</option></select>
     <button @click="send('pdf')">本批 PDF</button>
    </div>
    <small>ZIP 含制作清单、JSON 明细和全部批次 PDF。未附可编辑源稿、个人库存或试玩历史。</small>
    <div class="seriesTools">
     <input type="search" v-model="query" aria-label="查找交付配件" placeholder="搜索名称、规格或操作">
     <select v-model="filter" aria-label="筛选交付配件"><option value="">全部配件</option><option value="needed">仅需处理</option>
      <option v-for="(label,k) in kindLabels" :value="k" :key="k">{{label}}</option>
     </select>
    </div>
    <div class="sdTable">
     <div class="sdLine sdLabels"><span>配件与操作</span><span>已有</span><span>需要</span><span>印 / 备</span><span>取出</span></div>
     <div v-for="r in list.slice((page-1)*12,page*12)" :key="r.key" class="sdLine">
      <div><b>{{r.title}}</b><small>{{kindLabels[r.kind]}} · {{r.status}} · {{r.spec}}</small></div>
      <span>{{r.before}}</span><span>{{r.after}}</span><b :class="{sdMake:r.make}">{{r.make}}</b><b :class="{sdRemove:r.remove}">{{r.remove}}</b>
     </div>
     <p v-if="!list.length">没有符合条件的配件。</p>
    </div>
    <div v-if="pages>1" class="seriesPager"><button @click="page--" :disabled="page<=1">上一页</button>{{page}} / {{pages}}<button @click="page++" :disabled="page>=pages">下一页</button></div>
   </template>
  </div>
 </div>
 <footer class="seriesControl">
  <template v-if="busy"><b role="status">{{busyText}}</b><button @click="cancel=true" :disabled="cancel">停止</button></template>
  <template v-else>
   <span>导出不会确认制作完成。</span>
   <button @click="emit('back')">返回预演</button>
   <button :disabled="!plan" @click="send('md')">导出清单</button>
   <button class="primary" :disabled="!plan" @click="send('zip')">打包交付 ZIP</button>
  </template>
 </footer>
</template>
<style scoped>
.sdJump{display:none}
@media(max-width:790px){
 #app .sdJump{display:block;width:100%;background:#103f3b;color:white;font-size:14px;padding-inline:6px}
}
.sdLine{display:grid;grid-template-columns:minmax(0,1fr) repeat(4,minmax(52px,11%));gap:4px;padding:9px 3px;border-bottom:1px solid var(--line);align-items:center;text-align:right;font-variant-numeric:tabular-nums}
.sdLine>:first-child{text-align:left}
.sdLabels{font-size:13px;color:#44635d;font-weight:600}
.sdMake{color:#08634e}
.sdRemove{color:#964409}
@media(max-width:490px){
 .sdLine{grid-template-columns:repeat(4,minmax(0,1fr));text-align:center}
 .sdLine>:first-child{grid-column:1/-1}
 .sdLabels>:first-child{display:none}
 .sdLabels{background:#f2f6f4}
}
</style>
