<script setup lang="ts">
import {editorContext} from "./editorContext";
import {computed,ref,watch,nextTick,onBeforeUnmount} from "vue";
import {defaults,flips,selectPages,type Press} from "./press";
import {profileView} from "./printVariants";
import {plan,sizeOf,parts,shapes} from "./atlas";
import {output} from "./io";
import type {Draft} from "./model";
const props=defineProps<{d:Draft}>();
const settings=computed(()=>props.d.press??defaults());
const opening=ref(-1);
const x=ref<number|string>(0),y=ref<number|string>(0);
const active=computed(()=>settings.value.offset?.flip===settings.value.flip ? settings.value.offset:undefined);
watch(active,o=>{x.value=o?.x??0;y.value=o?.y??0},{immediate:true});
const allowed=computed(()=>[x.value,y.value].every(n=>typeof n==="number" && Number.isFinite(n)&& Math.abs(n)<=3));
function apply(reset=false){
  const flip=settings.value.flip;
  if(flip==="single"||(!reset&&!allowed.value))return;
  const spec={...settings.value};
  if(reset)delete spec.offset;
  else spec.offset={flip,x:Number(x.value),y:Number(y.value)};
  props.d.press=spec;
  msg.value=reset?"已恢复原始位置。":"已保存到本稿。请再印校准页复核。";
}
function change(e:Event){
  props.d.press={...settings.value,flip:(e.target as HTMLSelectElement).value as Press["flip"]};
  msg.value="";
}
const saved=editorContext(props.d).proof;
const panel=ref<HTMLDetailsElement>(),pageField=ref<HTMLInputElement>();
const busy=ref(false),msg=ref(""),part=ref(saved?.part??""),board=ref(saved?.board??""),range=ref(saved?.range??"1");
onBeforeUnmount(()=>{
  editorContext(props.d).proof={open:!!panel.value?.open,part:part.value,board:map.value?.id??"",range:range.value};
});
const boards=computed(()=>plan(props.d).boards);
const map=computed(()=>boards.value.find(b=>b.id===board.value)??boards.value[0]);
const piece=computed(()=>props.d.atlas?.tiles.find(t=>t.id===part.value)??props.d.atlas?.tiles[0]);
const dims=computed(()=>piece.value && sizeOf(props.d.atlas,piece.value));
watch(()=>map.value?.id,()=>range.value="1",{flush:"sync"});
function showPage(id:string,n:number){
  board.value=id;
  range.value=String(n);
  if(panel.value)panel.value.open=true;
  nextTick(()=>{
    pageField.value?.focus({preventScroll:true});
    pageField.value?.scrollIntoView({block:"center"});
  });
}
defineExpose({showPage});
function togglePage(index:number){
 const set=new Set(pages.value);
 if(set.has(index))set.delete(index);else set.add(index);
 range.value=[...set].sort((a,b)=>a-b).map(i=>i+1).join(",");
}
const pages=computed(()=>{
  try{return map.value?selectPages(range.value,map.value.pages.length):[]}
  catch{return []}
});
const names={proof:"卡牌首张试印",calibration:"校准",part:"单件试印",map:"版图选页"};
async function print(kind:keyof typeof names){
  if(busy.value)return;
  busy.value=true;msg.value="";
  try{
    const source=JSON.parse(JSON.stringify(props.d)) as Draft;
    const d=source.setup?.profiles[opening.value]?profileView(source,opening.value):source;
    const id=kind==="map"?map.value?.id:piece.value?.id;
    const input=range.value;
    const pdf=await import("./print");
    const data=await (kind==="map"?pdf.boardProof(d,id!,input):
      kind==="part"?pdf.partProof(d,id!):
      kind==="proof"?pdf.sheet(d,false,true):pdf.calibration(d.press??defaults()));
    const profile=kind!=="calibration"&&opening.value>=0?d.setup?.profiles[opening.value]:undefined;
    if(await output(d.title+"-"+names[kind]+(profile?"-"+profile.name:""),"pdf",data))msg.value="已提交 PDF 导出，制作数量和批次未改变。";
  }catch(e){msg.value=e instanceof Error?e.message:String(e)}
  finally{busy.value=false}
}
</script>
<template>
<details class="studioBox proofs" id="kitProof" ref="panel" :open="saved?.open" tabindex="-1">
  <summary>试印与校准 · 单件与版图补页</summary>
  <small>按 A4 实际大小（100%）打印。以下输出用于试样或补页，不记入制作批次。</small>
  <label v-if="d.setup&&d.setup.profiles.length>1">试印开局
    <select v-model.number="opening" :disabled="busy">
      <option :value="-1">沿用当前制作范围</option>
      <option v-for="(profile,i) in d.setup.profiles" :key="i" :value="i">{{profile.name}} · {{profile.players}} 人</option>
    </select>
    <small>多人数组合中，单件与补页默认使用当前开局的印面。选择方案只影响本次试印。</small>
  </label>
  <fieldset :disabled="busy">
    <legend>检查尺寸和双面对位</legend>
    <label>卡牌翻边方式<select :value="settings.flip" @change="change">
      <option v-for="(name,k) in flips" :key="k" :value="k">{{name}}</option>
    </select></label>
    <p>用尺量校准页的方框，宽高都应为 100 mm。尺寸不符时先关闭打印机的页面缩放。</p>
    <button data-studio="导出校准页" @click="print('calibration')">导出校准页 PDF</button>
    <template v-if="settings.flip!=='single'">
      <p>先用无修正校准页，正面朝自己透光看。读取背面圆心相对十字的偏差，每格 1 mm。向右、向下填正数，向左、向上填负数。四角偏差不同请先检查走纸。</p>
      <div class="pair">
        <label>水平偏差 mm<input v-model.number="x" type="number" min="-3" max="3" step="0.1"/></label>
        <label>垂直偏差 mm<input v-model.number="y" type="number" min="-3" max="3" step="0.1"/></label>
      </div>
      <small v-if="!allowed">每个方向可输入 −3 至 3 mm。</small>
      <button :disabled="!allowed" @click="apply()">应用背面修正</button>
      <button :disabled="!settings.offset" @click="apply(true)">清除修正</button>
      <p v-if="active">本稿 {{flips[active.flip]}} · 已按水平 {{active.x}}、垂直 {{active.y}} mm 修正。校准页也会使用修正。重新测量原始偏差请先清除。</p>
      <p v-else-if="settings.offset">当前翻边方向未启用修正。应用将替换另一方向的记录。</p>
    </template>
    <button v-if="d.items.some(p=>p.kind==='card')" data-studio="试印首张卡纸" @click="print('proof')">试印首张卡纸 PDF</button>
  </fieldset>
  <fieldset v-if="piece" :disabled="busy">
    <legend>试做一件配件</legend>
    <select aria-label="试印配件" :value="piece.id" @change="part=($event.target as HTMLSelectElement).value">
      <option v-for="t in d.atlas?.tiles" :key="t.id" :value="t.id">{{t.title}} · {{t.part?parts[t.part]:shapes[t.shape]}}</option>
    </select>
    <p v-if="dims">外框 {{+dims.w.toFixed(2)}} × {{+dims.h.toFixed(2)}} mm · 先验证裁切、折叠和格位适配。</p>
    <button data-studio="单件试印" @click="print('part')">单件试印 PDF</button>
  </fieldset>
  <fieldset v-if="map" :disabled="busy">
    <legend>按原页码补打版图</legend>
    <select aria-label="补页版图" :value="map.id" @change="board=($event.target as HTMLSelectElement).value">
      <option v-for="b in boards" :key="b.id" :value="b.id">{{b.shape==='free'?'自由':shapes[b.shape]}}版图 · {{b.pages.length}} 页</option>
    </select>
    <div class="pagePicker" :style="{gridTemplateColumns:'repeat('+map.pages[0].nx+',minmax(44px,1fr))'}">
      <button v-for="(p,i) in map.pages" :key="i" :aria-label="'补打第 '+(i+1)+' 页'" :aria-pressed="pages.includes(i)" @click="togglePage(i)">{{pages.includes(i)?"✓ ":""}}{{i+1}}</button>
    </div>
    <label>补打页码<input ref="pageField" v-model="range" maxlength="512" placeholder="例如 1,3-4"/></label>
    <p>{{pages.length?"将按原序输出 "+pages.length+" 页，每页一份。":"请输入 1 至 "+map.pages.length+" 之间的页码或范围。"}}</p>
    <button data-studio="导出版图选页" :disabled="!pages.length" @click="print('map')">导出所选版图页 PDF</button>
  </fieldset>
  <p role="status" aria-live="polite">{{busy?"正在生成试样…":msg}}</p>
</details>
</template>
<style scoped>
.pagePicker{display:grid;gap:5px;margin:12px 0;max-width:480px;overflow:auto}
.pagePicker button{min-height:44px;white-space:nowrap;padding:4px}
.pagePicker button[aria-pressed=false]{background:white;color:#174b40;border:1px solid #b9d2ca}
.pagePicker button[aria-pressed=true]{background:#166653;color:white}
.proofs{margin-block:12px;overflow-wrap:anywhere}
fieldset{border:1px solid #c8dcd3;border-radius:12px;min-width:0;margin:14px 0 0;padding:12px}
legend{color:#116552;font-weight:650}
button{margin:4px 5px 4px 0}
select,input{max-width:100%;width:100%}
.pair{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(136px,100%),1fr));gap:10px}
small{display:block;line-height:1.6}
p[role=status]{color:#0b6154;font-weight:600}
</style>
