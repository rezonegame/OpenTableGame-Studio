<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch } from "vue";
import type { Draft } from "./model";
import type { Entry } from "./asset";
import { stacks } from "./engine";
import { output } from "./io";
import {
  behaviorDefaults, cardDefault, collectBehavior, describeBehavior, packBehavior, previewBehavior,
  requiredCards, requiredResources, unpackBehavior, type BehaviorEntry, type BehaviorMapping, type PhasePick,
} from "./behaviorAsset";

const props=defineProps<{
  d:Draft; docs:Draft[]; entries:Entry[]; origin?:string; blank?:boolean; file?:File; startCollect?:boolean;
  store:(next:Entry[])=>Promise<void>; check:()=>Promise<void>;
}>();
const emit=defineEmits<{checkpoint:[]; done:[message:string,id?:string]; top:[]; read:[]}>();
const state=ref<"list"|"collect"|"save"|"preview"|"remove">("list");
const message=ref(""), error=ref(""), busy=ref(false), fileInput=ref<HTMLInputElement>();
const selected=ref(""), query=ref("");
const library=computed(()=>props.entries.filter((r):r is BehaviorEntry=>!!r.behavior));
const filtered=computed(()=>{
  const q=query.value.toLowerCase().trim();
  return q ? library.value.filter(r=>[r.name,r.behavior.source.title,
    ...r.behavior.script.phases.flatMap(p=>[p.name,...p.moves.map(m=>m.name)])]
    .some(t=>t.toLowerCase().includes(q))) : library.value;
});
const active=computed(()=>filtered.value.find(v=>v.behavior.id===selected.value)??filtered.value[0]);
const incoming=shallowRef<BehaviorEntry>();
const mapping=ref<BehaviorMapping>();
const plan=shallowRef<ReturnType<typeof previewBehavior>>();
const stages=computed(()=>props.d.sequence?.phases??[]);
const source=computed(()=>state.value==="save"?incoming.value:active.value);
const b=computed(()=>source.value?.behavior);
const extras=computed(()=>!!(b.value?.script.floors?.length || b.value?.script.triggers?.length || b.value?.script.recycle?.length));
const table=computed(()=>stacks(props.d));
const cards=computed(()=>b.value?requiredCards(b.value):[]);
const required=computed(()=>b.value?requiredResources(b.value,mapping.value?.extras):new Set<string>());
const mandatory=computed(()=>new Set(b.value?requiredCards(b.value,false).map(c=>c.id):[]));
const display=computed(()=>state.value==="preview"?plan.value?.summary:b.value?describeBehavior(b.value):[]);
const savable=computed(()=>stages.value.some(p=>p.bid||p.moves.length));
const name=ref(""), fromFile=ref(false);
const chosen=ref<Set<string>>(new Set());
const picks=computed(()=>{
  const list:PhasePick[]=[];
  stages.value.forEach((p,stage)=>{
    if (p.bid) {
      if (chosen.value.has(stage+":bid"))list.push({stage});
    } else {
      const actions=p.moves.flatMap((_,i)=>chosen.value.has(stage+":"+i)?[i]:[]);
      if (actions.length)list.push({stage,actions});
    }
  });
  return list;
});
function groupKeys(i:number){
  const p=stages.value[i];
  return p.bid?[i+":bid"]:p.moves.map((_,j)=>i+":"+j);
}
function toggle(i:number){
  const keys=groupKeys(i), all=keys.every(k=>chosen.value.has(k));
  for(const key of keys)all?chosen.value.delete(key):chosen.value.add(key);
}
function jump(){nextTick(()=>emit("top"))}
function clear(){message.value=error.value=""}
function fail(e:unknown){
  error.value=e instanceof SyntaxError?"文件内容不完整，请检查格式。":e instanceof Error?e.message:String(e);
  jump();
}
function back(){
  clear();state.value="list";plan.value=undefined;incoming.value=undefined;jump();
}
function select(id:string){selected.value=id;back()}
function reset(){
  clear();
  mapping.value=active.value?behaviorDefaults(props.d,active.value.behavior):undefined;
}
watch(active,reset,{immediate:true,flush:"sync"});
function changeDeck(i:number){
  const map=mapping.value!;
  cards.value.forEach((c,j)=>{
    if(c.deck===i) map.cards[j]=cardDefault(c,table.value.get(map.decks[i]));
  });
}
function collect(){
  clear();
  const [i,j]=(props.origin??"").split(":").map(Number);
  const index=stages.value[i]?.moves.length || stages.value[i]?.bid?i:stages.value.findIndex(p=>p.bid||p.moves.length);
  const p=stages.value[index];
  if(!p)return;
  const action=p.moves[j];
  chosen.value=new Set(action?[index+":"+j]:groupKeys(index));
  name.value=action?.name??p.name;
  state.value="collect";fromFile.value=false;jump();
}
function prepare(){
  clear();
  try {
    incoming.value=collectBehavior(props.d,picks.value,name.value);
    state.value="save";jump();
  }catch(e){fail(e)}
}
let disposed=false;
onBeforeUnmount(()=>{disposed=true});
async function guard(fn:()=>Promise<void>){
  if (busy.value)return;
  busy.value=true;clear();
  try{await fn()}catch(e){fail(e)}finally{busy.value=false}
}
function read(file:File){
  void guard(async()=>{
    const value=unpackBehavior(await file.text());
    const found=library.value.find(r=>r.behavior.id===value.behavior.id);
    if (found && packBehavior(found)===packBehavior(value)){
      query.value="";select(found.behavior.id);message.value="这份行为资产已在个人库中。";return;
    }
    fromFile.value=true;
    if(found) {
      value.behavior.id=crypto.randomUUID();
      value.name+=" · 导入副本";
      message.value="存在同一标识的另一份内容，将保存为独立副本。";
    }
    incoming.value=value;state.value="save";jump();
  });
}
function save(){
  const r=incoming.value;
  if (!r)return;
  void guard(async()=>{
    await props.store([r,...props.entries]);
    query.value="";select(r.behavior.id);
    message.value="已存入「"+r.name+"」。可以切换到另一款游戏复用。";
  });
}
function remove(){
  const r=active.value;
  if (!r)return;
  void guard(async()=>{
    await props.store(props.entries.filter(e=>e.behavior?.id!==r.behavior.id));
    back();message.value="已移除。此前写入的行动仍保留在各自作品中。";
  });
}
function download(){
  const r=active.value;
  if(!r)return;
  void guard(async()=>{
    if (await output(r.name+".behavior","json",packBehavior(r)))message.value="已提交导出。";
  });
}
function preview(){
  if(!active.value || !mapping.value)return;
  clear();
  try{
    plan.value=previewBehavior(props.d,active.value,mapping.value);
    state.value="preview";jump();
  }catch(e){fail(e)}
}
function apply(){
  const r=active.value, ready=plan.value;
  if(!r||!ready)return;
  void guard(async()=>{
    await props.check();
    if(disposed || ready!==plan.value || r!==active.value)return;
    emit("checkpoint");
    ready.commit(props.d);
    if(props.blank)props.d.title=r.name;
    emit("done",props.blank?"已用「"+r.name+"」创建作品。":"已写入「"+r.name+"」，可一次撤销。",ready.origin);
  });
}
onMounted(()=>{
  if(props.file){read(props.file);emit("read")}
  else if(props.startCollect && savable.value)collect();
});
</script>
<template>
  <section class="behaviors" aria-label="行为资产" :aria-busy="busy">
    <p v-if="error" class="warn" role="alert">{{error}}</p>
    <p v-else-if="message" class="behaviorNotice" role="status">{{message}}</p>
    <div class="sourceLine" v-if="state==='list'">
      <b>{{savable?'选取本稿行动，留给下一款游戏':'复用其他游戏的行动与阶段'}}</b>
      <button v-if="savable" :disabled="busy" :class="{primary:!library.length}" @click="collect">存为行为资产</button>
      <button :disabled="busy" @click="fileInput?.click()">导入行为</button>
      <input type="file" hidden accept=".json" ref="fileInput" aria-label="选择行为文件"
        @change="e=>{const el=e.target as HTMLInputElement;if(el.files?.[0])read(el.files[0]);el.value=''}"/>
    </div>

    <div v-if="state==='list'&&!library.length" class="empty">
      <h3>先试着复用一次交易</h3>
      <p>例如把「支付金币，获得货物」存下来。在另一款游戏中，把金币对应到体力、货物对应到木材，试试同一条交换规则。</p>
      <p>{{savable?'可以只选一项行动，也可以连同几个阶段一起存入。':'在「机制编排」试用交易机制，或导入已有的行为资产文件。'}}</p>
    </div>

    <div v-else-if="state==='collect'" class="panel review">
      <h3>哪些行动值得再用？</h3>
      <p>可以跨阶段勾选。会带上相关资源、牌名与数量，保留原执行顺序。不会复制美术或推演记录。</p>
      <label class="pair"><b>行为名称</b><input aria-label="行为名称" v-model="name" placeholder="例如 进货与交付"/></label>
      <div class="pick" v-for="(p,i) in stages" :key="i">
        <div class="stageHeader"><b>{{i+1}}　{{p.name}}</b>
          <button v-if="p.moves.length" @click="toggle(i)">{{groupKeys(i).every(k=>chosen.has(k))?'取消整段':'选择整段'}}</button>
          <small v-else-if="!p.bid">空阶段</small>
        </div>
        <label v-if="p.bid" class="choice"><input type="checkbox" v-model="chosen" :value="i+':bid'"/>完整暗标</label>
        <label v-for="(m,j) in p.moves" :key="j" class="choice">
          <input type="checkbox" v-model="chosen" :value="i+':'+j" :aria-label="'选取行动 '+m.name"/>
          {{m.name}}
        </label>
      </div>
      <div class="buttons">
        <button @click="back">取消</button>
        <button class="primary" :disabled="!picks.length || !name.trim()" @click="prepare">核对行为</button>
        <small>已选 {{picks.length}} 个阶段中的 {{chosen.size}} 项</small>
      </div>
    </div>

    <div v-else-if="state==='remove'" class="panel review">
      <h3>从个人库移除「{{active?.name}}」？</h3>
      <p>已写入作品的行动仍可编辑。也可以先导出这份行为资产。</p>
      <div class="buttons">
        <button :disabled="busy" @click="back">取消</button>
        <button :disabled="busy" @click="download">导出行为</button>
        <button :disabled="busy" class="danger" @click="remove">确认移除行为</button>
      </div>
    </div>

    <div v-else :class="{browser:state==='list'}">
      <div class="index" :class="{single:library.length===1&&!query}" v-if="state==='list'">
        <input type="search" v-if="library.length>3" v-model="query" placeholder="搜名称、行动或来源" aria-label="查找行为"/>
        <div class="entries">
          <button v-for="r in filtered" :key="r.behavior.id" :aria-pressed="r===active" @click="select(r.behavior.id)">
            <b>{{r.name}}</b><small>{{r.behavior.script.phases.length}} 阶段 · {{r.behavior.script.resources.length}} 资源</small>
          </button>
          <small v-if="!filtered.length">没有匹配的行为。</small>
        </div>
      </div>
      <div v-if="source && b" class="panel" :class="{review:state!=='list'}">
        <small>{{state==='preview'?'将写入 '+(blank?'新作品':d.title):'来自 '+b.source.title+' · '+b.source.players+' 人'}}</small>
        <h3>{{source.name}}</h3>
        <div v-for="(p,i) in display" :key="i" class="phase">
          <div class="stageHeader"><b>{{p.name}}</b><small>{{p.order}}</small></div>
          <div class="effect" v-for="(m,j) in p.actions" :key="j"><strong>{{m.name}}</strong><span>{{m.detail}}</span></div>
        </div>
        <template v-if="state==='save'">
          <h4>随行为保存</h4>
          <p>{{b.script.resources.map(r=>r.name).join('、') || '无需数值资源'}}{{b.script.hand?' · 手牌堆「'+b.script.hand.pile+'」':''}}</p>
          <p v-for="pile in b.decks" :key="pile.name">「{{pile.name}}」{{pile.cards.length}} 款牌的名称和张数</p>
          <p v-if="extras">含 {{b.script.triggers?.length??0}} 项触发、{{b.script.recycle?.length??0}} 个洗回牌堆和 {{b.script.floors?.length??0}} 项共同失败条件。</p>
          <p v-if="library.some(e=>e.name===source?.name)">已有同名资产，这次将另存一份。</p>
          <div class="buttons">
            <button :disabled="busy" @click="fromFile?back():state='collect'">{{fromFile?'取消':'返回选择'}}</button>
            <button class="primary" :disabled="busy" @click="save">确认存入行为</button>
          </div>
        </template>

        <template v-else-if="state==='list' && mapping">
          <h4>{{blank?'用这套机制新建游戏':'在本稿中使用'}}</h4>
          <p>写入独立副本，之后可以直接编辑。已有资源和行动不会被替换。</p>
          <label v-if="stages.length && b.script.phases.length===1 && !b.script.phases[0].bid" class="pair">
            <b>写入位置</b>
            <select aria-label="行为写入位置" v-model="mapping.stage">
              <option :value="-1">新增阶段，放在末尾</option>
              <template v-for="(p,i) in stages" :key="i">
                <option v-if="!p.bid" :value="i">追加到 {{i+1}} · {{p.name}}</option>
              </template>
            </select>
          </label>
          <template v-for="(r,i) in b.script.resources" :key="r.id">
            <label v-if="required.has(r.id)" class="pair">
            <span><b>{{r.name}}</b><small>{{r.shared?'全桌共享':'每人持有'}}</small></span>
            <select v-model="mapping.resources[i]" :aria-label="'映射资源 '+r.name">
              <option value="">新建 {{r.name}}</option>
              <template v-for="v in d.sequence?.resources" :key="v.id">
                <option v-if="r.shared===v.shared" :value="v.id">沿用 {{v.name}}</option>
              </template>
            </select>
            </label>
          </template>
          <label v-if="extras" class="choice">
            <input type="checkbox" v-model="mapping.extras"/>
            同时带入配套规则（触发、洗回或共同失败条件）
          </label>
          <template v-for="(deck,i) in b.decks" :key="deck.name">
            <label class="pair">
              <span><b>{{deck.name}}</b><small>{{deck.name===b.script.hand?.pile?'手牌堆':'公开抽牌'}}</small></span>
              <select :aria-label="'映射牌堆 '+deck.name" v-model="mapping.decks[i]" @change="changeDeck(i)">
                <option value="">新建占位牌 · {{deck.cards.length}} 款</option>
                <option v-for="key in table.keys()" :key="key" :value="key">沿用 {{key}}</option>
              </select>
            </label>
            <template v-if="mapping.decks[i]">
              <template v-for="(c,j) in cards" :key="c.id">
                <label class="pair" v-if="c.deck===i && (mapping.extras||mandatory.has(c.id))">
                  <span><b>{{c.name}}</b><small>对应卡牌</small></span>
                  <select :aria-label="'映射卡牌 '+c.name" v-model="mapping.cards[j]">
                    <option value="">请选择本稿卡牌</option>
                    <option v-for="(row,k) in table.get(mapping.decks[i])" :key="row.p.id" :disabled="!row.total" :value="row.p.id">
                      {{k+1}} · {{row.p.title}} × {{row.total}}
                    </option>
                  </select>
                </label>
              </template>
            </template>
          </template>
          <div class="buttons">
            <button class="primary" :disabled="busy" @click="preview">预览行为</button>
            <button :disabled="busy" @click="download">导出行为</button>
            <button class="danger" :disabled="busy" @click="state='remove';clear();jump()">移除行为</button>
          </div>
        </template>

        <template v-else-if="state==='preview' && plan">
          <h4>新增 {{plan.added.stages}} 个阶段 · {{plan.added.resources}} 种资源 · {{plan.added.cards}} 款牌</h4>
          <p v-for="(item,i) in plan.changes" :key="i">{{item}}</p>
          <div v-if="plan.rules.length" class="policy">
            <b>写入全稿的规则</b><p v-for="(v,i) in plan.rules" :key="i">{{v}}</p>
          </div>
          <p v-for="v in plan.warnings" :key="v" class="warn">{{v}}</p>
          <div class="buttons">
            <button :disabled="busy" @click="back">返回调整</button>
            <button :disabled="busy" class="primary" @click="apply">{{blank?'确认新建作品':'确认写入行为'}}</button>
          </div>
        </template>
      </div>
    </div>
  </section>
</template>
<style scoped>
.behaviors {color:var(--ink);font-size:14px;line-height:1.55;overflow-wrap:anywhere;min-width:0}
#app .behaviors button {min-height:44px;min-width:44px;white-space:normal;overflow-wrap:anywhere}
#app .behaviors :is(button,input,select):focus-visible {outline:2px solid var(--green);outline-offset:-2px}
#app .behaviors h3 {font-size:20px;line-height:1.45;margin:2px 0 12px}
#app .behaviors h4 {font-size:16px;margin:16px 0 4px}
#app .behaviors p {margin:6px 0}
#app .behaviors small {font-size:13px;display:block;color:var(--muted)}
#app .behaviors label {margin:0;min-height:44px;cursor:pointer;color:var(--ink)}
#app .behaviors :is(input:not([type=checkbox]),select) {min-width:0;max-width:100%;width:100%;margin:0;font-size:15px;min-height:44px}
#app .behaviors input[hidden] {display:none}
#app .behaviors input[type=checkbox] {flex:none;width:18px;height:18px;accent-color:var(--green);margin:0 8px 0 0}
#app .behaviors .warn {padding:9px 14px;background:#fff4de;color:#74380d}
#app .behaviors .behaviorNotice {padding:9px 14px;background:#def3e8;color:#12463a;margin:0}
#app .behaviors .danger {color:#8e3219}
.sourceLine,.stageHeader,.buttons,.choice {display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.sourceLine {padding:8px 18px;background:#f0f6f3;border-bottom:1px solid var(--line)}
.sourceLine b,.stageHeader b {flex:1;min-width:115px}
.empty {text-align:center;max-width:490px;margin:auto;padding:50px 20px}
.browser {display:grid;grid-template-columns:220px minmax(0,1fr)}
.index {padding:12px;background:#f8faf9;border-right:1px solid var(--line)}
.entries {max-height:52dvh;overflow:auto;padding-top:4px}
#app .entries button {display:block;width:100%;text-align:left;background:transparent;border-color:transparent;margin-bottom:3px;padding:9px 12px}
#app .entries button:hover {background:#edf4f2}
#app .entries button[aria-pressed=true] {color:#164c40;background:#dcefe8;box-shadow:inset 3px 0 var(--green)}
.panel {padding:16px 20px;min-width:0}
.review {max-width:680px;margin:auto}
.buttons {margin-top:14px}
.phase {margin:8px 0 10px;border-left:3px solid var(--green);background:#f0f7f4;padding:9px 14px}
.phase .stageHeader {padding-bottom:4px}
.pick .stageHeader {padding-bottom:6px}
.phase .stageHeader b {font-size:15px}
#app .behaviors .browser h3 {margin-bottom:6px}
#app .behaviors .browser h4 {margin-top:10px}
#app .behaviors .browser .buttons {margin-top:8px}
#app .behaviors .browser .pair {padding-block:4px}
#app .behaviors .browser .phase {padding-block:7px}
.effect,.pair {display:grid;align-items:center;grid-template-columns:minmax(0,1fr) minmax(0,1.9fr);gap:10px;padding:6px 0}
.effect {align-items:start;border-top:1px solid #d6e7e1}
.effect strong {color:#184d40}
.pair,.pick {border-bottom:1px solid var(--line)}
.pick {padding:8px 0}
.choice {flex-wrap:nowrap;gap:0;padding-inline:6px}
.choice:has(:checked) {background:#f0f7f4}
.policy {padding:10px 14px;background:#f0f7f4;margin-top:8px}
@media(max-width:720px){
  .browser {display:block}
  .index.single {display:none}
  .index {padding:6px 12px;border-right:0;border-bottom:1px solid var(--line)}
  .entries {max-height:132px}
  .sourceLine,.panel {padding:12px}
  .sourceLine b {flex-basis:100%}
  .sourceLine button,.buttons button {flex:1 1 auto}
  .effect {grid-template-columns:minmax(0,1fr);gap:1px}
  .pair {grid-template-columns:minmax(0,1fr) minmax(0,1.6fr)}
}
</style>
