<script setup lang="ts">
import {computed, ref, shallowRef, watch, watchEffect, nextTick, onMounted, onBeforeUnmount} from "vue";
import type {Draft} from "./model";
import type {Entry} from "./asset";
import {blank as emptyAtlas, face, geometry, gridFor, parts, shapes, sizeOf, type Tile} from "./atlas";
import {
  boardIds, collectParts, compatible, mapKinds, mapNames, packPart, partDraft, partLayers,
  partSnapshot, previewParts, unpackPart, type MapKind, type PartEntry, type PartLayer,
  type PartMode, type PartPlan,
} from "./partAsset";
import {paint} from "./paint";
import {output} from "./io";

const props=defineProps<{
  d:Draft; docs:Draft[]; entries:Entry[]; store:(next:Entry[])=>Promise<void>;
  check:()=>Promise<void>; blank?:boolean; file?:File; origin?:string;
}>();
const emit=defineEmits<{checkpoint:[];done:[message:string,id?:string];top:[];read:[]}>();
type Saved = PartEntry & {previousPart?:PartEntry};
const atlas=computed(()=>props.d.atlas??emptyAtlas());
const tiles=computed(()=>atlas.value.tiles);
const here=computed(()=>tiles.value.find(t=>t.id===props.origin)??tiles.value[0]);
const entries=computed(()=>props.entries.filter((r):r is Saved=>!!r.part));
const chosen=ref(here.value?.partLink?.id??entries.value.find(r=>r.part.source.doc===props.d.id &&
  r.part.tiles.some(t=>t.id===here.value?.id))?.part.id??"");
const query=ref("");
const visible=computed(()=>entries.value.filter(e=>(e.name+" "+e.part.source.title).toLowerCase().includes(query.value.trim().toLowerCase())));
const active=computed(()=>visible.value.find(e=>e.part.id===chosen.value)??visible.value[0]);
const linked=computed(()=>tiles.value.filter(t=>!!t.partLink&&t.partLink.id===active.value?.part.id));
const missing=computed(()=>{
  const ids=new Set(entries.value.map(e=>e.part.id));
  return tiles.value.filter(t=>t.partLink&&!ids.has(t.partLink.id)&&!!ids.add(t.partLink.id));
});
const owned=computed(()=>active.value?.part.source.doc===props.d.id);
const state=ref<"list"|"collect"|"publish"|"preview"|"detach"|"remove">("list");
const next=shallowRef<PartEntry>();
const previous=computed(()=>entries.value.find(e=>e.part.id===next.value?.part.id));
const refs=computed(()=>{
  const id=next.value?.part.id??active.value?.part.id;
  return id?props.docs.filter(d=>d.atlas?.tiles.some(t=>t.partLink?.id===id)):[];
});
const mapsHere=computed(()=>mapKinds.filter(k=>boardIds(atlas.value,k).length));
const pick=ref<string[]>([]),boards=ref<MapKind[]>([]);
const autoIds=computed(()=>new Set(boards.value.flatMap(k=>boardIds(atlas.value,k))));
const count=computed(()=>new Set([...pick.value,...autoIds.value]).size);
const name=ref(""),revision=ref(false),busy=ref(false),notice=ref(""),error=ref("");
const picker=ref<HTMLInputElement>();
let disposed=false;
onBeforeUnmount(()=>{disposed=true});
const choices:Record<PartMode,string>={copy:"复制到本稿",link:"引用到本稿",apply:"套到已有件",update:"核对更新"};
const layerText:Record<PartLayer,[string,string]>={
  content:["内容","名称与说明"],visual:["版式","图层、模板与图片"],
  formula:["公式","变量和价格"],production:["制作","尺寸、裁切与配发"],
};
const mode=ref<PartMode>("copy"),layers=ref<PartLayer[]>([...partLayers]);
const maps=computed(()=>mapKinds.filter(k=>active.value?.part.boards[k]));
const bring=ref<MapKind[]>([]),targets=ref<string[]>([]),overrides=ref<string[]>([]);
const mapping=ref<Record<string,string>>({});
const modes=computed(()=> (Object.keys(choices) as PartMode[]).filter(k=>k==="copy" ||
  k==="link"&&!linked.value.length || k==="update"&&linked.value.length || k==="apply"&&tiles.value.length));
const review=shallowRef<PartPlan>();
const ack=ref(false),page=ref(0),detachId=ref("");
const pageSize=24;
const rows=computed(()=>review.value?.rows.slice(page.value*pageSize,(page.value+1)*pageSize)??[]);
const kind=(t:Tile)=>t.part?parts[t.part]:shapes[t.shape]+"板块";
function top(){nextTick(()=>emit("top"))}
function clear(){error.value=notice.value=""}
function fail(e:unknown){
  error.value=e instanceof SyntaxError?"文件格式不完整。":e instanceof Error?e.message:String(e);
  top();
}
function back(){clear();state.value="list";next.value=undefined;review.value=undefined;top()}
function choose(id:string){chosen.value=id;back()}
async function guard(fn:()=>Promise<void>){
  if(busy.value)return;
  busy.value=true;clear();
  try{await fn()}catch(e){fail(e)}finally{busy.value=false}
}
function switchMode(k:PartMode){
  clear();mode.value=k;
  layers.value=k==="apply"?["visual"]:[...partLayers];
  targets.value=here.value&&active.value&&compatible(active.value.part.tiles[0],here.value)?[here.value.id]:[];
  mapping.value=k==="update"?{...linked.value[0]?.partLink?.mapping}:{};
  bring.value=k==="apply"?[]:maps.value.filter(v=>!boardIds(atlas.value,v).length);
}
const sample=ref(0),proof=ref<HTMLCanvasElement>(),proofError=ref("");
const previewOpen=ref(false);
const doc=computed(()=>active.value?partDraft(active.value):undefined);
const source=computed(()=>doc.value?.atlas?.tiles[sample.value]);
const sampleSize=computed(()=>source.value?sizeOf(doc.value?.atlas,source.value):undefined);
watch(active,()=>{
  switchMode(linked.value.length?"update":"copy");
  sample.value=0;previewOpen.value=false;
},{immediate:true});
watchEffect(()=>{
  proofError.value="";
  if(!source.value||!proof.value||!doc.value)return;
  try{paint(proof.value,face(doc.value,source.value),doc.value.media,450)}
  catch(e){proofError.value=e instanceof Error?e.message:"配件预览不可用";}
});
// A single small diagram is enough to recognize a saved map without rendering
// a full-size canvas for every occupied cell.
const diagram=computed(()=>{
  const a=doc.value?.atlas, key=maps.value[0];
  if(!a||!key)return;
  const lookup=new Map(a.tiles.map((t,i)=>[t.id,["#4f9385","#ddb267","#6f98bc","#bf856b","#a69bc1"][i%5]]));
  if(key==="free"&&a.free)return {...a.free,lookup};
  if(key==="free")return;
  const g=gridFor(a,key);
  return {...geometry(key,0,g),lookup,objects:a[key].flatMap((id,i)=>id?[{id,...geometry(key,i,g)}]:[])};
});
function collect(update=false){
  clear();revision.value=update;
  const old=update?active.value:undefined;
  const ids=new Set(old?.part.tiles.map(t=>t.id));
  boards.value=old?mapsHere.value.filter(k=>!!old.part.boards[k]):[];
  pick.value=old?tiles.value.filter(t=>ids.has(t.id)).map(t=>t.id):here.value?[here.value.id]:[];
  name.value=old?.name??here.value?.title??props.d.title;
  state.value="collect";top();
}
function stage(entry:PartEntry){next.value=entry;state.value="publish";top()}
function prepare(){
  clear();
  try{stage(collectParts(props.d,pick.value,boards.value,name.value,revision.value?active.value?.part:undefined))}
  catch(e){fail(e)}
}
const delta=computed(()=>{
  if(!next.value||!previous.value)return;
  const prior=new Map(previous.value.part.tiles.map(t=>[t.id,t]));
  const added:string[]=[],changed:string[]=[];
  for(const t of next.value.part.tiles){
    const old=prior.get(t.id);
    if(!old)added.push(t.title);
    else if(JSON.stringify(t)!==JSON.stringify(old))changed.push(t.title);
    prior.delete(t.id);
  }
  const other:string[]=[];
  const before=previous.value.part,after=next.value.part;
  if(JSON.stringify(before.grids)!==JSON.stringify(after.grids))other.push("网格尺寸");
  if(JSON.stringify(before.boards)!==JSON.stringify(after.boards))other.push("版图位置");
  if(JSON.stringify(before.templates)!==JSON.stringify(after.templates))other.push("模板");
  if(JSON.stringify(previous.value.media)!==JSON.stringify(next.value.media))other.push("图片");
  if(JSON.stringify(before.variables)!==JSON.stringify(after.variables)||before.price!==after.price||
     before.coins!==after.coins||before.players!==after.players)other.push("变量和开局值");
  return [["新增",added],["修改",changed],["移出",[...prior.values()].map(t=>t.title)],["其他变动",other]] as const;
});
function publish(){
  const entry=next.value,old=previous.value;
  if(!entry)return;
  void guard(async()=>{
    if(old&&(old.part.source.doc!==entry.part.source.doc||old.part.version>=entry.part.version))
      throw Error("个人库版本有变，请重新核对。");
    await props.store(old?props.entries.map(x=>x===old?{...entry,previousPart:partSnapshot(old)}:x):[entry,...props.entries]);
    query.value="";choose(entry.part.id);notice.value="已存入「"+entry.name+"」v"+entry.part.version+"。";
  });
}
function restore(){
  const old=active.value?.previousPart;
  if(old){clear();stage({...old,part:{...old.part,version:active.value.part.version+1}})}
}
function read(file:File){
  void guard(async()=>{
    const entry=unpackPart(await file.text());
    const old=entries.value.find(e=>e.part.id===entry.part.id);
    if(old&&JSON.stringify(partSnapshot(old))===JSON.stringify(entry)){
      query.value="";choose(entry.part.id);notice.value="这份配件资产已在库中。";return;
    }
    if(old&&(entry.part.source.doc!==old.part.source.doc||entry.part.version<=old.part.version)){
      entry.name+=" · 导入副本";entry.part.id=crypto.randomUUID();entry.part.source.doc=crypto.randomUUID();
      notice.value="与个人库的版本冲突，将另存独立副本。";
    }
    stage(entry);
  });
}
onMounted(()=>{if(props.file){read(props.file);emit("read")}});
function download(){
  const e=active.value;
  void guard(async()=>{
    if(await output(e.name+"-v"+e.part.version+".part","json",packPart(e)))notice.value="已提交导出。";
  });
}
function remove(){
  const e=active.value;
  void guard(async()=>{
    await props.store(props.entries.filter(r=>r.part?.id!==e.part.id));
    back();notice.value="已从个人库移除。已有作品仍可编辑和打印。";
  });
}
function detach(id?:string){
  if(id){clear();detachId.value=id;state.value="detach";top();return}
  const local=tiles.value.filter(t=>t.partLink?.id===detachId.value);
  if(!local.length)return;
  emit("checkpoint");
  for(const t of local)delete t.partLink;
  emit("done","已解除 "+local.length+" 款配件的引用，保留本稿内容。",local[0].id);
}
function preview(){
  clear();
  try{
    review.value=previewParts(props.d,partSnapshot(active.value),{
      mode:mode.value,layers:layers.value,maps:bring.value,targets:tiles.value.filter(t=>targets.value.includes(t.id)).map(t=>t.id),
      mapping:mapping.value,override:overrides.value,
    });
    if(state.value!=="preview"){page.value=0;ack.value=false;state.value="preview";top()}
  }catch(e){review.value=undefined;state.value="list";fail(e)}
}
function apply(){
  const plan=review.value,r=active.value;
  if(!plan||!r)return;
  void guard(async()=>{
    await props.check();
    if(disposed||plan!==review.value||active.value!==r)return;
    emit("checkpoint");
    const id=plan.commit(props.d,ack.value);
    if(props.blank)props.d.title=r.name;
    emit("done",r.name+" · "+choices[mode.value]+(props.blank?"，已创建独立作品。":"，可一次撤销。"),id);
  });
}
</script>
<template>
  <section class="parts150" aria-label="配件复用" :inert="busy">
    <p class="warn" role="alert" v-if="error">{{error}}</p>
    <p class="report" role="status" v-if="notice">{{notice}}</p>
    <template v-if="state==='list'">
      <div class="pLine pSource">
        <b>{{blank?'确认后新建独立作品':here?'本稿 · '+(here.title||'未命名'):'本稿暂无配件'}}</b>
        <button :class="{primary:!entries.length}" v-if="tiles.length" @click="collect()">存为配件资产</button>
        <button @click="picker?.click()">导入配件</button>
        <input type="file" hidden ref="picker" aria-label="选择配件资产文件" accept=".json"
          @change="ev=>{const el=ev.target as HTMLInputElement;if(el.files?.[0])read(el.files[0]);el.value=''}"/>
      </div>
      <div class="pLine warn" v-for="t in missing" :key="t.id">
        <span>「{{t.title}}」的来源不在个人库中。导回原文件可继续核对。</span>
        <button @click="detach(t.partLink!.id)">解除这组配件引用</button>
      </div>
      <div v-if="!entries.length" class="pEmpty">
        <h3>把常用配件留给下一款游戏</h3>
        <p>从「板块与版图」选一枚标记、一组玩家面板或整张版图，存入个人库。版图所用的配件、图片和模板会一起带走。</p>
        <p>在另一份作品里可以只借用版式，或保留引用，日后逐项核对。</p>
      </div>
      <div v-else class="pSplit">
        <div class="pSide">
          <input v-if="entries.length>3" aria-label="搜索配件资产" type="search" placeholder="按名称或来源查找" v-model="query"/>
          <div class="pIndex" :class="{single:entries.length===1}">
            <button v-for="r in visible" :key="r.part.id" @click="choose(r.part.id)" :aria-pressed="r===active">
              <b>{{r.name}}</b><small>{{r.part.tiles.length}} 款 · v{{r.part.version}}</small>
            </button>
            <small v-if="!visible.length">没有匹配的资产</small>
          </div>
          <button v-if="active" class="pToggle" @click="previewOpen=!previewOpen" :aria-expanded="previewOpen">{{previewOpen?'收起配件预览':'查看配件预览'}}</button>
          <div v-if="active&&source&&sampleSize" class="pProof" :class="{pOpen:previewOpen}">
            <select aria-label="预览来源配件" v-model="sample">
              <option v-for="(t,i) in active.part.tiles" :value="i" :key="t.id">{{i+1}} · {{t.title}}</option>
            </select>
            <canvas ref="proof" v-show="!proofError" :aria-label="source.title+' 配件预览'"></canvas>
            <small v-if="proofError">{{proofError}}</small>
            <small>{{kind(source)}} · {{+sampleSize.w.toFixed(1)}} × {{+sampleSize.h.toFixed(1)}} mm</small>
            <template v-if="diagram">
              <svg role="img" :aria-label="mapNames[maps[0]]+'版图布局'" :viewBox="'0 0 '+diagram.width+' '+diagram.height">
                <rect v-for="(o,i) in diagram.objects" :key="i" :x="o.x" :y="o.y" :width="o.w" :height="o.h"
                  fill-opacity="0.9" :fill="diagram.lookup.get(o.id)" stroke="white" stroke-width="1"/>
              </svg>
              <small>{{mapNames[maps[0]]}}版图位置示意 · {{diagram.objects.length}} 处</small>
            </template>
          </div>
        </div>
        <div class="pDetail" v-if="active">
          <div class="pLine pTitle">
            <div><small>来源　{{active.part.source.title}} · v{{active.part.version}}</small><h3>{{active.name}}</h3></div>
            <button v-if="owned" @click="collect(true)">发布配件新版</button>
          </div>
          <details><summary>{{active.part.tiles.length}} 款配件 · {{maps.length}} 张版图 · {{refs.length}} 份文档引用</summary>
            <p class="pScroll">{{active.part.tiles.map(t=>t.title).join('、')}}</p>
            <p v-if="refs.length">引用作品　{{refs.map(d=>d.title).join('、')}}</p>
          </details>
          <div class="pModes">
            <button v-for="k in modes" :key="k" :aria-pressed="mode===k" @click="switchMode(k)">{{choices[k]}}</button>
          </div>
          <p v-if="mode==='copy'">新增独立配件，以后可在本稿自由修改。</p>
          <p v-if="mode==='link'">新增本地引用。来源有新版时，由你决定接收哪些变化。</p>
          <p v-if="mode==='update'">保留本稿改过的字段，来源移出的配件仍留在本稿。</p>
          <template v-if="mode==='apply'">
            <p>默认只套版式。按作品顺序匹配同类配件，单款可套用到多件。</p>
            <div class="pScroll">
              <label v-for="t in tiles" :key="t.id" class="pFlag">
                <input type="checkbox" v-model="targets" :value="t.id" :aria-label="'套用到 '+t.title"/>
                <span>{{t.title}} · {{kind(t)}}</span>
              </label>
            </div>
          </template>
          <div class="pTiles">
            <label v-for="k in partLayers" :key="k" class="pFlag">
              <input type="checkbox" v-model="layers" :value="k" :aria-label="'复用配件'+layerText[k][0]"/>
              <span><b>{{layerText[k][0]}}</b><small>{{layerText[k][1]}}</small></span>
            </label>
          </div>
          <p v-if="!layers.includes('formula')">随内容和版式带入的变量将使用来源数值。</p>
          <details v-if="layers.includes('formula')&&active.part.variables.length" open>
            <summary>变量映射 · {{active.part.variables.length}}</summary>
            <p>同名沿用本稿值。可输入新名称或选择已有变量。</p>
            <datalist id="partVars"><option v-for="v in d.variables" :key="v.name" :value="v.name">{{v.value}}</option></datalist>
            <label class="pPair" v-for="v in active.part.variables" :key="v.name">
              <span>{{v.name}}（{{v.value}}） →</span>
              <input list="partVars" v-model="mapping[v.name]" :aria-label="'映射配件变量 '+v.name" :placeholder="v.name"/>
            </label>
          </details>
          <template v-if="mode!=='apply'">
            <label v-for="k in maps" :key="k" class="pFlag" :class="{warn:bring.includes(k)&&boardIds(atlas,k).length}">
              <input type="checkbox" v-model="bring" :value="k" :aria-label="'带入'+mapNames[k]+'版图'"/>
              <span>{{boardIds(atlas,k).length?'替换已有':'带入'}}{{mapNames[k]}}版图 · {{boardIds(doc!.atlas!,k).length}} 处位置及尺寸</span>
            </label>
          </template>
          <div class="pLine">
            <button class="primary" @click="overrides=[];preview()" :disabled="!layers.length||mode==='apply'&&!targets.length">预览配件更改</button>
            <button @click="download">导出配件</button>
            <button v-if="linked.length" @click="detach(active.part.id)">解除配件引用</button>
          </div>
          <details>
            <summary>版本与移除</summary>
            <button v-if="active.previousPart" @click="restore">将配件 v{{active.previousPart.part.version}} 恢复为新版</button>
            <button @click="state='remove';clear();top()">从个人库移除配件</button>
          </details>
        </div>
      </div>
    </template>
    <div class="pForm" v-else-if="state==='collect'">
      <h3>{{revision?'更新配件来源':'保存配件与版图'}}</h3>
      <label>配件资产名称<input aria-label="配件资产名称" v-model="name"/></label>
      <template v-if="mapsHere.length">
        <b>同时保存版图</b>
        <p>勾选后自动带上整张版图用到的配件。</p>
        <label v-for="k in mapsHere" :key="k" class="pFlag">
          <input type="checkbox" v-model="boards" :value="k" :aria-label="'保存'+mapNames[k]+'版图'"/>
          {{mapNames[k]}}版图 · {{boardIds(atlas,k).length}} 处
        </label>
      </template>
      <div class="pLine pTitle">
        <b>共选 {{count}} / {{tiles.length}} 款</b>
        <button @click="pick=tiles.map(t=>t.id)">全选配件</button>
        <button @click="pick=[];boards=[]">清空选择</button>
      </div>
      <div class="pScroll">
        <label v-for="t in tiles" :key="t.id" class="pFlag">
          <input type="checkbox" :checked="pick.includes(t.id)||autoIds.has(t.id)" :disabled="autoIds.has(t.id)"
            :aria-label="'保存配件 '+t.title" @change="pick=pick.includes(t.id)?pick.filter(id=>id!==t.id):[...pick,t.id]"/>
          <span>{{t.title||'未命名'}} · {{kind(t)}} {{autoIds.has(t.id)?'· 版图需要':''}}</span>
        </label>
      </div>
      <div class="pLine"><button @click="back">取消</button><button class="primary" @click="prepare" :disabled="!count||!name.trim()">核对配件</button></div>
    </div>
    <div class="pForm" v-else-if="state==='publish'&&next">
      <small>{{next.part.source.title}} · v{{next.part.version}}</small>
      <h3>{{next.name}} · {{next.part.tiles.length}} 款</h3>
      <p class="pScroll">{{next.part.tiles.map(t=>t.title).join('、')}}</p>
      <p>{{mapKinds.filter(k=>next?.part.boards[k]).map(k=>mapNames[k]+'版图').join('、')||'仅配件'}} · {{next.part.variables.length}} 个变量 · {{next.part.templates.length}} 个模板 · {{Object.keys(next.media).length}} 张图片</p>
      <template v-for="[label,list] in delta" :key="label">
        <p v-if="list.length">{{label}} {{list.length}} {{label==="其他变动"?"项":"款"}}　{{list.join('、')}}</p>
      </template>
      <p v-if="previous">保留上一版快照，{{refs.length}} 份引用作品需各自核对。请检查版图、变量与图片变化。</p>
      <div class="pLine"><button @click="back">取消</button><button class="primary" @click="publish">{{previous?'确认发布配件 v'+next.part.version:'确认存入配件'}}</button></div>
    </div>
    <div class="pForm" v-else-if="state==='preview'&&review">
      <small>{{active.name}} v{{active.part.version}} → {{blank?'新作品':d.title}}</small>
      <h3>{{choices[mode]}} · {{review.rows.length}} 款</h3>
      <p>{{layers.map(k=>layerText[k][0]).join('、')}}。已有制作记录和库存不变。</p>
      <p v-if="review.variables.length">新建变量　{{review.variables.map(v=>v.name+' = '+v.value).join('、')}}</p>
      <p class="warn" v-for="s in review.warnings" :key="s">{{s}}</p>
      <p v-for="s in review.boards" :key="s">{{s}}</p>
      <div class="pRow" v-for="row in rows" :key="row.key">
        <b>{{row.kind==='add'?'新增':row.kind==='missing'?'来源移出 · 保留':row.changes.length?'核对':'无差异'}}　{{row.title||'未命名'}}</b>
        <small v-if="mode==='apply'">来源　{{row.source}}</small>
        <div v-for="c in row.changes" :key="c.label" class="pPair">
          <small>{{c.label}}</small><span v-if="c.protect">保留 <b>{{c.local||'空白'}}</b>　来源 {{c.incoming||'空白'}}</span>
          <span v-else>{{c.local||'空白'}} → <b>{{c.incoming||'空白'}}</b></span>
        </div>
        <label class="pFlag warn" v-if="row.changes.some(c=>c.protect)||overrides.includes(row.key)">
          <input type="checkbox" v-model="overrides" :value="row.key" @change="preview()"/>本行也替换本稿已改字段
        </label>
      </div>
      <div class="pLine" v-if="review.rows.length>pageSize">
        <button :disabled="!page" @click="page--;top()">上一页</button>
        {{page+1}} / {{Math.ceil(review.rows.length/pageSize)}}
        <button :disabled="(page+1)*pageSize>=review.rows.length" @click="page++;top()">下一页</button>
      </div>
      <label v-if="review.replaces" class="pFlag warn"><input type="checkbox" v-model="ack"/>确认替换所选版图的位置和尺寸</label>
      <div class="pLine"><button @click="back">返回调整</button>
        <button class="primary" :disabled="review.replaces&&!ack" @click="apply">{{blank?'确认并新建配件稿':'确认写入配件'}}</button>
      </div>
    </div>
    <div v-else class="pForm">
      <h3>{{state==='remove'?'从个人库移除「'+active?.name+'」？':'解除这组配件在本稿中的引用？'}}</h3>
      <p v-if="state==='remove'">当前和上版快照都将移除。{{refs.length}} 份引用作品保留已有配件，仍可编辑和打印。</p>
      <p v-else>本稿的配件和版图仍会保留。可一次撤销。</p>
      <div class="pLine">
        <button @click="back">取消</button>
        <button v-if="state==='remove'" @click="download">先导出配件</button>
        <button class="danger" @click="state==='remove'?remove():detach()">{{state==='remove'?'确认移除配件':'确认解除配件引用'}}</button>
      </div>
    </div>
  </section>
</template>
<style scoped>
.parts150 {color:var(--ink);font-size:14px;line-height:1.55;overflow-wrap:anywhere}
.parts150 :is(.pSide,.pDetail,.pLine>*,.pFlag span) {min-width:0}
#app .parts150 :is(button,input,select,summary) {min-height:44px;min-width:44px}
#app .parts150 :is(input:not([type="checkbox"]),select) {display:block;min-width:0;width:100%;margin:0;font-size:15px}
#app .parts150 input[hidden] {display:none}
#app .parts150 input[type="checkbox"] {width:18px;height:18px;min-width:18px;min-height:18px;flex:none;accent-color:var(--green);margin:0}
#app .parts150 h3 {font-size:19px;line-height:1.45;margin:3px 0 5px}
#app .parts150 p {line-height:1.58;margin:7px 0}
#app .parts150 small {display:block;font-size:13px;color:var(--muted)}
#app .parts150 label {cursor:pointer;margin:0;color:var(--ink)}
#app .parts150 summary {cursor:pointer;color:var(--green);align-content:center;display:list-item}
.parts150 details {border-bottom:1px solid var(--line);margin:3px 0}
.pLine,.pFlag {display:flex;align-items:center;flex-wrap:wrap;gap:8px}
.pLine {padding:6px 0}
.pFlag {min-height:44px;flex-wrap:nowrap;padding:4px}
.pFlag:focus-within {outline:2px solid var(--green);outline-offset:-2px}
.pSource {background:#f0f6f3;border-bottom:1px solid var(--line);padding:8px 18px}
.pLine.pTitle>:first-child,.pSource b {flex:1 1 120px}
.pEmpty {max-width:490px;text-align:center;margin:0 auto;padding:40px 20px}
.pSplit {display:grid;grid-template-columns:minmax(195px,26%) minmax(0,1fr)}
.pSide {background:#f8faf9;border-right:1px solid var(--line);padding:12px}
.pIndex {max-height:24dvh;overflow:auto}
#app .pIndex button {display:block;width:100%;border-color:transparent;text-align:left;background:transparent;padding:8px 12px;white-space:normal;overflow-wrap:anywhere}
#app .pIndex button:hover {background:#eff6f3}
#app .pIndex button[aria-pressed=true] {background:#dcefe8;color:#164b3d;box-shadow:inset 3px 0 var(--green)}
#app .pToggle {display:none}
.pProof {display:grid;justify-items:center;text-align:center;gap:7px;border-top:1px solid var(--line);margin-top:8px;padding-top:10px;grid-template-columns:minmax(0,1fr)}
.pProof canvas {max-width:100%;max-height:154px;object-fit:contain}
.pProof svg {width:100%;max-height:96px;background:#e5ecea;border-radius:6px}
.pDetail {padding:10px 20px 14px}
.pForm {max-width:656px;margin:0 auto;padding:16px 20px}
.pForm>label {display:grid;gap:4px;padding:6px 0}
.pForm>.pFlag {display:flex}
.pScroll {max-height:26dvh;overflow:auto}
.pModes {display:flex;gap:4px;background:var(--paper);border-radius:10px;padding:4px;margin:8px 0}
#app .pModes button {color:var(--muted);flex:1;background:transparent;padding-inline:4px;border-color:transparent}
#app .pModes button[aria-pressed=true] {background:white;border-color:var(--line);color:var(--green);font-weight:600;box-shadow:0 1px 2px #0a2b1d14}
.pTiles {display:grid;grid-template-columns:1fr 1fr;gap:7px;margin:10px 0}
.pTiles label {border:1px solid var(--line);border-radius:8px;padding:7px 10px}
.pTiles label:has(:checked) {background:#f1faf6;border-color:#9fc8ba}
.pTiles b,.pPair b {color:#195746}
.pPair {display:grid;grid-template-columns:minmax(0,1fr) minmax(0,2fr);gap:8px;padding:4px;align-items:center}
#app .parts150 .warn {background:#fff6e7;color:#78410b;padding:7px 10px}
#app .parts150 .report {background:#dcf2e8;color:#164c39;padding:8px 16px;margin:0}
.pRow {padding:8px;border-top:1px solid var(--line);background:#f4f9f7}
@media(max-width:720px){
  .pSplit {display:block}
  .pSource,.pSide,.pDetail,.pForm {padding:10px 12px}
  .pSide {border:0;border-bottom:1px solid var(--line)}
  .pSource b {flex-basis:100%}
  .pIndex {max-height:124px}
  .pIndex.single {display:none}
  .pSource:has(button:only-of-type) b {flex-basis:100px}
  .pModes:has(button:nth-child(2):last-child) {grid-template-columns:repeat(2,minmax(0,1fr))}
  .pProof:not(.pOpen) {display:none}
  #app .pToggle {display:block;width:100%;border:0;background:none;color:var(--green)}
  .pModes {display:grid;grid-template-columns:repeat(3,minmax(0,1fr))}
  #app .pModes button {font-size:13px}
  .pTiles label {padding:6px}
  #app .pTiles small {font-size:12px}
  .pLine button {flex:1 1 auto}
  .pRow .pPair {grid-template-columns:1fr;gap:2px}
}
</style>
