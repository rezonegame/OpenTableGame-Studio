<script setup lang="ts">
import { ref, computed, onMounted, shallowRef, watch, defineAsyncComponent } from "vue";
import { create, resolved, type Draft, type Piece } from "./model";
import { openLibrary, writeLibrary } from "./personalLibrary";
import { packCard, unpackCard, type Entry } from "./asset";
import { insertCard, collectCard, applyCardUpdate, cardChanges, detachCard, type CardEntry, type CardKey } from "./cardAsset";
import { output } from "./io";
import Library from "./Library.vue";
import Glyph from "./Glyph.vue";
import FacePreview from "./FacePreview.vue";

const CardSets=defineAsyncComponent(()=>import("./CardSets.vue"));
const PartAssets=defineAsyncComponent(()=>import("./PartAssets.vue"));
const BehaviorAssets=defineAsyncComponent(()=>import("./BehaviorAssets.vue"));
const StrategyAssets=defineAsyncComponent(()=>import("./StrategyAssets.vue"));
type Specialty="parts"|"behavior"|"strategy";
const props=defineProps<{d:Draft;docs:Draft[];origin:string;file?:File;blank?:boolean;sets?:string[];category?:Specialty;focusId?:string;collect?:boolean}>();
const emit=defineEmits<{close:[];done:[p:Piece,message:string];applied:[type:Specialty,message:string,id?:string];checkpoint:[]}>();
const panel=ref<HTMLDialogElement>(), picker=ref<HTMLInputElement>(), body=ref<HTMLElement>();
const tab=ref<"cards"|"links"|"media"|"sets"|Specialty>(props.category??(props.sets?"sets":"cards"));
const pendingAsset=shallowRef<File|undefined>(props.category?props.file:undefined);
const specific=computed(()=>tab.value==="parts"||tab.value==="behavior"||tab.value==="strategy");
const pendingSet=shallowRef<File|undefined>(props.sets?props.file:undefined);
async function storeEntries(next: Entry[]){
  if (busy.value) throw Error("正在保存，请稍后再试。");
  busy.value=true;
  try{
    raw=await writeLibrary(raw,next);
    entries.value=next;
  }finally{busy.value=false}
}
const query=ref(""), cursor=ref(""), page=ref(0), selection=ref<CardKey[]>([]);
const entries=shallowRef<Entry[]>([]), busy=ref(false), ready=ref(false);
const status=ref(""), error=ref("");
const action=ref<"browse"|"publish"|"remove"|"import"|"detach">("browse");
const incoming=shallowRef<CardEntry>();
const useShared=ref(false), usePile=ref(""), amount=ref(1), reverse=ref(false);
let raw="";
const origin=computed(()=>props.d.items.find(p=>p.id===props.origin && p.kind==="card"));
const partLinks=computed(()=>props.d.atlas?.tiles.filter(t=>t.partLink)??[]);
const setLinks=computed(()=>props.d.items.filter(p=>p.setLink));
const links=computed(()=>props.d.items.filter(p=>p.assetLink && p.kind==="card"));
const cards=computed(()=>entries.value.filter((r):r is CardEntry=>!!r.card));
const byId=computed(()=>new Map(cards.value.map(r=>[r.card.id,r])));
const owned=computed(()=>cards.value.find(r=>r.card.source.doc===props.d.id && r.card.source.item===origin.value?.id));
const catalogue=computed(()=>{
  const rows=tab.value==="links" ? links.value.map(p=>{
    const link=p.assetLink!, match=byId.value.get(link.id);
    return {id:p.id,title:p.title||"未命名卡牌",sub:!match?"来源不在本机":match.card.version>link.version?
      "可更新至 v"+match.card.version:match.card.version<link.version?"本稿版本较新":"已引用 v"+link.version,
      find:[p.pile,match?.name,match?.card.source.title].join(" "),p,entry:match};
  }) : cards.value.map(entry=>({id:entry.card.id,title:entry.name,
    sub:entry.card.source.title+" · v"+entry.card.version,find:entry.card.data.pile,p:undefined,entry}));
  const terms=query.value.trim().toLowerCase().split(/\s+/);
  return terms[0]?rows.filter(v=>terms.every(s=>[v.title,v.sub,v.find].join(" ").toLowerCase().includes(s))):rows;
});
const limit=24;
const results=computed(()=>catalogue.value.slice(page.value*limit,(page.value+1)*limit));
const picked=computed(()=>results.value.find(v=>v.id===cursor.value)??results.value[0]);
const target=computed(()=>picked.value?.p);
const chosen=computed(()=>incoming.value??picked.value?.entry);
const previous=computed(()=>chosen.value && byId.value.get(chosen.value.card.id));
const card=computed(()=>chosen.value?.card);
const affected=computed(()=>{
  const id=card.value?.id;
  return id ? props.docs.filter(d=>d.items.some(p=>p.assetLink?.id===id)).map(d=>d.title) : [];
});
const canCompare=computed(()=>!!(target.value?.assetLink && card.value && target.value.assetLink.version<=card.value.version));
const newer=computed(()=>canCompare.value && target.value!.assetLink!.version<card.value!.version);
const changes=computed(()=>canCompare.value?cardChanges(props.d,target.value!,chosen.value!):[]);
// Build a small detached display model. Previewing cannot touch the active game.
const preview=computed(()=>{
  if(!chosen.value) return;
  const d=create(1);
  const p=insertCard(d,chosen.value,false);
  if(reverse.value && p.back) p.layout=p.back;
  return {d,p};
});
const publishedChanges=computed(()=>{
  if(!incoming.value || !previous.value)return [];
  const d=create(1);
  return cardChanges(d,insertCard(d,previous.value,true),incoming.value);
});
const hasForm=computed(()=>tab.value==="cards" && action.value==="browse" && !!chosen.value);
const invalidCount=computed(()=>!Number.isInteger(amount.value)||amount.value<1||amount.value>99);
function reset(){
  reverse.value=useShared.value=false;
  amount.value=card.value?.data.n??1;
  usePile.value=card.value?.data.pile??"";
  selection.value=changes.value.filter(c=>c.changed&&!c.edited).map(c=>c.key);
}
watch([picked,chosen],reset,{immediate:true});
watch(query,()=>{cursor.value="";page.value=0},{flush:"sync"});
function clear(){error.value=status.value=""}
function browse(){
  clear();
  action.value="browse";
  incoming.value=undefined;
}
function select(id:string){
  const i=catalogue.value.findIndex(r=>r.id===id);
  page.value=i<0?0:Math.floor(i/limit);
  cursor.value=id;
}
function view(t:typeof tab.value,id=""){
  browse();
  const reload=tab.value==="media" && t!=="media";
  tab.value=t;
  query.value="";
  select(id);
  if(body.value)body.value.scrollTop=0;
  if(reload)void refresh();

}
function close(){
  if(busy.value)return;
  panel.value?.close();
}
function fail(e:unknown){
  error.value=e instanceof SyntaxError?"文件格式不完整，请检查原文件。":e instanceof Error?e.message:String(e);
}
async function refresh(){
  busy.value=true;
  clear();
  try {
    const data=await openLibrary();
    raw=data.raw;
    entries.value=data.entries;
    ready.value=true;

  } catch(e){ready.value=false; fail(e)}
  finally{busy.value=false}
}
async function check(){
  const next=await openLibrary();
  if(next.raw!==raw) throw Error("个人库已有变化，请重新载入后核对。");
}
async function guard(run:()=>Promise<void>){
  if(busy.value)return;
  busy.value=true;
  clear();
  try{await run()} catch(e){fail(e)} finally{busy.value=false}
}
function publish(){
  if(!origin.value)return;
  clear();
  try{
    const next=collectCard(props.d,origin.value,owned.value?.card);
    view("cards",next.card.id);
    incoming.value=next;
    action.value="publish";
  }catch(e){fail(e)}
}
async function readFile(file?:File){
  if(!file)return;
  await guard(async()=>{
    const next=unpackCard(await file.text());
    const old=byId.value.get(next.card.id);
    if(old && JSON.stringify(old)===JSON.stringify(next)){
      view("cards",next.card.id);
      status.value="这份资产已在个人库中。";
      return;
    }
    if(old && (next.card.version<=old.card.version ||
       old.card.source.doc!==next.card.source.doc || old.card.source.item!==next.card.source.item)){
      next.card.id=crypto.randomUUID();
      next.name+=" · 导入副本";
      next.card.source.doc=crypto.randomUUID();
    }
    view("cards",next.card.id);
    incoming.value=next;
    action.value="import";
    if(old && old.card.id!==next.card.id)
      status.value="本机已有其他版本，将另存一份。原资产和引用关系保持不变。";
  });
}
function saveAsset(){
  const item=incoming.value;
  if(!item)return;
  void guard(async()=>{
    const list=previous.value?entries.value.map(r=>r.card?.id===item.card.id?item:r):[item,...entries.value];
    raw=await writeLibrary(raw,list);
    entries.value=list;
    view("cards",item.card.id);
    status.value="已存入个人库 · "+item.name+" v"+item.card.version+"。引用此牌的作品可自行选择更新。";
  });
}
function remove(){
  const item=chosen.value;
  if(!item)return;
  void guard(async()=>{
    const list=entries.value.filter(r=>r!==item);
    raw=await writeLibrary(raw,list);
    entries.value=list;
    view("cards");
    status.value="已从个人库移除。已有卡牌仍可编辑和打印。";
  });
}
function saveFile(){
  const item=chosen.value;
  if(!item)return;
  void guard(async()=>{
    if(await output(item.name+"-v"+item.card.version+".card","json",packCard(item)))
      status.value="已提交导出。另一台设备可在「个人资料库 → 卡牌资产」中导入。";
  });
}
function insert(linked:boolean){
  const item=chosen.value;
  if(!item || invalidCount.value)return;
  void guard(async()=>{
    await check();
    emit("checkpoint");
    const p=insertCard(props.d,item,linked);
    p.n=amount.value;
    p.pile=usePile.value.trim();
    if(useShared.value)p.price=null;
    emit("done",p,linked?"已引用卡牌。可从「核对引用」查看来源和更新。":"已复制卡牌，可独立修改。");
  });
}
function sync(){
  const p=target.value, item=chosen.value;
  if(!p || !item || !canCompare.value)return;
  void guard(async()=>{
    const before=JSON.stringify(changes.value);
    await check();
    if(before!==JSON.stringify(cardChanges(props.d,p,item)))throw Error("本稿已改变，请重新核对差异。");
    emit("checkpoint");
    applyCardUpdate(props.d,p,item,selection.value);
    emit("done",p,"已核对 v"+item.card.version+"，接收 "+selection.value.length+" 项。未勾选的内容保留本稿值。");
  });
}
function detach(){
  const p=target.value;
  if(!p)return;
  emit("checkpoint");
  detachCard(p);
  emit("done",p,"已解除引用。卡牌保留在本稿，可撤销。");
}
onMounted(async()=>{
  panel.value?.showModal();
  await refresh();
  if(!ready.value)return;
  if(props.sets||props.category)return;
  if(props.file) await readFile(props.file);
  else if(origin.value?.assetLink)view("links",origin.value.id);
  else if(owned.value)select(owned.value.card.id);

});
</script>
<template>
  <dialog class="assetDesk" :class="{specialty:specific}" aria-label="个人资料库" ref="panel" @close="emit('close')" @cancel="busy && $event.preventDefault()">
    <div class="assetHead">
      <Glyph :i="tab==='parts'?7:specific?11:1" :data-tone="specific&&tab!=='parts'?'test':'make'" />
      <strong>个人资料库</strong>
      <span :title="d.title">{{blank?(tab==='strategy'?'本机收藏':'确认使用后新建作品'):d.title}}</span>
      <button aria-label="关闭个人资料库" :disabled="busy" @click="close">×</button>
    </div>
    <div class="assetTabs" :class="{local:!blank}" v-if="action==='browse'" role="group" aria-label="资产类型">
      <button :aria-pressed="tab==='cards'" :disabled="busy" @click="view('cards',owned?.card.id)">卡牌资产</button>
      <button :aria-pressed="tab==='sets'" :disabled="busy" @click="view('sets')">整组资产</button>
      <button :aria-pressed="tab==='parts'" :disabled="busy" @click="view('parts')">配件资产</button>
      <button :aria-pressed="tab==='behavior'" :disabled="busy" @click="view('behavior')">行为资产</button>
      <button :aria-pressed="tab==='strategy'" :disabled="busy" @click="view('strategy')">策略资产</button>
      <button v-if="!blank" :aria-pressed="tab==='links'" :disabled="busy" @click="view('links',origin?.id)">本稿引用 {{links.length+partLinks.length+setLinks.length}}</button>
      <button :aria-pressed="tab==='media'" :disabled="busy" v-if="!blank" @click="view('media')">模板与图片</button>
    </div>
    <div class="assetAlert" v-if="error" role="alert">
      {{error}} <button :disabled="busy" @click="browse();refresh()">重新载入</button>
    </div>
    <p class="assetReport" v-else-if="status" role="status">{{status}}</p>
    <div class="assetBody" ref="body">
      <div class="assetMedia" v-if="tab==='media'"><Library :d="d"/></div>
      <PartAssets v-else-if="tab==='parts' && ready" :entries="entries" :store="storeEntries" :d="d" :docs="docs"
        :origin="category==='parts'?focusId:partLinks[0]?.id" :blank="blank" :file="category==='parts'?pendingAsset:undefined" :check="check"
        @read="pendingAsset=undefined" @done="(s,id)=>emit('applied','parts',s,id)" @checkpoint="emit('checkpoint')"
        @top="body?.scrollTo(0,0)" />
      <StrategyAssets v-else-if="tab==='strategy' && ready" :entries="entries" :store="storeEntries" :d="d"
        :origin="category==='strategy'?focusId:undefined" :start-collect="category==='strategy' && collect" :blank="blank" :file="category==='strategy'?pendingAsset:undefined" :check="check"
        @read="pendingAsset=undefined" @done="(s,id)=>emit('applied','strategy',s,id)" @checkpoint="emit('checkpoint')"
        @top="body?.scrollTo(0,0)" />
      <BehaviorAssets v-else-if="tab==='behavior' && ready" :entries="entries" :store="storeEntries" :d="d" :docs="docs"
        :origin="category==='behavior'?focusId:undefined" :start-collect="category==='behavior' && collect" :blank="blank" :file="category==='behavior'?pendingAsset:undefined" :check="check"
        @read="pendingAsset=undefined" @done="(s,id)=>emit('applied','behavior',s,id)" @checkpoint="emit('checkpoint')"
        @top="body?.scrollTo(0,0)" />
      <CardSets v-else-if="tab==='sets' && ready" :entries="entries" :store="storeEntries" :d="d" :docs="docs"
        :origin="origin" :selection="sets" :blank="blank" :file="pendingSet" :check="check"
        @read="pendingSet=undefined" @done="(p,s)=>emit('done',p,s)" @checkpoint="emit('checkpoint')"
        @top="body?.scrollTo(0,0)" />
      <template v-else-if="ready">
        <div v-if="action==='browse' && tab==='cards'" class="assetSource">
          <div>
            <small>{{owned?'来自当前卡牌 · 已入库 v'+owned.card.version:blank?'本机收藏':'当前卡牌'}}</small>
            <b>{{origin?(origin.title || '未命名卡牌'):blank?'选牌后可直接新建作品':'先在作品里选择一张卡牌'}}</b>
          </div>
          <button v-if="origin" :disabled="busy" :class="{primary:!cards.length}" @click="publish">{{owned?'发布新版':'存入个人库'}}</button>
          <button :disabled="busy" @click="picker?.click()">导入资产</button>
          <input hidden type="file" accept=".json" ref="picker" aria-label="选择卡牌资产文件"
            @change="e=>{const el=e.target as HTMLInputElement;readFile(el.files?.[0]);el.value=''}" />
        </div>
        <div v-if="tab==='links' && action==='browse' && (setLinks.length||partLinks.length)" class="linkedKinds">
          <b>本稿的关联</b>
          <button v-if="setLinks.length" @click="view('sets')">核对整组 · {{setLinks.length}} 款牌</button>
          <button v-if="partLinks.length" @click="view('parts')">核对配件 · {{partLinks.length}} 款</button>
          <small v-if="links.length">下方是单张引用的卡牌</small>
        </div>
        <div v-if="action==='browse' && !(tab==='cards'? cards.length:links.length)" class="assetEmpty" v-show="tab!=='links'||!(setLinks.length||partLinks.length)">
          <b>{{tab==='cards'?'把一张常用牌留给下一款游戏':'这份作品还没有引用卡牌'}}</b>
          <p>{{tab==='cards'?'在「卡牌设计」中选择一张牌存入个人库。其他游戏可以复制这张牌，也可以引用它，再逐项接收修改。':'从卡牌资产中选择「引用到本稿」，以后在这里对比新版，保留自己的费用、张数或排版。'}}</p>
          <button v-if="tab==='links'" @click="view('cards')">选择卡牌资产</button>
        </div>
        <div v-else class="assetWork" :class="{reviewing:action!=='browse'}">
          <div class="assetIndex" v-if="action==='browse'" :class="{single:catalogue.length===1&&!query}">
            <input type="search" aria-label="搜索卡牌资产" placeholder="搜卡名、牌堆、游戏" v-model="query" />
            <p v-if="!results.length">没有匹配项。<button @click="query=''">清除筛选</button></p>
            <div class="assetRows" v-else>
              <button v-for="r in results" :key="r.id" @click="cursor=r.id;clear()" :aria-pressed="picked?.id===r.id">
                <strong>{{r.title}}</strong><small>{{r.sub}}</small>
              </button>
            </div>
            <div v-if="catalogue.length>limit" class="assetLine">
              <button aria-label="上一页资产" :disabled="!page" @click="page--">‹</button>
              {{page+1}} / {{Math.ceil(catalogue.length/limit)}}
              <button aria-label="下一页资产" :disabled="(page+1)*limit>=catalogue.length" @click="page++">›</button>
            </div>
          </div>
          <div class="assetDetail" v-if="action==='remove'||action==='detach'">
            <h3>{{action==='remove'?'从个人库移除':'解除本稿引用'}}「{{action==='remove'?chosen?.name:target?.title}}」？</h3>
            <p v-if="action==='remove'">本机有 {{affected.length}} 份文档引用这张牌。已插入的内容、排版和图片都会保留。移除后将无法再从这里接收更新，建议先导出资产。</p>
            <p v-else>保留当前卡牌及排版，以后独立修改。可在工作台撤销这次操作。</p>
            <div class="assetLine">
              <button :disabled="busy" @click="browse">取消</button>
              <button v-if="action==='remove'" :disabled="busy" @click="saveFile">导出资产</button>
              <button class="assetDanger" :disabled="busy" @click="action==='remove'?remove():detach()">{{action==='remove'?'确认移除':'确认解除'}}</button>
            </div>
          </div>
          <div class="assetDetail" v-else-if="chosen && card && preview">
            <h3 v-if="action!=='browse'">{{action==='import'?'核对导入资产':previous?'发布资产新版':'存入个人库'}}</h3>
            <div class="assetOverview">
              <div class="assetProof">
                <div class="assetPaper" :style="{aspectRatio:preview.p.layout?preview.p.layout.width+'/'+preview.p.layout.height:'63/88'}">
                  <FacePreview v-if="preview.p.layout" :d="preview.d" :p="preview.p" />
                  <template v-else><b>{{preview.p.title}}</b><p>{{resolved(preview.d,preview.p)}}</p></template>
                </div>
                <button v-if="card.data.back" @click="reverse=!reverse">{{reverse?'查看正面':'查看背面'}}</button>
              </div>
              <div>
                <small>{{card.source.title}} · v{{card.version}}</small>
                <h3>{{chosen.name}}</h3>
                <p class="assetMeta">{{card.data.pile||'主牌堆'}} · 价格 {{card.data.price}} · {{card.data.n}} 张</p>
                <p class="assetText">{{card.data.text || '尚未填写效果'}}</p>
                <details v-if="affected.length"><summary>{{affected.length}} 份本机文档引用</summary>{{affected.join('、')}}</details>
                <div v-if="hasForm" class="assetLine">
                  <button :disabled="busy" @click="saveFile">导出资产</button>
                  <button :disabled="busy" @click="action='remove';clear()">移除</button>
                </div>
              </div>
            </div>
            <template v-if="action!=='browse'">
              <p v-if="!previous">正背面和所用图片一起保存。保留价格表达式，其他设计变量按当前值写入。不会带入原游戏的库存、制作进度和试玩记录。</p>
              <template v-else>
                <h4>个人库 v{{previous.card.version}} → v{{card.version}}</h4>
                <p v-if="!publishedChanges.length">牌面和数值均无变化，无需发布。</p>
                <p v-else>只更新个人库。其他游戏仍保留原卡，直到你逐项确认。</p>
                <div v-for="r in publishedChanges" :key="r.key" class="assetDiff">
                  <b>{{r.label}}</b><span>{{r.local}}</span><strong>→ {{r.incoming}}</strong>
                </div>
              </template>
              <div class="assetLine assetButtons">
                <button :disabled="busy" @click="browse">取消</button>
                <button class="primary" :disabled="busy||!!previous&&!publishedChanges.length&&action!=='import'" @click="saveAsset">{{action==='import'?'确认导入':previous?'确认发布 v'+card.version:'确认存入'}}</button>
              </div>
            </template>
            <template v-else-if="hasForm">
              <div class="assetInsert">
                <label>放入牌堆<input v-model="usePile" placeholder="主牌堆" aria-label="放入牌堆"/></label>
                <label>基础张数<input type="number" min="1" max="99" aria-label="插入张数" v-model.number="amount"/></label>
              </div>
              <label class="assetCheck"><input type="checkbox" v-model="useShared"/>使用{{blank?'新稿':'本稿'}}共享价格（{{d.price}}）</label>
              <p v-if="invalidCount" role="alert">请填写 1 到 99 之间的整数。</p>
              <div class="assetLine assetButtons">
                <button class="primary" :disabled="busy||invalidCount" @click="insert(false)">{{blank?'复制并新建':'复制到本稿'}}</button>
                <button :disabled="busy||invalidCount" @click="insert(true)">{{blank?'引用并新建':'引用到本稿'}}</button>
              </div>
              <small>复制后独立编辑。引用可逐项接收新版，改动前会让你确认。</small>
            </template>
            <template v-else-if="target?.assetLink">
              <h4>本稿 v{{target.assetLink.version}} · 个人库 v{{card.version}}</h4>
              <p v-if="!canCompare">本稿版本较新，已保留本稿。请导入较新的资产。</p>
              <template v-else>
                <p v-if="!changes.length">本稿与个人库一致。</p>
                <p v-else>勾选要接收的字段，本稿改过的内容默认保留。<template v-if="target.templateId">接收正面排版会解除模板。</template><template v-if="target.countLink">接收张数会覆盖公式。</template></p>
                <label class="assetDiff" v-for="r in changes" :key="r.key">
                  <b><input type="checkbox" :aria-label="'接收'+r.label" :value="r.key" v-model="selection"/>{{r.label}}</b>
                  <span :class="{protected:r.edited}"><small>{{r.edited?'本稿已改':'本稿'}}</small>{{r.local}}</span>
                  <strong><small>{{r.changed?'新版':'个人库'}}</small>{{r.incoming}}</strong>
                </label>
              </template>
              <div class="assetLine assetButtons receive">
                <button v-if="canCompare && (changes.length||newer)" class="primary" :disabled="busy||(!selection.length&&!newer)" @click="sync">{{selection.length?'接收 '+selection.length+' 项':'保留本稿并记为已核对'}}</button>
                <button :disabled="busy" @click="action='detach';clear()">解除引用</button>
              </div>
            </template>
          </div>
          <div v-else-if="target" class="assetDetail">
            <h3>{{target.title}} · v{{target.assetLink?.version}}</h3>
            <p>本机没有对应资产。卡牌内容和图片仍可编辑、打印。导入同一份资产后可再次核对。</p>
            <div class="assetLine">
              <button @click="view('cards')">去导入资产</button>
              <button @click="action='detach'">解除引用</button>
            </div>
          </div>
        </div>
      </template>
    </div>
  </dialog>
</template>
<style scoped>
#app .assetDesk {width:min(838px,96vw);max-height:92dvh;padding:0;border:1px solid var(--line);border-radius:16px;color:var(--ink);background:white;overflow:hidden;font-size:14px;line-height:1.55}
@media(min-width:721px){
  #app .assetDesk.specialty {width:min(950px,96vw)}
}
.linkedKinds {display:flex;align-items:center;gap:10px;flex-wrap:wrap;padding:12px 18px;background:#f0f6f3;border-bottom:1px solid var(--line)}
#app .assetDesk[open] {display:flex;flex-direction:column}
.assetHead,.assetTabs,.assetLine,.assetSource,.assetAlert {display:flex;align-items:center;gap:8px}
.assetHead {padding:12px 20px;border-bottom:1px solid var(--line)}
.assetHead strong {font-size:18px;flex:none}
.assetHead span {white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:var(--muted);margin-left:6px}
.assetHead .glyph {width:32px;height:32px;padding:6px;border-radius:9px}
#app .assetHead button {margin-left:auto;min-width:44px;padding-inline:6px;font-size:20px}
.assetTabs {gap:clamp(10px,2vw,22px);padding:0 20px;border-bottom:1px solid var(--line)}
#app .assetTabs button {border:0;border-radius:0;background:white;min-height:46px;padding:0 2px;color:var(--muted);font-weight:600}
#app .assetTabs button[aria-pressed=true] {box-shadow:inset 0 -3px var(--green);color:var(--green)}
#app .assetDesk :is(h3,h4,p,small,strong,span,b,summary) {overflow-wrap:anywhere}
#app .assetDesk h3 {font-size:19px;margin:3px 0 6px}
#app .assetDesk h4 {font-size:15px;margin:18px 0 3px}
#app .assetDesk p {margin:6px 0;line-height:1.65}
#app .assetDesk small {color:var(--muted);display:block;font-size:13px}
#app .assetDesk input:not([type=checkbox]) {margin:0;width:100%;min-width:0;min-height:44px;font-size:15px}
#app .assetDesk input[hidden] {display:none}
#app .assetDesk input[type=checkbox] {margin:0 7px 0 0;vertical-align:middle;accent-color:var(--green);width:18px;height:18px}
#app .assetDesk label {margin:0;cursor:pointer}
#app .assetDesk summary {cursor:pointer;min-height:30px;color:var(--green)}
#app .assetDesk button {min-height:38px}
#app .assetDesk button.primary {font-weight:600}
.assetAlert,#app .assetReport {padding:8px 20px;background:#e5f4ef;color:#104738;margin:0;overflow-wrap:anywhere}
.assetAlert {background:#fff3e0;color:#7c340f;flex-wrap:wrap}
.assetBody {overflow:auto;min-height:0;overscroll-behavior:contain}
.assetSource {padding:13px 20px;background:#f0f6f3;border-bottom:1px solid var(--line)}
.assetSource>div {min-width:0;flex:1}
.assetSource b {font-size:15px}
.assetSource button {flex:none}
.assetEmpty {max-width:475px;margin:0 auto;padding:50px 24px;text-align:center}
.assetEmpty b {font-size:18px}
.assetMedia {padding:18px 24px}
.assetWork {display:grid;grid-template-columns:252px minmax(0,1fr);min-height:350px}
.assetWork.reviewing {display:block;max-width:650px;margin:0 auto;min-height:0}
.assetIndex {padding:17px 12px;border-right:1px solid var(--line);background:#fafbfb;min-width:0}
.assetRows {overflow:auto;max-height:42dvh;padding:4px 0}
#app .assetRows button {width:100%;padding:10px 12px;display:grid;gap:3px;justify-items:start;grid-template-columns:minmax(0,1fr);text-align:left;border:0;background:transparent;margin-top:3px}
#app .assetRows button:hover {background:#edf2f0}
#app .assetRows button[aria-pressed=true] {background:#ddefe8;box-shadow:inset 3px 0 var(--green);color:#104738}
.assetDetail {padding:20px 24px;min-width:0}
.assetOverview {display:grid;grid-template-columns:136px minmax(0,1fr);gap:18px;align-items:center;padding-bottom:16px;border-bottom:1px solid var(--line)}
.assetProof {display:grid;gap:8px;justify-items:center;background:#eaf0ed;padding:14px;border-radius:9px}
.assetPaper {background:white;width:100%;position:relative;box-shadow:0 1px 4px #123d3633;overflow:hidden;border-radius:4px;color:#183734}
.assetPaper b {display:block;font-size:13px;border-top:4px solid var(--green);padding:6px 7px 0}
#app .assetDesk .assetPaper p {font-size:11px;padding:0 7px;line-height:1.4}
.assetText {white-space:pre-wrap;max-height:140px;overflow:auto}
.assetMeta {color:var(--green);font-weight:600}
.assetLine {flex-wrap:wrap}
.assetLine button {min-width:44px}
.assetButtons {margin:12px 0 6px}
.assetInsert {display:grid;grid-template-columns:minmax(0,1fr) 105px;gap:10px;margin-top:14px}
#app .assetInsert label {color:var(--muted);font-size:13px;display:grid;gap:4px}
#app .assetCheck {display:flex;align-items:center;min-height:44px;font-size:14px}
#app .assetDesk .assetDiff {display:grid;grid-template-columns:1fr 1.4fr 1.4fr;gap:10px;align-items:center;border-bottom:1px solid var(--line);padding:12px 3px;font-size:14px;white-space:pre-wrap}
.assetDiff strong {color:var(--green)}
#app .assetDesk .assetDiff .protected small {color:#865318;font-weight:600}
#app .assetDesk::backdrop {background:rgb(10 33 34 / 35%)}
#app .assetDesk button:focus-visible {outline:2px solid #a75e14;outline-offset:-2px}
#app .assetDesk :is(.assetTabs,.assetHead) {flex:none}
#app .assetDesk .assetHead button {background:transparent;border:0}
#app .assetDesk .assetHead button:hover {background:var(--paper)}
.assetDesk .assetDetail .assetLine:not(.assetButtons) button:not(.assetDanger) {color:#3d5853}
.assetDesk .assetProof button {background:white}
.assetRows button strong,.assetRows button small {max-width:100%}
#app .assetDesk .assetDiff b {min-height:22px}
.assetDesk .assetDetail .assetText {scrollbar-width:thin}
#app .assetDesk .assetDiff:has(:checked) {background:#f2f8f5}
#app .assetDesk .assetDanger {color:#982f18;border-color:#c48170}
@media (pointer:coarse),(max-width:900px) {
  #app .assetDesk button,#app .assetDesk summary {min-height:44px}
}
@media(max-width:400px){
  #app .assetDesk .assetTabs{gap:2px;padding-inline:8px}
  #app .assetDesk .assetTabs button{padding-inline:2px;font-size:12px}
}
@media (max-width:720px) {
  #app .assetDesk {width:100vw;max-width:100vw;max-height:100dvh;border:0;border-radius:0;height:100dvh}
  .assetWork {display:block}
  .assetIndex.single {display:none}
  .assetDetail .receive {position:sticky;bottom:0;padding:6px 0;background:white;box-shadow:0 -4px 0 white}
  .assetBody {scroll-padding-bottom:66px}
  .assetHead,.assetDetail,.assetMedia,.assetSource,.assetIndex {padding:12px 14px}
  .assetHead {padding-block:6px}
  .assetRows {max-height:140px}
  .assetSource {flex-wrap:wrap;gap:6px}
  .assetSource>div {flex-basis:100%}
  .assetSource b {display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  #app .assetSource small {display:inline;margin-right:6px}
  .assetTabs {padding:0 12px;justify-content:space-between;gap:4px}
  #app .assetDesk .assetTabs {display:grid;grid-template-columns:repeat(12,minmax(0,1fr));width:100%;gap:0}
  #app .assetTabs button {grid-column:span 4;min-height:44px;line-height:1.25;white-space:normal}
  #app .assetTabs:not(.local) button:nth-child(n+4) {grid-column:span 6}
  #app .assetTabs.local button:nth-child(-n+4) {grid-column:span 3}
  #app .assetTabs button[aria-pressed=true] {background:#edf6f1}
  #app .assetTabs button {font-size:13px}
  .assetIndex {border-right:0;border-bottom:1px solid var(--line)}
  .assetOverview {grid-template-columns:90px minmax(0,1fr);gap:12px}
  .assetProof {padding:6px}
  #app .assetProof button {font-size:12px;padding:3px}
  .assetLine {gap:6px}
  #app .assetDesk button {padding-inline:9px}
  #app .assetDesk .assetTabs button {padding-inline:2px}
  #app .assetDesk .assetDiff {grid-template-columns:1fr 1fr}
  .assetDiff b {grid-column:1/-1}
}
</style>
