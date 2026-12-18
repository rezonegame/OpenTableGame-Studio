<script setup lang="ts">
import { computed,onMounted,onUnmounted,ref,reactive,watch,nextTick } from "vue";
import { invoke } from "@tauri-apps/api/core";
import { piece,type Draft,type Piece,tools } from "./model";
import { desktop } from "./io";
import { endpoint,catalogURL,browserSuggest,browserModels,conversation,explain,systemPrompt } from "./assistant";
import { platforms,materials,freePosition,readConfig,tasks,thread,temporary,forget,clearThreads,type Mode } from "./aiWorkspace";
const props=defineProps<{d?:Draft;p?:Piece;enabled:boolean;settings:boolean;starter:boolean;report?:string}>();
const emit=defineEmits<{close:[];change:[enabled:boolean,mode:Mode];apply:[action:string,text:string,x:number,y:number]}>();
const dialog=ref<HTMLDialogElement>(),setup=ref(props.settings||!props.enabled||!props.d);
const config=reactive(readConfig());
const service=computed(()=>config.profiles[config.index]);
const host=computed(()=>new URL(service.value.url).hostname);
const name=computed(()=>platforms[config.index].name);
const key=ref(temporary.host===service.value.url?temporary.key:"");
const models=ref<string[]>([]),status=ref(""),error=ref(""),busy=ref(false),oneTime=ref(temporary.once);
const chat=reactive(thread(props.d?.id??""));
const options=computed(()=>{
 const list=props.d?materials(props.d,props.p):[];
 if(props.report)list.unshift({title:"本次方案对照报告",text:()=>props.report!});
 return list;
});
const task=computed(()=>tasks[props.d?.tool??0]);
const context=ref(-1),action=ref("只读"),include=ref(true);
const chosen=computed(()=>options.value[context.value]);
const message=computed(()=>chat.question.trim()+(chosen.value?"\n\n参考材料 · "+chosen.value.title+"\n"+chosen.value.text():""));
const history=computed(()=>include.value?chat.turns.slice(-6).map(({prompt,answer})=>({prompt,answer})):[]);
const preview=computed(()=>[systemPrompt,...history.value.map(t=>"提问 · "+t.prompt+"\n回复 · "+t.answer),message.value].join("\n\n"));
const log=ref<HTMLElement>();
const modes:Mode[]=["静默辅助","情境辅助","主动辅助"];
const requests=ref(temporary.requests);
watch(setup,()=>nextTick(()=>dialog.value?.querySelector(".body")?.scrollTo(0,0)));

function start(n:number){
 if(chat.question.trim()&&!confirm("替换尚未发送的问题？"))return;
 chat.question=props.report?"根据本次报告解释无可用行动的原因，给出两个改法和复测步骤。":task.value[n];
 context.value=options.value.length?0:-1;
}
onMounted(()=>{
 dialog.value?.showModal();
 if(props.starter&&!chat.question)start(1);
 else if(props.report){context.value=0;status.value="已保留原问题，本次报告已放入请求预览。"}
});
let pending:AbortController|undefined;
function stop(){
 pending?.abort();pending=undefined;busy.value=false;if(oneTime.value)clearKey();
 status.value="已停止等待。已经送达的请求仍可能计费。";
}
onUnmounted(()=>pending?.abort());
watch(()=>[config.index,service.value.url],()=>{
 forget();key.value="";models.value=[];status.value=error.value="";
},{flush:"sync"});
watch(()=>[key.value,service.value.model],()=>{status.value=error.value=""},{flush:"sync"});
watch(oneTime,v=>{temporary.once=v;if(v)forget()});
function clearKey(){key.value="";forget()}
function remember(){
 if(oneTime.value){forget();return}
 temporary.key=key.value.trim();temporary.host=service.value.url;
}
function toggle(on:boolean){
 try{
  if(on){
   // Never persist an unfinished custom URL containing tokens or userinfo.
   endpoint(service.value.url);
   if(config.index!==7)config.profiles[7]=readConfig().profiles[7];
   service.value.model=service.value.model.trim();
   if(!service.value.model)throw Error("请填写模型名。也可选择自定义，填写本地模型名。");
   localStorage.setItem("otgs.ai.config",JSON.stringify(config));
   localStorage.setItem("otgs.ai.enabled","1");
   remember();
  }else{
   localStorage.removeItem("otgs.ai.enabled");clearKey();
  }
  emit("change",on,config.mode);
  status.value=error.value="";
  if(on&&props.d)setup.value=false;
  else emit("close");
 }catch(e){error.value=explain(e)}
}
function newTopic(){
 if(!confirm("清空这份文档的当前对话和未写入草稿？已采纳内容不受影响。"))return;
 chat.turns=[];chat.question=chat.draft=chat.source="";context.value=-1;
 action.value="只读";status.value=error.value="";
}
function clearAll(){
 if(confirm("清空所有文档本次运行中的对话和助手草稿？已写入的文档不受影响。")){
   clearThreads();emit("close");
 }
}
function approve(){
 if(!chat.draft.trim()||action.value==="只读"||!props.d)return;
 if(!confirm("将下方草稿写入「"+props.d.title+"」 · "+action.value+"？可撤销，机制不会自动改变。"))return;
 const {x,y}=freePosition(props.d);
 emit("apply",action.value,chat.draft.trim(),x,y);
 action.value="只读";
}
async function run(kind:"catalog"|"test"|"chat"){
 if(busy.value)return;
 const listing=kind==="catalog",sending=kind==="chat";
 error.value=status.value="";
 const controller=new AbortController();
 try{
  const url=endpoint(service.value.url);
  if(!key.value.trim()&&config.index!==7)throw Error("请填写当前平台的 API 密钥，或直接粘贴建议。");
  const address=listing?catalogURL(url):url;
  const request={url,key:key.value.trim(),model:service.value.model.trim(),prompt:sending?message.value:"请只回复两个字「收到」。",history:sending?history.value:[]};
  if(!listing)conversation(request);
  const detail=listing?"仅获取模型目录，不发送文档。":sending?"发送预览中的问题和材料，含 "+history.value.length+" 轮历史。":"仅发送固定测试短句「请只回复两个字『收到』。」和系统提示，不发送文档。";
  if(!confirm(detail+"\n目标 "+address+(listing?"":"\n模型 "+request.model+" · 服务可能计费")+(request.key?"\n将附带此站点的密钥。":"\n未附密钥。"))){if(oneTime.value)clearKey();return;}
  action.value="只读";busy.value=true;pending=controller;
  const startTime=performance.now();
  requests.value=++temporary.requests;
  if(listing){
    const rows=desktop?await invoke<string[]>("list_models",{url:address,key:request.key}):await browserModels(url,request.key,controller.signal);
    if(controller.signal.aborted)return;
    models.value=[...new Set(rows.filter(v=>v.trim()&&v.length<=200&&!/[\r\n]/.test(v)))].sort().slice(0,1000);
    status.value=models.value.length?"已列出 "+models.value.length+" 项。保留当前选择，请另测文字回复。":"未找到模型，请手动填写。";
  }else{
    const answer=desktop?await invoke<string>("suggest",request):await browserSuggest(request,controller.signal);
    if(controller.signal.aborted)return;
    const elapsed=Math.round(performance.now()-startTime);
    if(!sending)status.value="文字测试通过 · "+request.model+" · "+elapsed+" ms"+(answer.trim()==="收到"?"":" · 已收到文字，未精确匹配测试短语。");
    else{
      chat.turns.push({prompt:request.prompt,answer,source:name.value+" · "+request.model});
      chat.question="";context.value=-1;action.value="只读";
      if(!chat.draft || (chat.source.startsWith("第 ") && chat.turns.at(-2)?.answer===chat.draft)){chat.draft=answer;chat.source="第 "+chat.turns.length+" 轮"}
      else status.value="已保留原草稿。点「用这条回复」可替换。";
      await nextTick();log.value?.lastElementChild?.scrollIntoView({block:"nearest"});
    }
  }
 }catch(e){if(!controller.signal.aborted)error.value=explain(e)}
 finally{
   if(pending===controller){
     pending=undefined;busy.value=false;
     if(oneTime.value){const msg=status.value,err=error.value;clearKey();status.value=msg;error.value=err}
     else if(!setup.value&&!error.value)remember()
   }
 }
}
function useReply(i:number){
 if(chat.draft&&chat.draft!==chat.turns[i].answer&&!confirm("替换当前建议草稿？对话记录会保留。"))return;
 chat.draft=chat.turns[i].answer;chat.source="第 "+(i+1)+" 轮";action.value="只读";
 nextTick(()=>dialog.value?.querySelector<HTMLTextAreaElement>("#suggestion")?.focus());
}
</script>
<template>
 <dialog ref="dialog" class="assistant" aria-label="AI 辅助" @cancel.prevent="emit('close')">
  <div class="heading">
   <div><small>{{setup?'工作台设置':d?.title+' · '+tools[d!.tool]}}</small><h2>{{setup?'AI 辅助':'设计助手'}}</h2></div>
   <button v-if="!setup" :disabled="busy" @click="setup=true;status=error=''">设置</button>
   <button @click="emit('close')">关闭</button>
  </div>
  <div class="live" aria-live="polite">
   <div v-if="busy" class="actions" role="status">等待服务回复… <button @click="stop">停止等待</button></div>
   <p v-if="status" role="status" class="feedback">{{status}}</p>
   <p v-if="error" role="alert" class="feedback bad">{{error}} {{!setup&&chat.draft?'下方是之前的草稿。':''}}</p>
  </div>
  <div class="body">
   <fieldset :disabled="busy">
    <template v-if="setup">
     <div class="switchRow">
      <div><b>{{enabled?'辅助已开启':'辅助已关闭'}}</b><small>只在你确认后请求服务。关闭后隐藏所有助手入口，清除密钥，保留配置。</small></div>
      <button class="power" role="switch" :aria-checked="enabled" :aria-label="enabled?'关闭 AI 辅助':'开启 AI 辅助'" @click="toggle(!enabled)"><span/></button>
     </div>
     <h3>1　选择服务</h3>
     <small>选择平台后填入 API 密钥，点「测试文字回复」。也可不联网，开启后手动粘贴建议。</small>
     <div class="providers">
      <button v-for="(v,i) in platforms" :key="v.name" :aria-pressed="i===config.index" @click="config.index=i">{{v.name}}</button>
     </div>
     <p>{{platforms[config.index].tip}}</p>
     <div class="cols">
      <label>模型<input v-model="service.model" placeholder="输入服务使用的模型名" autocomplete="off"/></label>
      <label>本次密钥 · 本机可留空<input type="password" v-model="key" autocomplete="off" placeholder="API Key"/></label>
     </div>
     <details :open="config.index===7"><summary>接口地址 · Chat Completions</summary>
      <input type="url" aria-label="完整地址" :readonly="config.index!==7" v-model="service.url" autocomplete="off"/>
      <small>使用其他站点请选自定义。切换服务、修改地址会清空密钥。</small>
     </details>
     <div class="actions">
      <button @click="run('catalog')">刷新可用模型</button>
      <button @click="run('test')">测试文字回复</button>
      <button v-if="key" @click="clearKey">清除密钥</button>
     </div>
     <select v-if="models.length" aria-label="可用模型" :value="service.model" @change="service.model=($event.target as HTMLSelectElement).value">
      <option disabled value="">选择文本模型</option>
      <option v-for="m in models" :key="m">{{m}}</option>
     </select>
     <small>推荐模型可修改。刷新只读取服务目录，测试发送固定短句，可能计费。{{desktop?'':'单 HTML 需要服务允许浏览器跨域请求。'}}</small>
     <h3>2　选择辅助强度</h3>
     <div class="modes">
      <button v-for="m in modes" :key="m" :aria-pressed="config.mode===m" @click="config.mode=m">{{m}}</button>
     </div>
     <p>{{config.mode==='静默辅助'?'仅在打开助手时提供帮助。':config.mode==='情境辅助'?'在各组件中显示当前任务的快捷入口。':'增加下一步建议，并在试算完成后提示可分析结果。不会自动发送。'}}</p>
     <details><summary>隐私与记录 · 本次运行已发起 {{requests}} 次请求</summary>
      <p>只保存服务地址、模型与模式。密钥仅在当前窗口内存中使用，关闭窗口后请重新输入。对话按文档保留到退出，关闭辅助不会删除已采纳内容。</p>
      <button @click="clearAll">清空本次全部对话与草稿</button>
     </details>
    </template>
    <template v-else-if="d">
     <div class="actions"><b>{{name}} · {{service.model}}</b><button @click="newTopic">新话题</button></div>
     <small>仅本次运行保留此文档的对话。可以手动粘贴建议，不必联网。</small>
     <div ref="log" class="turns">
      <article v-for="(t,i) in chat.turns" :key="i">
       <details><summary>第 {{i+1}} 轮 · {{t.prompt.split('\n')[0].slice(0,54)}}</summary><pre>{{t.prompt}}</pre></details>
       <pre>{{t.answer}}</pre><small>{{t.source}}</small>
       <button @click="useReply(i)">用这条回复</button>
      </article>
     </div>
     <h3>{{chat.turns.length?'继续追问，或换个角度':'可以从这些问题开始'}}</h3>
     <button v-for="i in [1,2]" :key="i" class="question" @click="start(i)">{{task[i]}}</button>
     <label>设计问题<textarea v-model="chat.question" placeholder="描述想验证的设计问题，可直接追问上面的建议。" /></label>
     <label>本轮附带<select v-model="context"><option :value="-1">仅问题</option><option v-for="(o,i) in options" :key="i" :value="i">{{o.title}}</option></select></label>
     <label v-if="chat.turns.length" class="check"><input type="checkbox" v-model="include"/>携带最近 {{Math.min(6,chat.turns.length)}} 轮问答及其材料</label>
     <details :open="!!chosen"><summary>请求预览 · {{history.length}} 轮历史 · {{host}}</summary><pre>{{preview}}</pre></details>
     <label v-if="!temporary.key || oneTime || !!error || key!==temporary.key" >本次密钥 · 本机可留空<input v-model="key" type="password" autocomplete="off"/></label>
     <button class="primary" :disabled="!chat.question.trim()" @click="run('chat')">确认发送</button>
    </template>
    <label class="check"><input type="checkbox" v-model="oneTime"/>请求结束清除密钥</label>
   </fieldset>
   <fieldset v-if="!setup" :disabled="busy">
    <h3>采纳到文档 · {{chat.source||'手动粘贴'}}</h3>
    <label>建议草稿<textarea id="suggestion" v-model="chat.draft" placeholder="粘贴或编辑建议" @input="chat.source='手动编辑';action='只读'"/></label>
    <div class="actions">
     <select v-model="action" aria-label="批准方式">
      <option>只读</option><option>新增便签</option><option>追加规则</option><option>待验证问题</option><option>新增卡牌</option>
     </select>
     <button :disabled="!chat.draft.trim()||action==='只读'" class="primary" @click="approve">批准写入</button>
    </div>
    <small>{{action==='追加规则'?'只追加文字，不改变可执行机制。':action==='只读'?'选择写入方式后需要再次确认。':'新建独立对象并定位，不会覆盖现有设计。'}} 写入后可撤销。</small>
   </fieldset>
  </div>
  <div v-if="setup" class="foot"><small>配置仅保存在这台设备</small><button class="primary" :disabled="busy" @click="toggle(true)">{{enabled?'保存设置':'保存并开启'}}</button></div>
 </dialog>
</template>
<style scoped>
.assistant[open]{width:min(650px,96vw);max-height:94dvh;display:flex;flex-direction:column;overflow:hidden;border:0;border-radius:18px;background:white;color:var(--ink);padding:0;overflow-wrap:anywhere}
.assistant::backdrop{background:#102d2bb3}
.assistant .power{display:flex;align-items:center;background:#70807b;border:none;padding:4px;min-height:30px;width:54px;border-radius:24px}
.power span{width:22px;height:22px;border-radius:50%;background:white;transition:transform .15s}
.assistant .power[aria-checked=true]{background:#12604d}
.power[aria-checked=true] span{transform:translateX(24px)}
.heading,.foot,.switchRow{display:flex;align-items:center;gap:10px;justify-content:space-between}
.heading,.foot{padding:12px 20px;background:#f4f8f5;border-bottom:1px solid var(--line)}
.foot{border-top:1px solid var(--line)}
.heading div{flex:1;min-width:0}
.heading small{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.heading button,.foot button,.switchRow button{flex:none}
h2{margin:0;font-size:20px}
h3{margin:18px 0 8px;font-size:16px}
.live{max-height:21dvh;overflow:auto;flex:none;background:#f4f8f5}
.live .actions,.live .feedback{margin:4px 14px}
.body{padding:16px 20px;min-height:0;overflow:auto;overscroll-behavior:contain}
fieldset{border:0;padding:0;margin:0;min-width:0}
.switchRow,.feedback,article{background:#edf6f1;border-radius:12px;padding:12px;margin-bottom:10px}
small,p{display:block;color:#48635d;line-height:1.6;font-size:13px;margin:5px 0}
.providers,.modes,.cols{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:6px}
.modes{grid-template-columns:repeat(3,minmax(0,1fr))}
.cols{grid-template-columns:1fr 1fr}
label{display:block;font-size:14px;margin:9px 0}
label.check{display:flex;align-items:center;gap:6px}
.assistant button{font-size:13px;min-height:38px;padding:7px 10px}
button[aria-pressed=true]{background:#12604d;color:white;border-color:#12604d}
input:not([type=checkbox]),textarea,select{width:100%;min-width:0;margin:4px 0;display:block;font:inherit}
textarea{min-height:86px;resize:vertical}
summary{color:#176351;cursor:pointer;font-size:14px;padding:6px 0;font-weight:600}
pre{max-height:230px;white-space:pre-wrap;overflow:auto;overflow-wrap:anywhere;font:inherit;font-size:14px}
.actions{display:flex;flex-wrap:wrap;gap:6px;align-items:center}
.actions select{flex:1}
.actions b{margin-right:auto}
.question{display:block;text-align:left;width:100%;margin:6px 0;background:#f3f8f6;color:#185b50}
.bad{background:#fff0dc;color:#8e4218}
@media(max-width:560px){
 .assistant[open]{width:100vw;max-width:100vw;height:100dvh;max-height:100dvh;border-radius:0}
 .heading,.foot,.body{padding:10px 14px}
 .providers{grid-template-columns:1fr 1fr}
 .cols{display:block}
 .assistant button{min-height:42px;padding:6px;font-size:13px}
}
</style>