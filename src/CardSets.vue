<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch, nextTick } from "vue";
import { create, piece, resolved, type Draft, type Piece } from "./model";
import FacePreview from "./FacePreview.vue";
import { initial as createSetup } from "./setup";
import { pileName } from "./engine";
import { output } from "./io";
import type { Entry } from "./asset";
import { collectSet, packSet, unpackSet, previewSet, commitSet, detachSet, type SetEntry, type SetPlan, type SetLayer, type SetOptions } from "./cardSet";
import { membership, snapshotOf, prepareIncoming, publishEntry, revertSet, type SavedSet } from "./setLibrary";
import { flips } from "./press";

const props=defineProps<{
  d:Draft; docs:Draft[]; origin?:Piece; selection?:string[]; blank?:boolean; file?:File;
  entries:Entry[]; store:(next:Entry[])=>Promise<void>; check:()=>Promise<void>;
}>();
const emit=defineEmits<{done:[p:Piece,message:string]; checkpoint:[]; top:[];read:[]}>();
const state=ref<"list"|"collect"|"publish"|"confirm"|"remove"|"detach">("list");
const busy=ref(false), error=ref(""), message=ref("");
const collection=computed(()=>props.entries.filter((r):r is SavedSet=>!!r.set));
const cards=computed(()=>props.d.items.filter(p=>p.kind==="card"));
const piles=computed(()=>Array.from(new Set(cards.value.map(pileName))));
const picked=computed(()=>{
  const ids=new Set(props.selection);
  return cards.value.filter(p=>ids.has(p.id));
});
const scope=ref(picked.value.length?"picked":props.origin?"pile":"all");
const pile=ref(props.origin?pileName(props.origin):piles.value[0]);
const source=computed(()=>scope.value==="picked"?picked.value:scope.value==="pile"?
  cards.value.filter(p=>pileName(p)===pile.value):cards.value);
const scopeName=computed(()=>scope.value==="pile"?pile.value:scope.value==="all"?props.d.title:"所选卡牌");
const localLinks=computed(()=>{
  const map=new Map<string,Piece[]>();
  for(const p of cards.value){
    if(!p.setLink)continue;
    const id=p.setLink.id;
    if(!map.has(id))map.set(id,[]);
    map.get(id)!.push(p);
  }
  return map;
});
const rootIds=computed(()=>new Set(collection.value.map(e=>e.set.id)));
const missing=computed(()=>Array.from(localLinks.value.entries()).filter(([id])=>!rootIds.value.has(id)));
const initial=props.origin?.setLink?.id ?? collection.value.find(r=>
  r.set.source.doc===props.d.id && r.set.cards.some(c=>c.item===props.origin?.id))?.set.id;
const chosen=ref(initial??""),query=ref("");
const list=computed(()=>{
  const q=query.value.toLowerCase().trim();
  return q?collection.value.filter(r=>(r.name+" "+r.set.source.title).toLowerCase().includes(q)):collection.value;
});
const active=computed(()=>list.value.find(r=>r.set.id===chosen.value)??list.value[0]);
const sampleIndex=ref(0);
const sampleBack=ref(false), sampleOpen=ref(false);
// One read-only face at a time, even for large decks. Never read the destination's variables.
const sample=computed(()=>{
  const group=active.value;
  const card=group?.set.cards[sampleIndex.value];
  if(!group||!card)return;
  const d=create(1);
  d.variables=group.set.variables;
  d.media=group.media;
  d.price=card.data.price;
  if(group.set.players){
    d.setup=createSetup(group.set.coins);
    d.setup.profiles[d.setup.selected].players=group.set.players;
  }
  const p={...piece(card.data.title,"card"),...card.data};
  if(sampleBack.value && p.back)p.layout=p.back;
  return {d,p};
});
const linked=computed(()=>localLinks.value.get(active.value?.set.id)??[]);
const draftOwner=computed(()=>active.value?.set.source.doc===props.d.id);
const sources=computed(()=>{
  const id=next.value?.set.id??active.value?.set.id;
  return id?props.docs.filter(d=>d.items.some(p=>p.setLink?.id===id)):[];
});
const outdated=computed(()=>{
  const set=active.value?.set;
  const versions=new Map(linked.value.map(p=>[p.setLink!.item,p.setLink!.version]));
  return set?.cards.some(c=>(versions.get(c.item)??0)<set.version);
});
const modes={copy:"复制整组",link:"引用整组",apply:"套到已有牌",update:"核对更新"};
const layers:{key:SetLayer;label:string;info:string}[]=[
  {key:"content",label:"内容",info:"卡名、效果、类别"},
  {key:"visual",label:"版式",info:"正背、模板、图片"},
  {key:"formula",label:"公式",info:"价格、张数、变量"},
  {key:"production",label:"制作",info:"基础张数和牌堆"},
];
const useLayers=ref<SetLayer[]>(layers.map(l=>l.key));
const usePress=ref(false), keepPrice=ref(true), destination=ref("");
const mapping=ref<Record<string,string>>({});
const mode=ref<SetOptions["mode"]>("copy");
const name=ref(""), republish=ref(false);
const next=shallowRef<SetEntry>(),plan=shallowRef<SetPlan>();
const prev=computed(()=>collection.value.find(r=>r.set.id===next.value?.set.id));
const delta=computed(()=>next.value&&membership(prev.value,next.value));
const enabled=ref<Set<string>>(new Set()), overrides=ref<Set<string>>(new Set());
const detachId=ref(""), picker=ref<HTMLInputElement>();
const available=computed(()=>Object.keys(modes).filter(k=>k==="copy" ||
  (k==="link" && !linked.value.length) || (k==="apply" && !!cards.value.length) ||
  (k==="update" && !!linked.value.length)) as SetOptions["mode"][]);
const underReview=computed(()=>state.value!=="list");
const page=ref(0);
const pageSize=30;
const shown=computed(()=>plan.value?.rows.slice(page.value*pageSize,(page.value+1)*pageSize)??[]);
const selectable=computed(()=>plan.value?.rows.filter(r=>r.kind!=="missing")??[]);
const targetsMatch=computed(()=>mode.value!=="apply" || !!source.value.length &&
   (active.value?.set.cards.length===1 || active.value?.set.cards.length===source.value.length));
function clear(){error.value=message.value=""}
function jump(){nextTick(()=>emit("top"))}
function fail(e:unknown){
  error.value=e instanceof SyntaxError?"文件内容不完整，请检查文件格式。":e instanceof Error?e.message:String(e);
  jump();
}
function selectMode(key:SetOptions["mode"]){
  if(key===mode.value)return;
  mode.value=key;
  usePress.value=false;
  useLayers.value=key==="apply"?["visual"]:layers.map(l=>l.key);
  clear();
}
function reset(){
  sampleIndex.value=0;sampleBack.value=false;sampleOpen.value=false;
  useLayers.value=layers.map(l=>l.key);
  mode.value=linked.value.length?"update":"copy";
  mapping.value={...(linked.value[0]?.setLink?.mapping??{})};
  usePress.value=false;
  keepPrice.value=linked.value[0]?.setLink?.keepSharedPrice??true;
  destination.value="";
}
watch(active,reset,{immediate:true});
function back(){
  clear();state.value="list";next.value=undefined;plan.value=undefined;jump();
}
function choose(id:string){chosen.value=id;back()}
function collect(update=false){
  clear();
  republish.value=update;
  name.value=update?active.value!.name:scopeName.value;
  state.value="collect";jump();
}
function publication(entry:SetEntry){
  next.value=entry;
  state.value="publish";jump();
}
function prepare(){
  clear();
  try{publication(collectSet(props.d,source.value,name.value.trim(),republish.value?active.value?.set:undefined))}
  catch(e){fail(e)}
}
let disposed=false;
onBeforeUnmount(()=>{disposed=true});
async function guarded(fn:()=>Promise<void>){
  if(busy.value)return;
  busy.value=true;clear();
  try{await fn()}catch(e){fail(e)}finally{busy.value=false}
}
async function read(file:File){
  await guarded(async()=>{
    const {item,notice,same}=prepareIncoming(props.entries,unpackSet(await file.text()));
    if(same){query.value="";choose(item.set.id)}else publication(item);
    message.value=notice;
  });
}
function publish(){
  const r=next.value;
  if(!r)return;
  void guarded(async()=>{
    await props.store(publishEntry(props.entries,r));
    query.value="";choose(r.set.id);
    message.value="已存入「"+r.name+"」v"+r.set.version+"。其他作品需自行核对更新。";
  });
}
function remove(){
  const r=active.value;
  if(!r)return;
  void guarded(async()=>{
    await props.store(props.entries.filter(e=>e.set?.id!==r.set.id));
    query.value="";back();message.value="已移除整组。作品中的卡牌仍可编辑和打印。";
  });
}
function download(r:SetEntry){
  void guarded(async()=>{
    if(await output(r.name+"-v"+r.set.version+".card-set","json",packSet(snapshotOf(r))))
      message.value="已提交导出。图片会随整组一起保存。";
  });
}
function preview(){
  clear();
  if(!active.value)return;
  try{
    const options:SetOptions={
      mode:mode.value,layers:[...useLayers.value],press:usePress.value,keepSharedPrice:keepPrice.value,
      mapping:Object.fromEntries(Object.entries(mapping.value).filter(([,v])=>v.trim()).map(([k,v])=>[k,v.trim()])),
      targets:mode.value==="apply"?source.value.map(p=>p.id):undefined,
      pile:mode.value==="copy"||mode.value==="link"?destination.value.trim()||undefined:undefined,
    };
    plan.value=previewSet(props.d,snapshotOf(active.value),options);
    enabled.value=new Set(selectable.value.map(r=>r.item));
    overrides.value=new Set();page.value=0;
    state.value="confirm";jump();
  }catch(e){fail(e)}
}
function apply(){
  const s=plan.value, r=active.value;
  if(!s||!r||!enabled.value.size)return;
  void guarded(async()=>{
    await props.check();
    if(disposed || s!==plan.value || r!==active.value)return;
    emit("checkpoint");
    const result=commitSet(props.d,s,[...overrides.value].filter(k=>enabled.value.has(k)),[...enabled.value]);
    const focus=result[0]??linked.value[0]??source.value[0];
    if(!focus){back();message.value="没有需要更改的卡牌。";return}
    if(props.blank)props.d.title=r.name;
    emit("done",props.d.items.find(p=>p.id===focus.id)!,r.name+" · 已"+modes[mode.value]+"，共核对 "+enabled.value.size+" 款。"+(props.blank?"已创建新稿。":"可一次撤销。"));
  });
}
function askDetach(id:string){
  clear();detachId.value=id;state.value="detach";jump();
}
function detach(){
  const p=localLinks.value.get(detachId.value)?.[0];
  if(!p)return;
  emit("checkpoint");
  const count=detachSet(props.d,detachId.value);
  emit("done",p,"已解除 "+count+" 款牌的整组引用，内容保留。");
}
onMounted(()=>{
  if(props.file){void read(props.file);emit("read")}
});
</script>
<template>
  <section class="groups140" aria-label="整组复用">
    <p class="gAlert" role="alert" v-if="error">{{error}}</p>
    <p class="gInfo" role="status" v-else-if="message">{{message}}</p>
    <div class="gSource" v-if="!underReview">
      <div>
        <small>{{blank?'从牌组开始一份新游戏':'本稿可用范围'}}</small>
        <b>{{blank?'确认使用后才会新建':source.length?scopeName+' · '+source.length+' 款':'尚未制作卡牌'}}</b>
      </div>
      <button :disabled="busy" v-if="cards.length" :class="{primary:!collection.length}" @click="collect()">存为整组</button>
      <button :disabled="busy" @click="picker?.click()">导入整组</button>
      <input hidden ref="picker" type="file" accept=".json" aria-label="选择整组文件"
        @change="e=>{const el=e.target as HTMLInputElement;if(el.files?.[0])read(el.files[0]);el.value=''}"/>
    </div>
    <template v-if="!underReview">
      <div v-for="[id,rows] in missing" :key="id" class="gMissing">
        <span>「{{rows[0].title}}」等 {{rows.length}} 款缺少来源。可导回原组，现有卡牌仍可用。</span>
        <button @click="askDetach(id)">解除这组引用</button>
      </div>
      <div class="gEmpty" v-if="!collection.length">
        <h3>从一副常用牌开始</h3>
        <p>选中一张牌，就能保存同一牌堆的全部卡牌。也可以在批量设计勾选多款，点「整组复用」。</p>
        <p>为新游戏复制整组，或只给现有牌套用版式、公式和制作规格。</p>
      </div>
      <div v-else class="gBrowser">
        <div class="gIndex">
          <input v-if="collection.length>3" type="search" aria-label="查找整组" placeholder="搜组名或来源" v-model="query"/>
          <div class="gChoices">
            <button v-for="item in list" :key="item.set.id" :aria-pressed="active?.set.id===item.set.id" @click="choose(item.set.id)">
              <strong>{{item.name}}</strong>
              <small>{{item.set.cards.length}} 款 · v{{item.set.version}}{{localLinks.has(item.set.id)?' · 已引用':''}}</small>
            </button>
            <small v-if="!list.length">没有匹配的牌组。</small>
          </div>
          <button v-if="active" class="gToggle" :aria-expanded="sampleOpen" @click="sampleOpen=!sampleOpen">{{sampleOpen?'收起来源牌面':'预览来源牌面'}}</button>
          <div v-if="active && sample" class="gProof" :class="{unfold:sampleOpen}">
            <select aria-label="预览来源卡牌" v-model="sampleIndex" @change="sampleBack=false">
              <option v-for="(c,i) in active.set.cards" :key="c.item" :value="i">{{i+1}} · {{c.data.title}}</option>
            </select>
            <div class="gFace" :style="{aspectRatio:sample.p.layout?sample.p.layout.width+'/'+sample.p.layout.height:'63/88'}">
              <FacePreview v-if="sample.p.layout" :d="sample.d" :p="sample.p" />
              <template v-else><b>{{sample.p.title}}</b><p>{{resolved(sample.d,sample.p)}}</p></template>
            </div>
            <small>{{sample.p.pile||'主牌堆'}} · {{sample.p.n}} 张</small>
            <button v-if="sample.p.back" @click="sampleBack=!sampleBack">{{sampleBack?'查看正面':'查看背面'}}</button>
          </div>
        </div>
        <div class="gPanel" v-if="active">
          <div class="gTitle">
            <div><small>来自 {{active.set.source.title}} · v{{active.set.version}}</small><h3>{{active.name}}</h3></div>
            <button v-if="draftOwner" @click="collect(true)">发布整组新版</button>
          </div>
          <details class="gFold">
            <summary>{{active.set.cards.length}} 款牌 · {{active.set.variables.length}} 个变量 · {{sources.length}} 份文档引用</summary>
            <div class="gNames">{{active.set.cards.map(c=>c.data.title).join('、')}}</div>
            <p v-if="sources.length">影响范围　{{sources.map(d=>d.title).join('、')}}</p>
          </details>
          <div class="gModes">
            <button v-for="key in available" :key="key" :aria-pressed="mode===key" @click="selectMode(key)">{{modes[key]}}</button>
          </div>
          <p v-if="mode==='copy'">新增独立卡牌。后续编辑不影响来源。</p>
          <p v-else-if="mode==='link'">新增可编辑的本地引用。源稿发布新版后，由你决定接收哪些改动。</p>
          <p v-else-if="mode==='apply'">默认只套版式，按原稿顺序配对。单张来源牌可套用到多张牌。</p>
          <p v-else>{{outdated?'有新版本可核对。':'可以核对本稿与来源的差异。'}}本稿改过的值默认保留。</p>
          <div v-if="mode==='apply'" class="gRange">
            <select v-model="scope" aria-label="套用范围">
              <option v-if="picked.length" value="picked">已勾选的牌</option>
              <option value="pile">一个牌堆</option><option value="all">本稿全部卡牌</option>
            </select>
            <select v-if="scope==='pile'" v-model="pile" aria-label="目标牌堆">
              <option v-for="s in piles" :key="s">{{s}}</option>
            </select>
            <span :class="{gError:!targetsMatch}">{{source.length}} 款{{targetsMatch?'':' · 需与来源款数相同'}}</span>
          </div>
          <div class="gChecks">
            <label v-for="l in layers" :key="l.key">
              <input type="checkbox" v-model="useLayers" :value="l.key" :aria-label="'复用'+l.label"/>
              <span><b>{{l.label}}</b><small>{{l.info}}</small></span>
            </label>
          </div>
          <p v-if="!useLayers.includes('formula')">未选公式，随内容或排版带入的变量使用来源数值。</p>
          <details v-if="useLayers.includes('formula')" class="gFold" :open="!!active.set.variables.length">
            <summary>变量与价格</summary>
            <template v-if="active.set.variables.length">
              <small>选择本稿变量或输入新名称。同名沿用本稿值，缺少时按来源值创建。</small>
              <datalist id="setVars">
                <option v-for="v in d.variables" :key="v.name" :value="v.name">{{v.value}}</option>
                <option value="价格"/><option value="人数"/><option value="起始金币"/>
              </datalist>
              <label v-for="v in active.set.variables" :key="v.name" class="gMap">
                <span>{{v.name}}（{{v.value}}） →</span>
                <input list="setVars" v-model="mapping[v.name]" :placeholder="v.name" :aria-label="'映射变量 '+v.name"/>
              </label>
            </template>
            <label class="gFlag"><input type="checkbox" v-model="keepPrice"/>共享价格跟随本稿（{{d.price}}）</label>
          </details>
          <label v-if="mode==='copy'||mode==='link'" class="gMap">
            <span>放入牌堆</span>
            <input placeholder="留空保留各自牌堆" v-model="destination" aria-label="整组目标牌堆"/>
          </label>
          <label v-if="active.set.press" class="gFlag">
            <input type="checkbox" v-model="usePress"/>
            替换全稿打印设置 · {{flips[active.set.press.flip]}} · 出血 {{active.set.press.bleed}} mm
          </label>
          <div class="gButtons">
            <button class="primary" :disabled="busy||!useLayers.length||!targetsMatch" @click="preview">预览更改</button>
            <button @click="download(active)" :disabled="busy">导出整组</button>
            <button v-if="linked.length" @click="askDetach(active.set.id)">解除整组引用</button>
          </div>
          <details class="gFold">
            <summary>版本与移除</summary>
            <p v-if="!active.previousSet">下一次发布会保留当前快照，较早版本请单独导出。</p>
            <div class="gButtons">
              <button v-if="active.previousSet" @click="publication(revertSet(active))">将 v{{active.previousSet.set.version}} 恢复为新版</button>
              <button @click="state='remove';clear();jump()">从个人库移除整组</button>
            </div>
          </details>
        </div>
      </div>
    </template>
    <div class="gPanel gReview" v-else-if="state==='collect'">
      <h3>{{republish?'更新整组来源':'存为整组'}}</h3>
      <p>从「{{d.title}}」选择卡牌。自动收集公式变量、模板和所需图片。制作记录、库存与设备偏移量不会带入。</p>
      <div class="gRange">
        <select v-model="scope" aria-label="保存范围">
          <option v-if="picked.length" value="picked">已勾选的牌</option>
          <option value="pile">一个牌堆</option><option value="all">本稿全部卡牌</option>
        </select>
        <select v-if="scope==='pile'" v-model="pile" aria-label="保存牌堆">
          <option v-for="s in piles" :key="s">{{s}}</option>
        </select>
      </div>
      <p class="gNames">{{source.length}} 款　{{source.map(p=>p.title).join('、')}}</p>
      <label>整组名称<input v-model="name" aria-label="整组名称" placeholder="例如 远征天气"/></label>
      <div class="gButtons"><button @click="back">取消</button>
        <button class="primary" :disabled="!name.trim()||!source.length" @click="prepare">核对整组</button>
      </div>
    </div>
    <div class="gPanel gReview" v-else-if="state==='publish' && next && delta">
      <small>{{next.set.source.title}} · v{{next.set.version}}</small>
      <h3>{{next.name}} · {{next.set.cards.length}} 款</h3>
      <p>包含 {{next.set.variables.length}} 个变量、{{Object.keys(next.media).length}} 张图片和 {{next.set.cards.filter(c=>c.template).length}} 款模板牌。</p>
      <template v-for="([title,items]) in [['新增',delta.added],['修改',delta.changed],['移出',delta.removed]] as const" :key="title">
        <div class="gDelta" v-if="items.length"><b>{{title}} {{items.length}}</b><span class="gNames">{{items.join('、')}}</span></div>
      </template>
      <p v-if="delta.other.length">另有变动　{{delta.other.join("、")}}</p>
      <p v-if="prev">保留上一版快照。{{sources.length}} 份引用文档中的卡牌不会自动改变。请核对牌堆范围。</p>
      <div class="gButtons"><button @click="back" :disabled="busy">取消</button><button class="primary" :disabled="busy" @click="publish">{{prev?'确认发布整组 v'+next.set.version:'确认存入整组'}}</button></div>
    </div>
    <div class="gPanel gReview" v-else-if="state==='confirm' && plan && active" :inert="busy">
      <small>{{active.name}} v{{active.set.version}} → {{blank?'新作品':d.title}}</small>
      <h3>{{modes[mode]}} · 已选 {{enabled.size}} / {{plan.rows.length}} 款</h3>
      <p>{{layers.filter(l=>useLayers.includes(l.key)).map(l=>l.label).join('、')}}。取消勾选可跳过整行。来源移出的牌保留在本稿。</p>
      <p v-if="plan.variables.length">可能新建变量　{{plan.variables.map(v=>v.name+' = '+v.value).join('、')}}</p>
      <p v-if="plan.press" class="gWarn">将修改全稿打印设置为{{flips[plan.press.flip]}}，出血 {{plan.press.bleed}} mm，{{plan.press.marks?'有':'无'}}裁切线。</p>
      <p v-for="(w,i) in plan.warnings" :key="i" class="gWarn">{{w}}</p>
      <div class="gButtons" v-if="selectable.length>1">
        <button @click="enabled=new Set(selectable.map(r=>r.item))">全选可用行</button>
        <button @click="enabled.clear()">清空勾选</button>
      </div>
      <div v-for="row in shown" :key="row.item" class="gRow">
        <label class="gFlag">
          <input type="checkbox" v-model="enabled" :value="row.item" :disabled="row.kind==='missing'" :aria-label="'选择 '+row.title"/>
          <b>{{row.title||'未命名'}}</b>
          <span>{{({add:'新增',update:'修改',missing:'来源移出 · 保留',same:'无差异'})[row.kind]}}</span>
        </label>
        <div class="gDelta" v-for="(c,i) in row.changes" :key="i">
          <small>{{c.label}}{{c.edited?' · 本稿已改':''}}</small>
          <span v-if="c.edited&&!overrides.has(row.item)">保留 <strong>{{c.local}}</strong>　来源 {{c.incoming}}</span>
          <span v-else>{{c.local}} → <strong>{{c.incoming}}</strong></span>
        </div>
        <label v-if="row.changes.some(c=>c.edited)" class="gFlag gWarn"><input type="checkbox" v-model="overrides" :value="row.item" :disabled="!enabled.has(row.item)"/>本行也替换本稿已改的字段</label>
      </div>
      <div class="gButtons" v-if="plan.rows.length>pageSize">
        <button :disabled="!page" @click="page--;jump()">上一页</button>
        {{page+1}} / {{Math.ceil(plan.rows.length/pageSize)}}
        <button :disabled="(page+1)*pageSize>=plan.rows.length" @click="page++;jump()">下一页</button>
      </div>
      <div class="gButtons gCommit">
        <button :disabled="busy" @click="back">返回调整</button>
        <button class="primary" :disabled="busy||!enabled.size" @click="apply">{{blank?'确认并新建':'确认写入整组'}}</button>
      </div>
    </div>
    <div class="gPanel gReview" v-else>
      <h3>{{state==='remove'?'从个人库移除「'+active?.name+'」？':'解除这组牌在本稿中的引用？'}}</h3>
      <p v-if="state==='remove'">当前和上一次快照将从个人库移除，{{sources.length}} 份引用文档保留已有内容。移除前可先导出。</p>
      <p v-else>本稿中的卡牌、公式和版式会保留。可以撤销这次操作。</p>
      <div class="gButtons">
        <button @click="back" :disabled="busy">取消</button>
        <button v-if="state==='remove'&&active" @click="download(active)" :disabled="busy">导出整组</button>
        <button class="gError" @click="state==='remove'?remove():detach()" :disabled="busy">{{state==='remove'?'确认移除整组':'确认解除整组'}}</button>
      </div>
    </div>
  </section>
</template>
<style scoped>
.groups140 {color:var(--ink);overflow-wrap:anywhere;min-width:0}
.groups140 .gSource,.gTitle,.gButtons,.gModes,.gRange,.gFlag,.gMissing {display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.gSource,.gMissing {padding:12px 18px;border-bottom:1px solid var(--line);background:#f0f6f3}
.gSource>div,.gTitle>div,.gMissing span {flex:1;min-width:115px}
.gBrowser {display:grid;grid-template-columns:210px minmax(0,1fr)}
.gIndex {border-right:1px solid var(--line);background:#f8faf9;padding:12px}
.gChoices {max-height:50dvh;overflow:auto;padding:4px 0}
#app .gChoices button {display:block;text-align:left;width:100%;margin:0 0 3px;border-color:transparent;background:transparent}
#app .gChoices button:hover {background:#edf4f2}
#app .gChoices button[aria-pressed=true] {color:#174c40;background:#dcefe8;box-shadow:inset 3px 0 var(--green)}
.gEmpty {text-align:center;max-width:460px;margin:auto;padding:42px 20px}
.gPanel {min-width:0;padding:16px 20px}
.gReview {max-width:650px;margin:auto}
.gFold {margin:6px 0;border-bottom:1px solid var(--line)}
#app .gFold summary {display:list-item;align-content:center;min-height:44px}
.gNames {max-height:128px;overflow:auto;padding-bottom:8px}
.gChecks {display:grid;grid-template-columns:1fr 1fr;gap:7px;margin:10px 0}
.gChecks label {display:flex;align-items:center;border:1px solid var(--line);border-radius:8px;padding:7px 10px;min-height:48px}
.gChecks label:has(:checked) {border-color:#9fc8ba;background:#f1faf6}
.gChecks label input {flex:none}
.gChecks label b {color:#154c3d}
.gMap,.gDelta {display:grid;grid-template-columns:minmax(0,1fr) minmax(0,2.2fr);align-items:center;gap:10px;padding:6px 0}
.gDelta {align-items:start;padding:7px 4px}
.gDelta strong {color:var(--green)}
.gMap span {font-size:13px;color:var(--muted)}
.gFlag {min-height:44px;gap:0}
.gFlag span {margin-left:auto;font-size:13px;color:var(--green)}
.gRow {padding:5px 8px 10px;border-top:1px solid var(--line)}
.gRow:has(.gFlag:first-child input:checked) {background:#f4f9f7}
.gButtons {margin:14px 0 6px}
.gRange {padding:8px 0}
.gRange select {width:auto;max-width:100%;min-height:44px}
.gModes {padding:5px;border-radius:10px;background:var(--paper);gap:3px}
#app .gModes button {flex:1 1 auto;background:transparent;border-color:transparent;padding-inline:7px;color:var(--muted)}
#app .gModes button[aria-pressed=true] {font-weight:600;background:white;color:var(--green);border-color:var(--line);box-shadow:0 1px 2px #173c3414}
#app .groups140 button {min-height:44px;min-width:44px}
#app .groups140 .gError {color:#932f1f}
.gCommit {background:white;padding:8px 0;border-top:1px solid var(--line);margin:0}
#app .groups140 h3 {font-size:19px;line-height:1.45;margin:2px 0}
#app .groups140 p {line-height:1.55;margin:6px 0}
#app .groups140 small {display:block;color:var(--muted);font-size:13px;line-height:1.5}
#app .groups140 label {cursor:pointer;margin:0;color:var(--ink)}
#app .groups140 input:not([type=checkbox]) {width:100%;min-width:0;min-height:44px;font-size:15px;margin:0}
#app .groups140 input[type=checkbox] {flex:none;accent-color:var(--green);width:18px;height:18px;margin:0 8px 0 0}
#app .groups140 input[hidden] {display:none}
#app .groups140 summary {color:var(--green);cursor:pointer}
#app .groups140 :is(.gFlag,.gChecks label):focus-within {outline:2px solid var(--green)}
#app .groups140 .gFlag {flex-wrap:nowrap}
#app .groups140 .gFlag span {flex:none}
#app .groups140 .gChoices button {white-space:normal;overflow-wrap:anywhere;padding:8px 12px}
#app .gChoices button small {margin-top:2px}
#app .groups140 .gSource small {display:inline;margin-right:9px}
#app .groups140 .gSource {padding-block:8px}
#app .groups140 .gButtons {margin-top:6px}
#app .gToggle {display:none}
.gProof {display:grid;grid-template-columns:minmax(0,1fr);justify-items:center;gap:8px;border-top:1px solid var(--line);padding:10px 3px;margin-top:6px}
#app .gProof select {width:100%;min-width:0;min-height:44px;margin:0}
.gFace {width:min(132px,100%);background:white;overflow:hidden;position:relative;box-shadow:0 2px 8px #0b393122;border-radius:5px}
.gFace b {display:block;overflow-wrap:anywhere;border-top:5px solid var(--green);padding:8px 9px 0}
#app .groups140 .gFace p {padding:0 9px;font-size:12px}
#app .groups140 .gRow .gWarn {padding:5px 8px;color:#7d450a}
.gFold {margin-block:2px}
.gPanel {padding-block:12px}
.gReview .gRow {padding-block:3px 8px}
.gChoices {max-height:26dvh}
.gWarn,.gMissing {color:#7d450a;background:#fff7e6}
#app .groups140 :is(.gAlert,.gInfo) {padding:10px 16px;margin:0}
.gAlert {background:#fff1e5;color:#8b331a}
.gInfo {background:#dcf2e8;color:#164c39}
@media (max-width:720px) {
  .gBrowser {display:block}
  .gIndex {border:0;border-bottom:1px solid var(--line);padding:6px 12px}
  .gChoices {max-height:134px}
  #app .gToggle {display:block;width:100%;color:var(--green);border:0;background:transparent}
  .gProof:not(.unfold) {display:none}
  #app .groups140 .gChecks label {padding:6px}
  #app .groups140 .gChecks small {font-size:12px}
  #app .groups140 .gFlag {font-size:13px}
  .gSource,.gPanel,.gMissing {padding:12px}
  .gSource>div {flex-basis:100%}
  .gChecks{gap:6px}
  .gChecks label {padding:7px}
  .gChecks label span{min-width:0}
  .gMap{grid-template-columns:1fr 1.7fr}
  .gDelta {grid-template-columns:1fr;gap:2px}
  .gButtons button {flex:1 1 auto}
  .gModes {display:grid;grid-template-columns:repeat(auto-fit,minmax(88px,1fr))}
  #app .gModes button {font-size:13px;padding-inline:3px}
}
</style>
