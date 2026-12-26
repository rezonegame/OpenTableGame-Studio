import type { Draft } from "./model.ts";
import type { Session } from "./design.ts";

// The only join key carried out of Studio is a random, public form id.
// The private session, game and goal never enter the player's copy.
export type Form = {
  id:string; sessionId:string; title:string; created:number; scale:string; prompts:string[];
};
export type ResponseRecord = {
  formId:string; id:string; score?:number; answers:string[];
};
export type Questions = Pick<Form,"title"|"scale"|"prompts">;
export const replyFormat="otgs.reply/1";
export const maxReplyBytes=49152;
export const maxBatch=60;
export const defaultQuestions=():Questions=>({
  title:"这一局，你的感受如何？",
  scale:"我有机会自己做重要决定。",
  prompts:["哪一次选择最让你投入？","有没有让你犹豫或跟不上进度的地方？"],
});

const uuid=(v:unknown):v is string=>typeof v==="string" &&
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(v);
const line=(s:unknown,n:number)=>typeof s==="string"&&s.length<=n&&s.trim().length>0&&!/[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(s);
function validQuestions(f:Questions){
  return line(f.title,80)&&line(f.scale,180)&&Array.isArray(f.prompts)&&
    f.prompts.length>=1&&f.prompts.length<=4&&f.prompts.every(p=>line(p,180));
}
function validResponse(r:ResponseRecord,f:Form){
  return uuid(r.id)&&r.formId===f.id&&Array.isArray(r.answers)&&
    r.answers.length===f.prompts.length&&
    r.answers.every(a=>typeof a==="string"&&a.length<=1500&&!/[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(a))&&
    (r.score===undefined ? r.answers.some(a=>a.trim()) : Number.isSafeInteger(r.score)&&r.score>=1&&r.score<=5);
}

export function validForms(d:Draft):boolean {
  if(!Array.isArray(d.plays)|| (d.forms!==undefined&&!Array.isArray(d.forms)))return false;
  if(!d.forms?.length)return d.plays.every(v=>v?.response===undefined);
  if(!Array.isArray(d.sessions))return false;
  const sessions=new Set<string>(), forms=new Map<string,Form>(), used=new Set<string>();
  for(const s of d.sessions)if(s?.id){
    if(sessions.has(s.id))return false;
    sessions.add(s.id);
  }
  for(const f of d.forms){
    if(!f||!uuid(f.id)||forms.has(f.id)||typeof f.sessionId!=="string"||!sessions.has(f.sessionId)||
      !Number.isSafeInteger(f.created)||f.created<0||!validQuestions(f))return false;
    forms.set(f.id,f);
  }
  return d.plays.every(v=>{
    if(v?.response===undefined)return true;
    const r=v.response,f=r&&forms.get(r.formId);
    if(v.source!=="note"||!f||used.has(r.id)||f.sessionId!==v.sessionId||!validResponse(r,f))return false;
    used.add(r.id);
    return true;
  });
}

export function prepareForm(d:Draft,session:Session,q:Questions,created=Date.now()):Form{
  if(!d.sessions?.includes(session))throw Error("场次已变化，请重新选择。");
  if(!validQuestions(q))throw Error("请填写问卷标题、评分题和至少一个文字问题。");
  const title=q.title.trim(),scale=q.scale.trim(),prompts=q.prompts.map(p=>p.trim());
  const prior=d.forms?.find(f=>f.sessionId===session.id&&f.title===title&&f.scale===scale&&
    f.prompts.length===prompts.length&&f.prompts.every((p,i)=>p===prompts[i]));
  return prior??{id:crypto.randomUUID(),sessionId:session.id||crypto.randomUUID(),created,title,scale,prompts};
}

// Publish only after the device accepted the download. Never mutate a previously
// issued form while editing the next one: its late replies still need the original.
export function registerForm(d:Draft,session:Session,f:Form){
  if(!d.sessions?.includes(session)||(session.id&&session.id!==f.sessionId))
    throw Error("场次已变化，请在原场次重新导出后分发。");
  if(d.forms?.some(row=>row.id===f.id))return;
  session.id=f.sessionId;
  (d.forms??=[]).unshift(f);
}

export type Preview={reply:ResponseRecord;form:Form;session:Session};
export function parseReply(raw:string):ResponseRecord{
  const problem="请选择玩家导出的回答 JSON。";
  if(!raw||raw.length>maxReplyBytes)throw Error(problem);
  let data;
  try{data=JSON.parse(raw.replace(/^\uFEFF/,""))}catch{throw Error(problem)}
  if(!data||data.format!==replyFormat||!uuid(data.formId)||!uuid(data.id)||
      !Object.keys(data).every(k=>["format","id","formId","score","answers"].includes(k)))
    throw Error(problem);
  const {formId,id,score,answers}=data;
  return {formId,id,score,answers};
}
export function previewReply(d:Draft,r:ResponseRecord,seen:Set<string>):Preview{
  const f=d.forms?.find(form=>form.id===r.formId);
  const s=f&&d.sessions?.find(session=>session.id===f.sessionId);
  if(!f||!s)throw Error("本稿找不到对应问卷，请打开当时发放问卷的作品。");
  if(!validResponse(r,f))throw Error("题数、分值或内容不符合原问卷。");
  if(seen.has(r.id)||d.plays.some(v=>v.response?.id===r.id))throw Error("这份回答已收到，已排除重复。");
  seen.add(r.id);
  return {form:f,session:s,reply:r};
}

export function receive(d:Draft,rows:Preview[],now=Date.now()){
  if(!rows.length||rows.length>maxBatch)throw Error("请重新选择回答。");
  const seen=new Set<string>();
  const notes=rows.map(row=>{
    const {reply:r,form:f,session:s}=previewReply(d,row.reply,seen);
    if(s!==row.session||f!==row.form)throw Error("原场次有变化，请重新核对。");
    const text=[
      f.title,
      f.scale+"  "+(r.score===undefined?"未评分":r.score+" / 5"),
      ...f.prompts.map((q,i)=>q+"\n"+(r.answers[i].trim()?r.answers[i]:"（未填写）")),
    ].join("\n\n");
    return {
      id:crypto.randomUUID(),source:"note" as const,tag:"匿名问卷",date:now,price:s.price,
      configuration:s.config,issueId:s.issueId,issueTitle:s.issueTitle,sessionId:s.id,
      goalId:s.goalId,goalTitle:s.goalTitle,response:r,text,
    };
  });
  d.plays.unshift(...notes);
  return notes.length;
}

const esc=(s:string)=>s.replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;")
  .replaceAll('"',"&quot;").replaceAll("'","&#39;");

// Anonymous, offline HTML. All author text is escaped into text nodes. The
// script reads only a public UUID, a numeric selection and the local inputs.
export function playerPage(f:Form):string{
  if(!validQuestions(f)||!uuid(f.id))throw Error("问卷信息不完整。");
  return `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none';script-src 'unsafe-inline';style-src 'unsafe-inline';form-action 'none';base-uri 'none'">
<title>${esc(f.title)}</title>
<style>
*{box-sizing:border-box}
body{margin:0;font:16px/1.6 system-ui,"Microsoft YaHei",sans-serif;background:#f5f6f6;color:#1b302f}
main{margin:clamp(0px,4vw,40px) auto;max-width:640px;background:white;padding:clamp(16px,5vw,34px);border-top:5px solid #10644f;overflow-wrap:anywhere}
h1{font-size:clamp(22px,4vw,28px);margin:6px 0;line-height:1.35}
p{font-size:14px;margin:6px 0;color:#506762}
strong,#message{color:#10644f;font-size:14px}
fieldset{min-width:0;border:0;margin:20px 0 15px;padding:0}
legend,label{font-weight:600;padding:0}
label{display:block;margin-top:14px}
.row{display:flex;gap:6px;justify-content:space-between;align-items:center}
.row label{position:relative;flex:1;cursor:pointer;margin:9px 0 3px}
.row input{position:absolute;inset:0;height:100%;width:100%;opacity:0;margin:0;cursor:pointer}
span,textarea,button{border:1px solid #94aba6;border-radius:8px;min-height:46px;background:white;color:inherit;font:inherit}
span{display:grid;place-items:center}
input:checked+span,button:first-child{background:#10644f;color:white;border-color:#10644f}
input:focus-visible+span,:focus-visible{outline:3px solid #aa650c;outline-offset:2px}
small{color:#506762;font-size:13px}
textarea{width:100%;margin-top:6px;display:block;resize:vertical;min-height:88px;padding:8px 10px;font-weight:400}
nav{display:flex;gap:8px;margin:20px 0 6px;flex-wrap:wrap}
button{padding:8px 14px;font-weight:600;cursor:pointer}
button:first-child{flex:1}
details{margin-top:10px;font-size:14px}summary{cursor:pointer;padding:10px 0;min-height:44px}
#message:empty{display:none}
@media(max-width:640px){main{margin:0;min-height:100vh}}
</style></head>
<body data-form="${f.id}"><main>
<strong>匿名试玩反馈</strong>
<h1>${esc(f.title)}</h1>
<p>只需回答一题。不必写姓名，回答仅保存在你下载的文件里。</p>
<form autocomplete="off" spellcheck="false">
<fieldset><legend>${esc(f.scale)}</legend>
<div class="row">${[1,2,3,4,5].map(n=>`<label><input type="radio" name="score" value="${n}"><span>${n}</span></label>`).join("")}</div>
<div class="row"><small>完全不同意</small><small>非常同意</small></div></fieldset>
${f.prompts.map(q=>`<label>${esc(q)}<textarea rows="2" maxlength="1500"></textarea></label>`).join("")}
<nav><button type="submit">保存回答</button><button type="button" id="next">下一位</button></nav>
<p id="message" role="status"></p>
<p>保存后，将下载的 JSON 文件交给组织者。换人时点「下一位」清空本页。</p>
</form>
<details><summary>无法下载？复制回答文本</summary>
<p>复制以下全部文字，交给组织者在「回收回答」中粘贴。</p>
<textarea aria-label="回答文本" readonly></textarea></details>
</main>
<script>
"use strict";
const form=document.querySelector('form'), note=document.querySelector('#message');
const copy=document.querySelector('details textarea'), help=document.querySelector('details');
function newId(){
 if(crypto.randomUUID)return crypto.randomUUID();
 const b=crypto.getRandomValues(new Uint8Array(16));
 b[6]=(b[6]&15)|64;b[8]=(b[8]&63)|128;
 return Array.from(b,(n,i)=>([4,6,8,10].includes(i)?'-':'')+n.toString(16).padStart(2,'0')).join('');
}
let id=newId();
function reply(){
 const score=Number(form.elements.score.value)||undefined;
 const answers=Array.from(form.querySelectorAll('textarea'),e=>e.value);
 if(!score&&!answers.some(s=>s.trim()))return '';
 return JSON.stringify({format:'${replyFormat}',formId:document.body.dataset.form,id,score,answers});
}
function refresh(){copy.value=reply(); note.textContent=''}
form.addEventListener('input',refresh);
help.addEventListener('toggle',()=>{copy.value=reply();if(help.open&&!copy.value)note.textContent='请先选一个分数或写下一句话。'});
copy.addEventListener('click',()=>copy.select());
form.addEventListener('submit',event=>{
 event.preventDefault();
 const raw=reply();
 if(!raw){note.textContent='请先选一个分数或写下一句话。';return}
 const link=document.createElement('a');
 link.download='试玩回答-'+id.slice(0,8)+'.json';
 link.href=URL.createObjectURL(new Blob([raw],{type:'application/json'}));
 link.click();setTimeout(()=>URL.revokeObjectURL(link.href),30000);
 note.textContent='请检查下载列表。若保存多次，只交最后一份。';
});
document.querySelector('#next').addEventListener('click',()=>{
 if(reply()&&!confirm('确认已经保存？本页的评分和文字会清空。'))return;
 form.reset();id=newId();help.open=false;refresh();window.scrollTo(0,0);
});
window.addEventListener('pageshow',e=>{if(e.persisted){form.reset();id=newId();refresh()}});
<\/script></body></html>`;
}
