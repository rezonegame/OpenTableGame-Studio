<script setup lang="ts">
import {computed,onMounted,onBeforeUnmount,ref,shallowRef} from "vue";
import {output} from "./io";
import type {Draft} from "./model";
import type {Session} from "./design";
import Glyph from "./Glyph.vue";
import {
  defaultQuestions, maxBatch, maxReplyBytes, parseReply, playerPage, prepareForm,
  previewReply, receive, registerForm, type Form, type Preview,
} from "./questionnaire";

const props=defineProps<{d:Draft}>();
const emit=defineEmits<{close:[];received:[count:number];checkpoint:[]}>();
const panel=ref<HTMLDialogElement>(), picker=ref<HTMLInputElement>(), scroll=ref<HTMLElement>();
const reviewing=ref(false),busy=ref(false),status=ref(""),error=ref("");
const selected=ref(0), pasted=ref("");
const session=computed(()=>props.d.sessions?.[selected.value]);
const current=computed(()=>props.d.forms?.filter(f=>f.sessionId===session.value?.id)??[]);
const questions=ref(defaultQuestions());
const available=computed(()=>!!session.value&&questions.value.title.trim()&&questions.value.scale.trim()&&
  questions.value.prompts.every(v=>v.trim()));
const issued=ref("");
const responseCounts=computed(()=>{
  const map=new Map<string,number>();
  for(const p of props.d.plays)if(p.response){
    const key=p.response.formId;
    map.set(key,(map.get(key)??0)+1);
  }
  return map;
});
const date=(s:Session)=>new Date(s.start).toLocaleString();
function changed(){
  issued.value="";
  status.value=error.value="";
}
function use(f?:Form){
  changed();
  questions.value=f?{title:f.title,scale:f.scale,prompts:[...f.prompts]}:defaultQuestions();
  issued.value=f?.id??"";
}
function choose(){
  use(current.value[0]??props.d.forms?.[0]);
  if(!current.value.length&&props.d.forms?.length)status.value="已沿用上次的问题。导出时将为本局单独编号。";
}
onMounted(()=>{choose();panel.value?.showModal()});
onBeforeUnmount(()=>panel.value?.close());
function mode(review:boolean){
  reviewing.value=review;
  if(scroll.value)scroll.value.scrollTop=0;
  error.value=status.value="";
}
const problem=(e:unknown)=>e instanceof Error?e.message:"请重新选择文件。";
async function publish(){
  const d=props.d,s=session.value;
  if(!s||busy.value)return;
  busy.value=true;
  error.value=status.value="";
  try{
    const f=prepareForm(d,s,questions.value);
    if(!await output("试玩问卷-"+f.id.slice(0,8),"html",playerPage(f))){
      status.value="已取消导出。";
      return;
    }
    if(!d.forms?.some(v=>v.id===f.id))emit("checkpoint");
    registerForm(d,s,f);
    issued.value=f.id;
    status.value="请把刚保存的 HTML 发给玩家。收齐回答后，在本稿点「回收回答」。";
  }catch(e){error.value=problem(e)}
  finally{busy.value=false}
}
const rows=shallowRef<Preview[]>([]);
const rejected=ref<string[]>([]);
const included=ref<string[]>([]);
const chosen=computed(()=>rows.value.filter(v=>included.value.includes(v.reply.id)));
async function read(files?:File[]){
  if(busy.value)return;
  const d=props.d;
  included.value=[];
  rows.value=[];
  rejected.value=[];
  if(files&&files.length>maxBatch){error.value="每次最多选择 "+maxBatch+" 份回答。";return}
  if(!files?.length&&!pasted.value.trim())return;
  busy.value=true;
  status.value=error.value="";
  const batch:Preview[]=[], failures:string[]=[],seen=new Set<string>();
  try{
    for(const file of files??[null]){
      try{
        if(file&&file.size>maxReplyBytes)throw Error("文件超出问卷大小限制。");
        const reply=parseReply(file?await file.text():pasted.value.trim());
        batch.push(previewReply(d,reply,seen));
      }catch(e){failures.push((file?file.name+" · ":"")+problem(e))}
    }
    rows.value=batch;
    rejected.value=failures;
    included.value=batch.map(v=>v.reply.id);
    if(batch.length)pasted.value="";
    if(scroll.value)scroll.value.scrollTop=0;
  }finally{busy.value=false}
}
function pick(){
  const el=picker.value;
  if(!el?.files?.length)return;
  const files=Array.from(el.files);
  el.value="";
  void read(files);
}
function apply(){
  if(!chosen.value.length||busy.value)return;
  try{
    emit("checkpoint");
    const n=receive(props.d,chosen.value);
    emit("received",n);
    panel.value?.close();
  }catch(e){error.value=problem(e)}
}
</script>
<template>
  <dialog class="questionnaire" aria-label="离线问卷" ref="panel" @cancel="busy&&$event.preventDefault()" @close="emit('close')">
    <div class="qHead">
      <Glyph :i="5" data-tone="test"/><h2>离线问卷</h2>
      <button aria-label="关闭问卷" :disabled="busy" @click="panel?.close()">×</button>
    </div>
    <div class="qTabs">
      <button :disabled="busy" :aria-pressed="!reviewing" @click="mode(false)">发放问卷</button>
      <button :disabled="busy" :aria-pressed="reviewing" @click="mode(true)">回收回答</button>
    </div>
    <div class="qScroll" ref="scroll">
      <template v-if="!reviewing">
        <template v-if="session">
          <label>对应场次 · 仅自己可见
            <select v-model.number="selected" aria-label="问卷场次" @change="choose" :disabled="busy">
              <option v-for="(s,i) in d.sessions" :key="i" :value="i">{{s.end?'已结束':'进行中'}} · {{date(s)}} · {{s.title}}</option>
            </select>
          </label>
          <small>{{session.title}}<template v-if="session.goalTitle&&session.goalTitle!==session.title"> · {{session.goalTitle}}</template></small>
          <label v-if="current.length">本局已发放
            <select :value="issued" aria-label="本局已发放" :disabled="busy" @change="use(current.find(v=>v.id===($event.target as HTMLSelectElement).value))">
              <option value="">新问卷</option>
              <option v-for="f in current" :key="f.id" :value="f.id">{{f.title}} · {{f.id.slice(0,6)}} · 已收 {{responseCounts.get(f.id)??0}} 份</option>
            </select>
          </label>
          <section class="qPublic">
            <h3>玩家看到的内容</h3>
            <small>只分享下面的标题和题目。玩家用浏览器填写，无需登录或联网。</small>
            <fieldset :disabled="busy" @input="changed">
              <label>问卷标题<textarea v-model="questions.title" aria-label="问卷标题" rows="1" maxlength="80"></textarea></label>
              <label>评分题 · 完全不同意 1 至非常同意 5<textarea v-model="questions.scale" aria-label="评分题" rows="1" maxlength="180"></textarea></label>
              <label v-for="(_,i) in questions.prompts" :key="i">文字题 {{i+1}}
                <span class="qPair">
                  <textarea v-model="questions.prompts[i]" :aria-label="'文字题 '+(i+1)" rows="1" maxlength="180"></textarea>
                  <button v-if="questions.prompts.length>1" :aria-label="'移除文字题 '+(i+1)" @click="questions.prompts.splice(i,1);changed()">移除</button>
                </span>
              </label>
              <button v-if="questions.prompts.length<4" class="qAdd" @click="questions.prompts.push('');changed()">＋ 添加文字题</button>
            </fieldset>
          </section>
        </template>
        <template v-else>
          <h3>先给反馈一个场次</h3>
          <p>回到试玩记录，点「开始计时」。进行中或已结束的场次都可以发放问卷。</p>
        </template>
      </template>
      <template v-else>
        <h3>核对玩家发回的回答</h3>
        <p>选择一份或多份 JSON，按发放时的问卷自动归入原场次。确认后每份会单独存入试玩记录。</p>
        <input type="file" accept=".json,application/json" ref="picker" multiple hidden @change="pick"/>
        <button :class="{primary:!rows.length}" :disabled="busy" @click="picker?.click()">{{rows.length?'重新选择文件':'选择回答 JSON'}}</button>
        <details>
          <summary>粘贴一份回答文本</summary>
          <textarea aria-label="回答文本" v-model="pasted" :maxlength="maxReplyBytes" placeholder="粘贴玩家复制的完整回答文本" rows="3"></textarea>
          <button :disabled="busy||!pasted.trim()" @click="read()">核对文本</button>
        </details>
        <div v-if="rejected.length" class="qAlert" role="status">
          <b>未选入 {{rejected.length}} 份</b>
          <p v-for="(msg,i) in rejected" :key="i">{{msg}}</p>
        </div>
        <div class="qReview" v-for="{form,session:s,reply} in rows" :key="reply.id">
          <label class="qPick">
            <input type="checkbox" v-model="included" :value="reply.id"/>
            <b>{{s.title}} · {{date(s)}}</b>
          </label>
          <small>{{form.title}} · 回答 {{reply.id.slice(0,8)}}</small>
          <p>{{form.scale}} <b>{{reply.score===undefined?'未评分':reply.score+' / 5'}}</b></p>
          <template v-for="(a,i) in reply.answers" :key="i">
            <small>{{form.prompts[i]}}</small>
            <p class="qAnswer">{{a.trim()?a:'未填写'}}</p>
          </template>
        </div>
      </template>
    </div>
    <div class="qFoot">
      <small v-if="error" role="alert">{{error}}</small>
      <small v-else role="status">{{busy?'正在处理…':status||(reviewing?(rows.length?'已选 '+chosen.length+' / '+rows.length+' 份':'请使用原作品回收。'):session?(available?'题目请勿含个人信息。':'请补齐标题和题目。'):'')}}</small>
      <button v-if="reviewing" class="primary" :disabled="busy||!chosen.length" @click="apply">确认收录 {{chosen.length}} 份</button>
      <button v-else-if="session" class="primary" :disabled="busy||!available" @click="publish">导出问卷 HTML</button>
      <button v-else class="primary" @click="panel?.close()">回到试玩记录</button>
    </div>
  </dialog>
</template>
<style scoped>
#app .questionnaire{padding:0;width:min(640px,96vw);max-height:94dvh;border:1px solid var(--line);border-radius:16px;background:white;color:var(--ink);font-size:14px;line-height:1.55;overflow:hidden;overflow-wrap:anywhere}
#app .questionnaire[open]{display:flex;flex-direction:column}
.questionnaire::backdrop{background:rgb(10 33 34 / 35%)}
.qHead,.qTabs,.qFoot,.qPair{display:flex;align-items:center;gap:8px}
.qHead,.qTabs,.qFoot{flex:none;padding:8px 20px}
.qFoot{border-top:1px solid var(--line)}
.qHead .glyph{width:32px;height:32px;padding:6px;border-radius:9px}
#app .questionnaire .qHead button{margin-left:auto;font-size:21px;border:0;background:transparent}
#app .questionnaire h2{margin:0;font-size:20px}
#app .questionnaire h3{margin:0 0 4px;font-size:16px}
#app .questionnaire :is(input:not([type=checkbox]),select,button,summary){min-height:44px;min-width:44px;max-width:100%;font-size:14px}
#app .questionnaire :is(input:not([type=checkbox]),select,textarea){width:100%;min-width:0;margin:2px 0}
#app .questionnaire button{flex:none;margin:0}
#app dialog.questionnaire .qScroll select[aria-label]{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#app .qHead button[aria-label]{font-size:21px}
#app .questionnaire :focus-visible{outline:2px solid var(--green);outline-offset:2px}
#app .qTabs{gap:0;padding-block:0;border-bottom:1px solid var(--line)}
#app .qTabs button{flex:1;border-radius:0;border:0;background:white;color:var(--muted)}
#app .qTabs button[aria-pressed=true]{background:#edf7f3;color:var(--green);box-shadow:inset 0 -3px var(--green);font-weight:700}
.qScroll{flex:1 1 auto;padding:12px 20px 18px;overflow:auto;overscroll-behavior:contain;min-height:0}
#app .qScroll label{display:block;min-width:0;margin:6px 0;color:var(--ink);font-size:14px}
#app .questionnaire small{display:block;font-size:13px;color:var(--muted)}
#app .questionnaire p{margin:6px 0 10px}
.qPublic,.qReview{padding-top:12px;border-top:1px solid var(--line);margin-top:12px}
#app .qPublic textarea{display:block;min-height:44px;field-sizing:content;line-height:1.5;resize:vertical;padding:9px 10px;font-family:inherit}
#app .qPublic fieldset{padding:0;border:0;min-width:0;margin:10px 0 0}
#app .questionnaire .qAdd{color:var(--green);border-color:transparent}
#app .qScroll summary{cursor:pointer;display:flex;align-items:center;color:var(--green)}
#app .qScroll summary::before{content:"＋";margin-right:4px}
#app .qScroll details[open] summary::before{content:"−"}
.qAlert{background:#fff3e5;padding:10px 12px;border-radius:8px;color:#7d370d}
#app .qScroll .qPick{display:flex;align-items:center;gap:8px;min-height:44px;margin:0;cursor:pointer}
#app .qScroll .qPick input{flex:none;width:18px;height:18px;margin:0}
.qAnswer{white-space:pre-wrap}
#app .questionnaire .qFoot button{margin-left:auto}
#app .qFoot [role=alert]{color:#91300e}
@media(max-width:600px){
  #app .questionnaire{width:100vw;max-width:100vw;border:0;border-radius:0;max-height:100dvh;height:100dvh}
  .qHead,.qFoot,.qTabs,.qScroll{padding-inline:12px}
  .qHead,.qFoot{padding-block:6px}
  #app .questionnaire h2{font-size:17px}
  #app .questionnaire :is(input:not([type=checkbox]),select,textarea){font-size:16px}
  #app .qScroll button{padding-inline:8px}
}
</style>
