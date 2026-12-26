<script setup lang="ts">
import { documentLabel } from "./documentIdentity";
import {computed, defineAsyncComponent, onMounted, nextTick, ref, shallowRef, watch} from "vue";
import type {Draft} from "./model";
import { roles180, maxFamilyBytes, type MemberKind } from "./familyTag";
import { newFamily, branch, member, members, layer, withDependencies, readBundle, familyBundle,
  harborFamily, type Game } from "./family";
import { emptySelection, materialize, preview, notes, reopen, baseChanged } from "./familyPreview";
import { output, saveGroup, flushWrites } from "./io";
import FamilyReview from "./FamilyReview.vue";

import "./familyWorkspace.css";
const FamilyUpdate=defineAsyncComponent(()=>import("./FamilyUpdate.vue"));
const FamilyEvolve=defineAsyncComponent(()=>import("./FamilyEvolve.vue"));
const FamilyDispatch=defineAsyncComponent(()=>import("./FamilyDispatch.vue"));
const areas={desk:"组合预演",updates:"资产更新",edit:"版本演进",send:"制作交付"} as const;
const area=ref<keyof typeof areas>("desk");
const props=defineProps<{docs:Draft[];current?:Draft;file?:File}>();
const emit=defineEmits<{close:[];added:[Draft[]];open:[Draft];checkpoint:[];focus:[Game];applied:[]}>();
const dialog=ref<HTMLDialogElement>(), body=ref<HTMLElement>(), picker=ref<HTMLInputElement>(), review=ref<HTMLElement>();
const mode=ref<"start"|"desk"|"member"|"package"|"save">("start");
const busy=ref(false),status=ref(""),error=ref("");
const pending=shallowRef<Game[]>([]),sample=ref(false);
const all=computed(()=>props.current?[props.current,...props.docs.filter(d=>d.id!==props.current!.id)]:props.docs);
const roots=computed(()=>all.value.filter(member).filter(d=>d.family.kind==="base"));
const group=ref(props.current?.family?.group??"");
const base=computed(()=>roots.value.find(d=>d.family.group===group.value));
const games=computed(()=>members(all.value,group.value));
const layers=computed(()=>games.value.filter(layer));
const mixes=computed(()=>games.value.filter(d=>d.family.kind==="mix"));
const sourceId=ref(props.current?.id??all.value[0]?.id??"");
const source=computed(()=>all.value.find(d=>d.id===sourceId.value));
const familyName=ref(""),edition=ref("1.0");
const orphan=computed(()=>props.current?.family&&!roots.value.some(g=>g.family.group===props.current?.family?.group));
const chosen=ref(emptySelection()),recipe=ref(""),title=ref("");
const kind=ref<MemberKind>("expansion"),from=ref(""),requires=ref<string[]>([]),excludes=ref<string[]>([]);
const editing=ref(false);
const explanations={
 expansion:"与基础游戏一起使用，默认从锁定版复制。修改内容会在预演里变成扩展差异。",
 standalone:"可以直接打开试玩，也可和基础版、其他扩展一起试装。",
 promo:"适合特典卡、小配件或微扩展。可指定必须搭配的扩展。",
 series:"继承设计与配件后独立创作。组合时可以只取需要的改动。",
};
const names=computed(()=>new Map(layers.value.map(d=>[d.family.key,d.title])));
const count=computed(()=>chosen.value.selected.length);
const autoTitle=computed(()=>[...layers.value.filter(d=>chosen.value.selected.includes(d.family.key)).map(d=>d.title),...(chosen.value.current?["基础版新改动"]:[])].join(" ＋ ")||"仅基础版");
const canReuse=computed(()=>withDependencies(layers.value,chosen.value.selected).length>count.value);
const upgraded=computed(()=>{try{return !!base.value&&baseChanged(base.value)}catch{return false}});
const summary=computed(()=>{
  if(!base.value||!["desk","save"].includes(mode.value)||!["desk","send"].includes(area.value))return {};
  try{return {result:preview(base.value,games.value,chosen.value)}}
  catch(e){return {error:message(e)}}
});
const report=computed(()=>summary.value.result);
const valid=computed(()=>report.value?.count===0);
const pendingCount=computed(()=>report.value?.count??0);
const selectable=computed(()=>layers.value.filter(d=>!editing.value||d.id!==props.current?.id));

function message(e:unknown){return e instanceof Error?e.message:String(e)}
function reset(){status.value="";error.value=""}
function top(){nextTick(()=>{body.value?.scrollTo(0,0)})}
function page(value:typeof mode.value){reset();mode.value=value;top()}
function close(){if(!busy.value)emit("close")}
async function perform(job:()=>Promise<void>){
  if(busy.value)return;
  reset();busy.value=true;
  try{await job()}catch(e){error.value=message(e)}finally{busy.value=false}
}
function switchArea(value:keyof typeof areas){
  if(busy.value||area.value===value)return;
  reset();area.value=value;top();
}
function applyUpdate(next:Game){
  const current=props.current;
  if(!current||current.id!==next.id)throw Error("目标作品已变化，请重新打开。");
  emit("checkpoint");
  for(const k of Object.keys(current))if(!Object.hasOwn(next,k))Reflect.deleteProperty(current,k);
  Object.assign(current,next);
  emit("checkpoint");
  emit("applied");
  reset();chosen.value.choices={};recipe.value="";
  status.value="已更新「"+current.title+"」。关闭后可在工作台撤销。";
  top();
}
function saveEdition(create:()=>Promise<Game[]>){
  perform(async()=>{
    const results=await create();
    await add(results);
    selectFamily(results[0]);
    status.value="已另存 "+results[0].family.edition+" · "+results.length+" 份稿件。旧版和组合稿保留在「全部家族」。";
  });
}
function selectFamily(g:Game){
  area.value="desk";
  group.value=g.family.group;
  chosen.value=emptySelection();recipe.value="";page("desk");
}
function start(){
  area.value="desk";pending.value=[];page("start");
  familyName.value=source.value?.title.slice(0,96)??"";
}
function loadSample(){
  sample.value=true;pending.value=harborFamily();page("package");
}
function load(file?:File){
  if(!file)return;
  perform(async()=>{
    if(file.size>maxFamilyBytes)throw Error("家族包超过 64 MB，请改用整库备份。");
    pending.value=readBundle(await file.text());
    sample.value=false;page("package");
  });
}
function pick(e:Event){const input=e.target as HTMLInputElement;load(input.files?.[0]);input.value=""}
async function add(ds:Game[]){
  if(ds.some(d=>all.value.some(v=>d.id===v.id)))throw Error("作品标识冲突，请重试。");
  await flushWrites();
  await saveGroup(ds);
  emit("added",ds);
  await nextTick();
}
function accept(){
  perform(async()=>{
    const ds=pending.value;
    await add(ds);pending.value=[];
    selectFamily(ds[0]);
    if(sample.value){
      chosen.value.selected=ds.slice(1,3).map(d=>d.family.key);
      status.value="风暴季和自由港都改了进货价格。请为这套组合选一个价格。";
    }else status.value="已另存 "+ds.length+" 份独立草稿。";
  });
}
function createBase(){
  perform(async()=>{
    if(!source.value)throw Error("请选一份已有作品。");
    const d=newFamily(source.value,familyName.value,edition.value);
    await add([d]);selectFamily(d);
    status.value="基础版已锁定。新建扩展后，可以用熟悉的编辑器继续设计。";
  });
}
function editMember(edit=false){
  editing.value=edit;
  const current=props.current;
  const t=edit?current?.family:undefined;
  title.value=edit?current!.title:"";
  kind.value=t?t.kind as MemberKind:"expansion";
  from.value="";
  requires.value=t?.requires.slice()??[];excludes.value=t?.excludes.slice()??[];
  page("member");
}
function link(k:string,value:string){
  requires.value=requires.value.filter(v=>v!==k);excludes.value=excludes.value.filter(v=>v!==k);
  if(value==="need")requires.value.push(k);
  if(value==="omit")excludes.value.push(k);
}
function saveMember(){
  perform(async()=>{
    if(!base.value)return;
    if(editing.value){
      const current=props.current;
      if(!current?.family||!member(current)||!layer(current))throw Error("当前成员已变化，请重新打开。");
      const tag={...current.family,kind:kind.value,requires:[...requires.value],excludes:[...excludes.value]};
      if(tag.requires.length>64||tag.excludes.length>64)throw Error("每类关系最多 64 项。");
      emit("checkpoint");current.family=tag;emit("checkpoint");page("desk");clearChoices();
      status.value="本稿关系已更新，可以撤销。";
      return;
    }
    const parent=games.value.find(d=>d.id===from.value);
    const d=branch(base.value,title.value,kind.value,requires.value,excludes.value,parent);
    await add([d]);
    emit("open",d);
  });
}
function clearChoices(){
  reset();chosen.value.choices={};recipe.value="";
}
function toggle(key:string){
  clearChoices();
  const ids=chosen.value.selected;
  chosen.value.selected=ids.includes(key)?ids.filter(k=>k!==key):[...ids,key];
}
function choose(key:string,id:string){
  reset();
  const next={...chosen.value.choices};
  if(id)next[key]=id;
  else delete next[key];
  chosen.value.choices=next;
}
function onlyBase(){
  clearChoices();chosen.value=emptySelection();top();
}
function restore(d?:Game){
  if(!d||!base.value){onlyBase();return}
  perform(async()=>{
    const {selection,live,missing}=await reopen(base.value!,games.value,d);
    recipe.value=d.id;chosen.value=selection;
    if(missing)error.value="原组合缺少成员，仍可打开已存稿件。切回基础版后可重新选择。";
    else status.value=live?"已复现这份组合当时的选择。":"来源内容已变化，旧选择已暂停。请重新核对差异，已存稿件不变。";
    top();
  });
}
function beginSave(){
  title.value=(base.value!.family.name+" · "+autoTitle.value).slice(0,180);
  page("save");
}
function saveCopy(){
  perform(async()=>{
    if(!base.value||!valid.value)return;
    const d=await materialize(base.value,games.value,chosen.value,title.value);
    await add([d]);emit("open",d);
  });
}
function download(bundle:boolean){
  perform(async()=>{
    const b=base.value!;
    const file=b.family.name+(bundle?"-游戏家族":"-组合预演");
    const raw=bundle?familyBundle(b,games.value):notes(b,games.value,chosen.value);
    if(await output(file,bundle?"json":"md",raw)) status.value=bundle?"已发起家族包导出。":"已发起预演报告导出。";
  });
}
function jump(){
  nextTick(()=>review.value?.scrollIntoView({block:"start"}));
}
watch(sourceId,()=>{familyName.value=source.value?.title.slice(0,96)??""});
onMounted(()=>{
  dialog.value?.showModal();
  if(props.file){start();load(props.file);return}
  if(!base.value){start();return}
  page("desk");
  const current=props.current;
  if(current&&member(current)){
    if(layer(current))chosen.value.selected=[current.family.key];
    else if(current.family.kind==="mix")restore(current);
  }
});
</script>
<template>
<dialog class="familyDesk" :class="{fdCompact:mode!=='desk'}" ref="dialog" aria-label="游戏家族" @cancel.prevent="close">
 <header class="fdHead">
  <button class="fdBack" v-if="mode==='desk'" :disabled="busy" @click="start">‹ 全部家族</button>
  <h2>{{mode==='desk'?base?.family.name:mode==='save'?'另存组合稿':mode==='member'?(editing?'调整成员关系':'新建成员'):mode==='package'?'导入家族包':'游戏家族'}}<span v-if="mode==='desk'" class="fdVersion">{{base?.family.edition}}</span></h2>
  <div v-if="mode==='desk'" class="fdNav" role="group" aria-label="家族工作区">
    <button v-for="(name,id) in areas" :key="id" :aria-pressed="area===id" :disabled="busy" @click="switchArea(id)">{{name}}</button>
  </div>
  <button :disabled="busy" aria-label="关闭游戏家族" @click="close">×</button>
 </header>
 <div v-if="error || status" class="fdAlert" :class="{fdBad:error}" :role="error?'alert':'status'">{{error||status}}</div>
 <KeepAlive v-if="base" :key="group">
 <FamilyUpdate v-if="mode==='desk'&&base&&area==='updates'" :base="base" :games="games" :current="current" :busy="busy"
   @apply="applyUpdate" @focus="d=>emit('focus',d)" @back="switchArea('desk')" @clear="reset" />
 <FamilyEvolve v-else-if="mode==='desk'&&base&&area==='edit'" :base="base" :games="games" :roots="roots" :busy="busy"
   @save="saveEdition" @open="d=>emit('open',d)" @select="selectFamily" @clear="reset"/>
 </KeepAlive>
 <FamilyDispatch v-if="mode==='desk'&&base&&area==='send'" :base="base" :games="games" :all="all" :selection="chosen" :preview="report" :recipe="recipe"
   :busy="busy" :preview-title="autoTitle" @back="switchArea('desk')" @export="perform" @done="s=>status=s" @clear="reset"/>
 <template v-else-if="mode!=='desk'||area==='desk'">
 <div class="fdBody" :class="{fdPreview:mode==='desk'}" ref="body" :inert="busy">
  <div class="fdForm" v-if="mode==='start'">
   <p v-if="orphan" class="fdAlert fdBad">本机缺少这份作品对应的基础版。{{current?.family?.kind==='standalone'||current?.family?.kind==='series'?'仍可独立使用。':'此稿保留了设计内容。'}}要继续组合，请导入完整家族包。</p>
   <template v-if="roots.length">
    <h3>打开家族</h3>
    <div class="fdList">
     <button v-for="r in roots" :key="r.id" @click="selectFamily(r)">
      <strong>{{r.family.name}}</strong><small>基础版 {{r.family.edition}} · {{members(all,r.family.group).length}} 份作品 · {{new Date(r.date).toLocaleDateString()}}</small>
     </button>
    </div>
   </template>
   <div class="fdHero">
    <h3>把扩展放在一起试一试</h3>
    <p>《雾港集市》有两种进货价。选一个，看看开局和印牌数量会怎样变化。</p>
    <button @click="loadSample">试用雾港集市</button>
   </div>
   <template v-if="all.length">
    <h3>从现有作品建立家族</h3>
    <label>基础游戏<select aria-label="基础游戏" v-model="sourceId">
     <option v-for="d in all" :key="d.id" :value="d.id">{{documentLabel(d)}}</option></select></label>
    <div class="fdPair">
     <label>家族名称<input v-model="familyName" maxlength="96"/></label>
     <label>基础版本<input v-model="edition" maxlength="48"/></label>
    </div>
    <small>创建一份新草稿并锁定设计快照。保留规则、配件、版式、机制和策略。外部引用转为副本，试玩记录、个人库存和制作批次留在原稿。</small>
   </template>
   <p v-else>从启动台打开一款自己的桌游，再来建立家族。也可以导入已有的家族包。</p>
   <input hidden type="file" accept=".json" ref="picker" @change="pick"/>
  </div>
  <div class="fdForm" v-else-if="mode==='package'">
    <h3>{{pending[0]?.family.name}} · 基础版 {{pending[0]?.family.edition}}</h3>
    <p>将新增 {{pending.length}} 份草稿。各自可以打开编辑，已有同名作品也会保留。</p>
    <div v-for="d in pending" :key="d.id" class="fdPair fdOne">
     <b>{{d.title}}</b><small>{{roles180[d.family.kind]}}</small>
    </div>
    <p>家族包保留设计、成员关系和组合选择。要保留试玩与制作记录，请使用整库备份。</p>
  </div>
  <div class="fdForm" v-else-if="mode==='member' && base">
   <p>{{base.family.name}} · 锁定基础版 {{base.family.edition}}</p>
   <label v-if="!editing">作品名称<input maxlength="180" v-model="title" placeholder="例如，北境扩展"/></label>
   <label>成员类型<select v-model="kind" aria-label="成员类型">
    <option v-for="(_,id) in explanations" :key="id" :value="id">{{roles180[id]}}</option>
   </select></label>
   <small>{{explanations[kind]}}</small>
   <template v-if="!editing">
    <label>继承自<select v-model="from" aria-label="继承自">
     <option value="">锁定的基础版 · {{base.family.edition}}</option>
     <option v-for="d in games" :key="d.id" :value="d.id">{{d.title}} · 当前稿</option>
    </select></label>
    <small>复制完整设计，之后独立修改。组合时始终与同一份锁定基础版比较。</small>
   </template>
   <template v-if="selectable.length">
    <h3>组合条件</h3>
    <div v-for="g in selectable" class="fdPair fdOne" :key="g.id">
     <span>{{g.title}}</span>
     <select :aria-label="g.title+' 的组合条件'" :value="requires.includes(g.family.key)?'need':excludes.includes(g.family.key)?'omit':''" @change="link(g.family.key,($event.target as HTMLSelectElement).value)">
      <option value="">无限制</option><option value="need">需要同时启用</option><option value="omit">不能同时启用</option>
     </select>
    </div>
   </template>
   <button v-if="editing && [...requires,...excludes].some(k=>!names.has(k))" @click="requires=requires.filter(k=>names.has(k));excludes=excludes.filter(k=>names.has(k))">解除已缺失成员的限制</button>
  </div>
  <div class="fdForm" v-else-if="mode==='save' && base">
    <label>组合稿名称<input maxlength="180" v-model="title"/></label>
    <p>锁定基础版 {{base.family.edition}} · {{autoTitle}}</p>
    <p>采用 {{report?.changes.filter(c=>c.chosen!=='base').length}} 项变更，计划印牌 {{report?.check.after.cards}} 张。</p>
    <p>将设计和本次选择存为新草稿。今后可直接编辑这份组合稿，或用当时的选择重新预演。新稿不继承试玩记录、库存和制作批次。</p>
    <p v-if="report?.check.warnings.length" class="fdAlert fdBad">尚有 {{report.check.warnings.length}} 条建议，请在制作前核对。</p>
  </div>
  <template v-else-if="base && mode==='desk'">
   <div class="fdSide">
    <div class="fdRow"><strong>参与组合</strong><button @click="onlyBase">仅基础版</button></div>
    <div class="fdRoot">
     <b>基础版 {{base.family.edition}}</b>
     <button aria-label="打开基础稿" @click="emit('open',base)">打开</button>
     <small>已锁定 · {{base.family.origin||base.title}}</small>
    </div>
    <button class="fdLive" v-if="upgraded||chosen.current" :aria-pressed="chosen.current" @click="clearChoices();chosen.current=!chosen.current">
     {{chosen.current?'✓ 已带入基础稿新改动':'试装基础稿新改动'}}
    </button>
    <p v-if="!layers.length">新建一份扩展，在编辑器里改价格、规则或配件，再回这里核对差异。</p>
    <div v-for="g in layers" :key="g.id" class="fdMember" :class="{fdOn:chosen.selected.includes(g.family.key)}">
     <button :aria-label="'启用 '+g.title" :aria-pressed="chosen.selected.includes(g.family.key)" @click="toggle(g.family.key)">
      <span class="fdTick" aria-hidden="true">{{chosen.selected.includes(g.family.key)?'✓':''}}</span>
      <span><b>{{g.title||'未命名'}}</b><small>{{roles180[g.family.kind]}}{{g.family.requires.length?' · 有依赖':''}}{{g.family.excludes.length?' · 有互斥':''}}</small></span>
     </button>
     <button :aria-label="'编辑 '+g.title" @click="emit('open',g)">编辑</button>
    </div>
    <button v-if="canReuse" class="fdLive" @click="clearChoices();chosen.selected=withDependencies(layers,chosen.selected)">补齐所需成员</button>
    <div class="fdOps">
      <button :disabled="games.length>=128" @click="editMember()">＋ 新建成员</button>
      <button v-if="current&&member(current)&&current.family.group===group&&layer(current)" @click="editMember(true)">调整本稿关系</button>
    </div>
    <label v-if="mixes.length" class="fdRecipes">已存组合
     <select :value="recipe" aria-label="复现已存组合" @change="restore(mixes.find(d=>d.id===($event.target as HTMLSelectElement).value))">
      <option value="">选择组合重新预演</option>
      <option v-for="d in mixes" :key="d.id" :value="d.id">{{d.title}}</option>
     </select>
    </label>
    <button v-if="recipe" @click="emit('open',mixes.find(d=>d.id===recipe)!)">打开已存稿件</button>
   </div>
   <div ref="review" class="fdDetail">
    <div v-if="summary.error" role="alert" class="fdAlert fdBad">{{summary.error}}</div>
    <template v-else-if="report">
     <div class="fdBanner">
      <div><h3>组合预演</h3><small>{{count}} 个成员 · {{report.changes.length}} 项变更 · 原稿不变</small></div>
      <b>{{pendingCount?pendingCount+' 项待处理':'可以另存'}}</b>
     </div>
     <p v-if="!count&&!chosen.current">这是锁定时的基础设计。选中成员预览变化，或单独另存一份基础稿。</p>
     <FamilyReview :title="base.family.name" :changes="report.changes" :conflicts="report.conflicts" :issues="report.issues" :check="report.check" @choose="choose"/>
    </template>
   </div>
  </template>
 </div>
 <footer class="fdFoot">
  <template v-if="mode==='start'">
   <button :disabled="busy" @click="picker?.click()">导入家族包</button>
   <button class="primary" v-if="source" :disabled="busy||!familyName.trim()||!edition.trim()" @click="createBase">建立家族副本</button>
  </template>
  <template v-else-if="mode==='package'">
   <button :disabled="busy" @click="start">取消</button>
   <button class="primary" :disabled="busy" @click="accept">导入 {{pending.length}} 份草稿</button>
  </template>
  <template v-else-if="mode==='member'">
   <button :disabled="busy" @click="page('desk')">返回</button>
   <button class="primary" :disabled="busy||!title.trim()&&!editing" @click="saveMember">{{editing?'保存关系':'创建并编辑'}}</button>
  </template>
  <template v-else-if="mode==='save'">
   <button :disabled="busy" @click="page('desk')">返回预演</button>
   <button class="primary" :disabled="busy||!title.trim()||!valid" @click="saveCopy">保存并打开</button>
  </template>
  <template v-else>
   <button :disabled="busy" @click="download(true)">导出家族包</button>
   <button :disabled="busy||!report" @click="download(false)">导出报告</button>
   <button class="primary" v-if="!valid" :disabled="busy" @click="jump">{{pendingCount?'处理 '+pendingCount+' 项':'核对问题'}}</button>
   <button class="primary" :disabled="busy" v-else @click="beginSave">另存组合稿</button>
  </template>
 </footer>
 </template>
</dialog>
</template>
<style scoped>
#app .familyDesk{width:min(1080px,96vw);height:min(790px,93dvh);max-height:96dvh;max-width:98vw;overflow:hidden;border:1px solid var(--line);padding:0;background:#fff;color:var(--ink);font-size:14px;line-height:1.55;border-radius:16px;box-shadow:0 18px 70px #06272433;overflow-wrap:anywhere}
#app .familyDesk[open]{display:flex;flex-direction:column}
.familyDesk::backdrop{background:#133d3966}
#app .familyDesk :is(button,summary,select,input){min-height:44px!important;max-width:100%;min-width:0;white-space:normal;overflow-wrap:anywhere}
.familyDesk :is(h2,h3){margin:0;font-size:18px;line-height:1.45}
.familyDesk :is(p,small){color:#455e59;line-height:1.6;margin:6px 0}
.familyDesk small{display:block;font-size:13px}
.fdHead,.fdFoot,.fdRow,.fdOps,.fdBanner {display:flex;flex-wrap:wrap;align-items:center;gap:8px}
#app .fdHead,.fdFoot{background:white;padding:10px 20px;flex:none;position:static;border:0}
#app .fdHead{border-bottom:1px solid var(--line);flex-wrap:nowrap;height:auto}
.fdHead h2{flex:1;min-width:0;max-height:3em;overflow:auto}
#app .fdHead>button:last-child{display:grid;place-items:center;font-size:21px;min-width:44px;padding:0}
#app .familyDesk.fdCompact{width:min(660px,96vw);height:fit-content;max-height:92dvh}
#app .fdCompact .fdBody{flex:0 1 auto}
.fdList small{font-weight:400}
#app .fdBody .fdForm label{font-size:14px}
.fdFoot{border-top:1px solid var(--line);justify-content:flex-end}
.fdRow,.fdBanner{justify-content:space-between}
.fdAlert{background:#e1f1e9;color:#124f41;padding:9px 18px;overflow:auto;max-height:16dvh;flex:none}
.fdBad{color:#863d0f;background:#fff2de}
.fdBody{min-height:0;flex:1;overflow:auto;overscroll-behavior:contain}
.fdForm{max-width:640px;padding:22px;margin:auto}
.fdForm h3{margin:12px 0 8px}
#app .familyDesk :is(.fdForm,.fdSide) label{display:grid;gap:4px;min-width:0;margin:12px 0}
#app .familyDesk :is(.fdForm,.fdSide) :is(input,select){width:100%;min-width:0}
.fdList{display:grid;gap:6px;max-height:220px;overflow:auto}
.fdList button{text-align:left;display:flex;flex-wrap:wrap;align-items:center;gap:2px 10px;justify-content:space-between}
.fdHero,.fdBanner{border-radius:12px;color:white;background:#103f3b;padding:16px 18px}
.fdHero{margin:0 0 16px}.fdList+.fdHero{margin-top:16px}
#app .familyDesk :is(.fdHero,.fdBanner) :is(h3,small,p){color:inherit;margin:0}
#app .fdHero p{margin:8px 0}
#app .fdHero button{background:#ffedc1;color:#183c38;border:0;margin-top:10px}
.fdBanner b{color:#ffedc1}
.fdPair{display:grid;grid-template-columns:1fr minmax(130px,32%);gap:12px;align-items:center;min-width:0}
.fdOne{padding:8px 0;border-bottom:1px solid var(--line)}
.fdPreview{display:grid;grid-template-columns:286px minmax(0,1fr);overflow:hidden}
.fdSide,.fdDetail{min-height:0;overflow:auto;padding:16px 20px;overscroll-behavior:contain}
.fdSide{background:#f4f8f6;border-right:1px solid var(--line);padding:12px}
.fdVersion{font-size:13px;margin-left:8px;color:#46685e;font-weight:500}
.fdSide .fdRow{padding:0 3px 8px}
.fdRow strong{font-size:16px}
.fdRoot,.fdMember{display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:center;background:white;border:1px solid var(--line);border-radius:10px;margin-bottom:7px}
.fdRoot{padding:2px 6px 6px 12px}
.fdRoot small{grid-column:1/-1;margin:0}
#app .fdMember button,#app .fdRoot button{border:none;box-shadow:none;background:none;padding:7px 9px;border-radius:9px;line-height:1.45}
#app .fdMember button:first-child{display:grid;grid-template-columns:19px minmax(0,1fr);align-items:center;gap:8px;text-align:left}
#app .fdMember button:last-child,#app .fdRoot button{color:#0f634f;min-width:46px}
.fdMember small{margin:0}
.fdTick{display:grid;place-items:center;height:19px;border:1px solid #6c8880;border-radius:5px;font-weight:bold}
.fdOn{border-color:#32836d;background:#e5f4ec}
.fdOn .fdTick{background:#146451;color:white;border-color:#146451}
#app .fdMember button:hover,#app .fdRoot button:hover{background:#d6eae2}
.fdLive{width:100%;margin:2px 0 9px}
#app .fdLive[aria-pressed=true]{background:#d6f2e4;color:#124b41}
.fdOps button{flex:auto}
.fdOps{margin-top:10px}
#app .fdNav{display:flex;background:#eff4f2;border-radius:10px;padding:3px;gap:2px}
#app .fdNav button{justify-content:center;text-align:center;display:flex;align-items:center;background:transparent;color:#35554d;border:0;box-shadow:none;padding:6px 13px;line-height:1.25;font-weight:500}
#app .fdNav button[aria-pressed=true]{background:#125849;color:white;font-weight:650}
#app .fdNav button:hover:not([aria-pressed=true]){background:#deece5}
@media(max-width:890px){
 #app .fdHead:has(.fdNav){flex-wrap:wrap;padding:6px 10px;gap:4px}
 #app .fdNav{width:100%;order:2;display:grid;grid-template-columns:repeat(4,minmax(0,1fr))}
 #app .fdNav button{font-size:13px;padding:4px 1px}
}
@media(max-width:790px){
 .fdPreview{display:block;overflow:auto}
 .fdSide,.fdDetail{overflow:visible;padding:12px;border:none}
 #app .fdHead,.fdFoot{padding:7px 10px;gap:5px}
 .fdForm{padding:12px 14px}
 .fdHero{margin-top:2px}
 .fdHead h2{font-size:16px}
 .fdFoot button{flex:auto;padding:6px}
 .fdBanner{padding:12px}
 .fdAlert{padding:8px 12px}
}
@media(max-width:430px){
 #app .familyDesk{width:98vw;height:96dvh}
 .fdPair:not(.fdOne){grid-template-columns:1fr;gap:0}
 #app .fdFoot button{font-size:13px;padding-inline:5px}
}
</style>
