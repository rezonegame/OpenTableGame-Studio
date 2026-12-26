<script setup lang="ts">
import { documentLabel, familyCaption } from "./documentIdentity";
import {ref} from "vue";
import type {Draft} from "./model";
import {tools} from "./catalog";
const props=defineProps<{
 doc:Draft;tabs:Draft[];status:string;focus:boolean;professional:boolean;
 past:boolean;future:boolean;enabled:boolean;canUndo:boolean;canRedo:boolean;
}>();
const emit=defineEmits<{
 open:[Draft];closeTab:[];split:[];family:[];resources:[];idea:[];review:[];shelf:[];assistant:[];settings:[];
 menu:[name?:"工作空间"|"版本历史"|"跨文档引用"];help:[];commands:[];home:[];toggle:[];travel:[n:number];history:[back:boolean];save:[];export:[];
}>();
const dialog=ref<HTMLDialogElement>();
function close(){dialog.value?.close()}
function showModal(){dialog.value?.showModal();dialog.value?.scrollTo(0,0)}
function pick(e:Event){
 const d=props.tabs.find(t=>t.id===(e.target as HTMLSelectElement).value);
 if(d){close();emit("open",d)}
}
function beforeAction(e:MouseEvent){
 if((e.target as Element).closest("button:enabled"))close();
}
defineExpose({close,showModal});
</script>
<template>
 <dialog class="toolMenu" ref="dialog" aria-label="文档工具">
  <div class="mobileTop">
   <div><b>{{doc.title||'未命名'}}</b><small v-if="doc.family" class="mobileEdition">{{ familyCaption(doc) }}</small><small>{{tools[doc.tool]}} · {{status}}</small></div>
   <button @click="close">关闭</button>
  </div>
  <label v-if="tabs.length>1" class="tabChoice">切换文档
   <select aria-label="切换文档" :value="doc.id" @change="pick">
    <option v-for="t in tabs" :key="t.id" :value="t.id">{{documentLabel(t)}} · {{tools[t.tool]}}</option>
   </select>
  </label>
  <div @click.capture="beforeAction">
   <div class="toolGrid shortcuts191">
    <button v-if="focus" :disabled="!canUndo" @click="emit('history',true)">撤销</button>
    <button v-if="focus" :disabled="!canRedo" @click="emit('history',false)">重做</button>
    <button @click="emit('save')">{{status==='保存失败'?'重试保存':'保存草稿'}}</button>
    <button @click="emit('export')">导出 JSON</button>
    <button @click="emit('toggle')">{{focus?'切换标准模式':'切换极简模式'}}</button>
    <button @click="emit('home')">启动台</button>
   </div>
   <h3>当前组件</h3>
   <div class="toolGrid">
    <button @click="emit('commands')">本页操作</button><button @click="emit('help')">操作指南</button>
    <button @click="emit('review')">设计检查</button><button @click="emit('shelf')">设计对象</button>
    <button @click="emit('resources')">相关知识</button><button @click="emit('idea')">创意原型</button>
    <button v-if="enabled" @click="emit('assistant')">设计助手</button>
    <button v-if="past" @click="emit('travel',-1)">← 上一组件</button>
    <button v-if="future" @click="emit('travel',1)">下一组件 →</button>
   </div>
   <h3>作品与工作空间</h3>
   <div class="toolGrid">
    <button @click="emit('family')">游戏家族</button>
    <button @click="emit('menu','版本历史')">版本历史</button>
    <button @click="emit('menu','跨文档引用')">跨文档引用</button>
    <button @click="emit('menu','工作空间')">工作空间</button>
    <button @click="emit('menu')">命令面板</button>
    <button @click="emit('settings')">设置</button>
    <button v-if="professional" @click="emit('split')">关闭分屏</button>
    <button v-if="tabs.length>1" @click="emit('closeTab')">关闭当前标签</button>
   </div>
  </div>
 </dialog>
</template>
<style scoped>
#app .toolMenu{padding:0 14px 14px;width:min(96vw,430px);max-height:92dvh;overscroll-behavior:contain}
#app .toolMenu button{min-height:44px;font-size:14px}
#app .toolMenu .shortcuts191 button{background:#e4f2eb;color:#105442;border-color:#c9dfd4}
#app .toolMenu h3{color:#366257;font-size:13px;margin:17px 0 7px}
#app .toolMenu .toolGrid{grid-template-columns:repeat(2,minmax(0,1fr));gap:6px}
.mobileTop{position:sticky;top:0;z-index:1;display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:center;gap:10px;padding:12px 0;border-bottom:1px solid var(--line);margin-bottom:12px;background:white}
.mobileTop small,.mobileTop b{display:block;color:#20453d;white-space:normal}
.mobileTop b{font-size:16px;overflow:hidden;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical}
.mobileTop small{font-size:13px;margin-top:3px}
.mobileTop .mobileEdition{font-weight:500;color:#20624f;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
</style>
