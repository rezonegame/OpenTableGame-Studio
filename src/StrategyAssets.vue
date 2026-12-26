<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch } from "vue";
import type { Draft } from "./model";
import type { Entry } from "./asset";
import { scenario } from "./engine";
import { lineup } from "./arena";
import type { Strategy } from "./strategy";
import { collectStrategy, packStrategy, previewStrategy, strategyOptions, unpackStrategy,
  type StrategyEntry, type StrategyMapping } from "./strategyAsset";
import { output } from "./io";

const props=defineProps<{
  d:Draft; entries:Entry[]; origin?:string; blank?:boolean; file?:File; startCollect?:boolean;
  store:(next:Entry[])=>Promise<void>; check:()=>Promise<void>;
}>();
const emit=defineEmits<{checkpoint:[]; done:[message:string,id:string]; top:[]; read:[]}>();
const mode=ref<"list"|"save"|"import"|"preview"|"remove">("list");
const library=computed(()=>props.entries.filter((r):r is StrategyEntry=>!!r.strategy));
const query=ref(""), selection=ref(""), name=ref("");
const results=computed(()=>{
  const q=query.value.trim().toLowerCase();
  return q?library.value.filter(({name,strategy:s})=>
    [name,s.source.title,s.model.action,s.model.resource].some(v=>v?.toLowerCase().includes(q))):library.value;
});
const active=computed(()=>results.value.find(v=>v.strategy.id===selection.value)??results.value[0]);
const c=computed(()=>!props.blank && props.d.sequence ? scenario(props.d,props.d.sequence) : undefined);
const players=computed(()=>c.value?lineup(props.d,c.value.players):[]);
const seat=ref(players.value[Number(props.origin)]?Number(props.origin):0);
const current=computed(()=>players.value[seat.value]);
const incoming=shallowRef<StrategyEntry>();
const plan=shallowRef<ReturnType<typeof previewStrategy>>();
const mapping=ref<StrategyMapping>({});
const options=computed(()=>c.value?strategyOptions(c.value):{action:[],resource:[]});
const keys=["action","resource"] as const;
const bindings=computed(()=>keys.filter(k=>active.value?.strategy.model[k]));
const unresolved=computed(()=>bindings.value.some(k=>mapping.value[k]===undefined));
const remapped=computed(()=>bindings.value.some(k=>mapping.value[k]!==active.value?.strategy.model[k]));
const picker=ref<HTMLInputElement>(), busy=ref(false), message=ref(""), error=ref("");
const labels={action:"偏好行动",resource:"偏好资源"};
const presets={score:"抢分优先",reserve:"稳健囤积",risk:"冒险探索",priority:"按序执行",random:"随机合法"};

function description(s:Strategy){
  if(s.preset==="priority")return "按编排顺序，选第一个可执行的行动。";
  if(s.preset==="random")return "在可执行的行动中随机选择。";
  return "得分 "+s.points+" · 储备 "+s.reserve+" · 冒险 "+s.risk+" · 出价 "+s.bid*10+"%";
}
function preferences(s:Strategy){
  return keys.flatMap(k=>s[k]?[labels[k]+"「"+s[k]+"」"]:[]).join(" · ");
}
function provenance(r:StrategyEntry){
  const s=r.strategy;
  return (s.source.title||"未命名作品")+" · 玩家 "+(s.source.seat+1)+" · v"+s.version;
}
function jump(){nextTick(()=>emit("top"))}
function clear(){message.value=error.value=""}
function back(){
  clear();mode.value="list";plan.value=undefined;incoming.value=undefined;jump();
}
function fail(e:unknown){
  error.value=e instanceof SyntaxError?"文件内容不完整，请核对原文件。":e instanceof Error?e.message:String(e);
  jump();
}
let disposed=false;
onBeforeUnmount(()=>{disposed=true});
async function guard(fn:()=>Promise<void>){
  if(busy.value)return;
  busy.value=true;clear();
  try{await fn()}catch(e){fail(e)}finally{busy.value=false}
}
watch([active,options],()=>{
  const model=active.value?.strategy.model;
  const map:StrategyMapping={};
  for(const k of keys)if(model?.[k] && options.value[k].includes(model[k]))map[k]=model[k];
  mapping.value=map;clear();
},{immediate:true,flush:"sync"});
function select(id:string){selection.value=id;clear()}
function collect(){
  clear();
  if(!current.value)return;
  name.value=current.value.name;mode.value="save";jump();
}
function read(f:File){
  void guard(async()=>{
    if(f.size>65536)throw Error("策略文件过大，请核对导出的策略 JSON。");
    const value=unpackStrategy(await f.text());
    const found=library.value.find(r=>r.strategy.id===value.strategy.id);
    if(found && packStrategy(found)===packStrategy(value)){
      query.value="";select(found.strategy.id);message.value="这份策略已在个人库中。";jump();return;
    }
    if(found){
      value.strategy.id=crypto.randomUUID();
      message.value="相同编号对应不同策略，将另存一份，保留库中版本。";
    }
    incoming.value=value;mode.value="import";jump();
  });
}
function save(){
  void guard(async()=>{
    const entry=mode.value==="import"?incoming.value!:collectStrategy(props.d,seat.value,name.value,library.value);
    await props.store([entry,...props.entries]);
    back();query.value="";select(entry.strategy.id);
    message.value="已存入「"+entry.name+"」v"+entry.strategy.version+"。其他作品也能使用。";
  });
}
function download(r:StrategyEntry){
  void guard(async()=>{
    if(await output(r.name+"-v"+r.strategy.version+".strategy","json",packStrategy(r)))message.value="已提交导出。";
  });
}
function remove(r:StrategyEntry){
  void guard(async()=>{
    await props.store(props.entries.filter(e=>e.strategy?.id!==r.strategy.id));
    back();message.value="已移除此版本。已应用的策略仍保留在作品中。";
  });
}
function preview(r:StrategyEntry){
  clear();
  try{
    plan.value=previewStrategy(props.d,r,seat.value,mapping.value);
    mode.value="preview";jump();
  }catch(e){fail(e)}
}
function apply(){
  const p=plan.value;
  if(!p)return;
  void guard(async()=>{
    await props.check();
    if(disposed || p!==plan.value)return;
    emit("checkpoint");
    p.commit(props.d);
    emit("done","已为玩家 "+(p.seat+1)+" 应用「"+p.after.name+"」，可一次撤销。",String(p.seat));
  });
}
onMounted(()=>{
  if(props.file){ read(props.file);emit("read") }
  else if(props.startCollect)collect();
});
</script>

<template>
  <section class="strategyAssets" aria-label="策略资产" :aria-busy="busy">
    <p v-if="error" class="warning" role="alert">{{error}}</p>
    <p v-else-if="message" class="notice" role="status">{{message}}</p>
    <template v-if="mode==='list'">
      <div class="source">
        <label v-if="current">本稿玩家
          <select v-model="seat" :disabled="busy">
            <option v-for="(s,i) in players" :key="i" :value="i">玩家 {{i+1}} · {{s.name}}</option>
          </select>
        </label>
        <strong v-else>在不同游戏中复用玩家的选择方式</strong>
        <div class="actions">
          <button v-if="current" :class="{primary:!library.length}" :disabled="busy" @click="collect">存为策略资产</button>
          <button :disabled="busy" @click="picker?.click()">导入策略</button>
          <input ref="picker" hidden type="file" accept=".json,application/json" @change="e=>{const input=e.target as HTMLInputElement;if(input.files?.[0])read(input.files[0]);input.value=''}" />
        </div>
      </div>
      <div class="noStrategies" v-if="!library.length">
        <h3>还没有收藏的策略</h3>
        <p v-if="current">选好上方玩家，点「存为策略资产」。换到另一款游戏后，可以把它交给任意一名玩家。</p>
        <p v-else>打开作品，在「机制编排」里为玩家设定策略后保存到这里。也可以导入已有的策略 JSON。</p>
      </div>
      <div class="split" v-else>
        <div class="index" :class="{single:library.length===1&&!query}">
          <input v-model="query" type="search" aria-label="搜索策略" placeholder="搜索策略、原作或偏好" :disabled="busy" />
          <div class="choices">
            <button v-for="r in results" :key="r.strategy.id" :aria-pressed="r===active" :disabled="busy" @click="select(r.strategy.id)">
              <b>{{r.name}}</b><small>{{provenance(r)}}</small>
            </button>
            <p v-if="!results.length">没有匹配的策略。</p>
          </div>
        </div>
        <div class="detail" v-if="active">
          <small>{{provenance(active)}}</small>
          <h3>{{active.name}}</h3>
          <p>{{description(active.strategy.model)}}</p>
          <template v-if="current">
            <label v-for="k in bindings" :key="k">
              {{labels[k]}} · 原作「{{active.strategy.model[k]}}」
              <select v-model="mapping[k]" :aria-label="'本稿'+labels[k]" :disabled="busy">
                <option :value="undefined" disabled>请重新指定偏好</option>
                <option v-for="s in options[k]" :key="s" :value="s">{{s}}</option>
                <option value="">取消这项偏好</option>
              </select>
            </label>
            <p v-if="unresolved" class="warning">本稿缺少对应名称或有重名。请选一个名称唯一的对象，或明确取消这项偏好。</p>
            <p v-else-if="remapped"><small>仅调整本次应用的偏好，保留库中的原始设置。</small></p>
            <p v-else-if="bindings.length"><small>已按名称对应。不同游戏的同名对象可能含义不同，请核对。</small></p>
            <div class="actions">
              <button class="primary" :disabled="busy||unresolved" @click="preview(active)">预览应用到玩家 {{seat+1}}</button>
            </div>
          </template>
          <template v-else>
            <p>{{preferences(active.strategy.model)}}</p>
            <small>打开已有机制的作品后即可应用到玩家。</small>
          </template>
          <div class="actions more">
            <button :disabled="busy" @click="download(active)">导出策略</button>
            <button :disabled="busy" @click="mode='remove';clear();jump()">移除此版本</button>
          </div>
        </div>
      </div>
    </template>
    <div v-else class="confirm">
      <template v-if="mode==='save' && current">
        <h3>收藏玩家 {{seat+1}} 的策略</h3>
        <label>策略名称<input v-model="name" maxlength="64" :disabled="busy" @keydown.enter.prevent="!$event.isComposing && save()" /></label>
        <b>{{presets[current.preset]}}</b>
        <p>{{description(current)}}</p>
        <p>{{preferences(current)}}</p>
        <small>只收藏决策偏好和来源。同一作品、玩家及名称再次保存时，旧版本仍保留。</small>
      </template>
      <template v-else-if="mode==='import' && incoming">
        <small>{{provenance(incoming)}}</small>
        <h3>导入「{{incoming.name}}」</h3>
        <p>{{description(incoming.strategy.model)}}</p>
        <p>{{preferences(incoming.strategy.model)}}</p>
        <small>先存入个人库，再选择要应用的玩家。</small>
      </template>
      <template v-else-if="mode==='preview' && plan">
        <h3>核对玩家 {{plan.seat+1}} 的策略</h3>
        <div class="compare">
          <div v-for="(s,i) in [plan.before,plan.after]" :key="i">
            <small>{{i?'应用后':'当前'}}</small>
            <strong>{{s.name}}</strong>
            <p>{{description(s)}}</p>
            <p>{{preferences(s)||'无指定偏好'}}</p>
          </div>
        </div>
        <small>仅替换该玩家的决策设置。其他玩家、游戏规则和已存对局不变。</small>
      </template>
      <template v-else-if="mode==='remove' && active">
        <h3>移除「{{active.name}}」v{{active.strategy.version}}？</h3>
        <p>仅从个人库移除此版本。其他版本和作品中的副本将保留。</p>
      </template>
      <div class="actions">
        <button :disabled="busy" @click="back">返回</button>
        <button v-if="mode==='preview'" class="primary" :disabled="busy" @click="apply">确认应用策略</button>
        <button v-else-if="mode==='remove' && active" class="remove" :disabled="busy" @click="remove(active)">确认移除</button>
        <button v-else class="primary" :disabled="busy||mode==='save'&&!name.trim()" @click="save">{{mode==='import'?'确认导入':'确认存入'}}</button>
      </div>
    </div>
  </section>
</template>

<style scoped>
.strategyAssets{font-size:14px;line-height:1.55;min-width:0;overflow-wrap:anywhere}
#app .strategyAssets button{min-height:44px;min-width:44px;white-space:normal;overflow-wrap:anywhere}
#app .strategyAssets :is(input:not([hidden]),select){min-width:0;max-width:100%;width:100%;min-height:44px;font-size:15px;margin:0}
#app .strategyAssets :is(input,select):focus-visible{outline:2px solid var(--green);outline-offset:1px}
#app .strategyAssets label{display:grid;gap:4px;color:var(--muted);margin:8px 0;min-width:0}
#app .strategyAssets :is(.warning,.notice){margin:0;padding:10px 16px}
.warning{background:#fff3e0;color:#7c340f}
.notice{background:#e5f4ef;color:#104738}
.source,.actions{display:flex;align-items:center;flex-wrap:wrap;gap:8px}
.source{padding:8px 18px;justify-content:space-between;align-items:baseline;background:#f0f6f3;border-bottom:1px solid var(--line)}
.source label{flex:1;max-width:380px}
.source .actions{align-self:flex-end;margin:6px 0 8px}
.noStrategies,.confirm{max-width:610px;padding:24px;margin:auto}
.noStrategies{text-align:center}
#app .strategyAssets h3{margin:4px 0 10px;font-size:18px}
#app .strategyAssets small{font-size:13px;display:block;color:var(--muted)}
#app .strategyAssets p{margin:6px 0;line-height:1.6}
.split{display:grid;grid-template-columns:260px minmax(0,1fr);min-height:290px}
.index,.detail{min-width:0;padding:18px}
.index{background:#fafbfb;border-right:1px solid var(--line)}
.choices{overflow:auto;max-height:40dvh;padding-top:5px}
#app .strategyAssets .choices button{width:100%;display:grid;grid-template-columns:minmax(0,1fr);text-align:left;border:0;background:transparent;padding:9px 12px}
#app .strategyAssets .choices button:hover{background:#edf2f0}
#app .strategyAssets .choices button[aria-pressed=true]{background:#ddefe8;box-shadow:inset 3px 0 var(--green);color:#104738}
.detail .actions,.confirm .actions{margin-top:14px}
.more{padding-top:12px;border-top:1px solid var(--line)}
.compare{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin:14px 0}
.compare>div{padding:12px;border:1px solid var(--line);border-radius:8px}
.compare>div+div{background:#eaf5ef;border-color:#bed8cf}
.compare strong{display:block;font-size:16px;margin:4px 0}
#app .strategyAssets .remove{color:#982f18;border-color:#c48170}
@media(max-width:720px){
  .split,.compare{display:block}
  .source,.index,.detail,.confirm,.noStrategies{padding:12px}
  .index.single{display:none}
  .source{gap:4px}
  .source label{flex-basis:100%;max-width:none}
  #app .strategyAssets .source label{margin:0}
  .source .actions{margin:4px 0 0}
  .index{border:0;border-bottom:1px solid var(--line)}
  .choices{max-height:135px}
  .compare>div+div{margin-top:8px}
}
</style>
