<script setup lang="ts">
import { ref, shallowRef, computed, onMounted } from "vue";
import { imported, validateDraft, tools, type Draft } from "./model";
import { recoveryList } from "./versions";
import type { Snapshot } from "./workspace";

const props=defineProps<{id:string}>();
const emit=defineEmits<{close:[];open:[d:Draft];backup:[]}>();
const modal=ref<HTMLDialogElement>();
const records=shallowRef<Snapshot[]>([]);
const message=ref("正在检查版本历史…"),index=ref(0);
const preview=computed(()=>{
  try {
    const d=validateDraft(JSON.parse(records.value[index.value].data),true);
    return d.id===props.id ? d : undefined;
  } catch {return;}
});
onMounted(async()=>{
  modal.value?.showModal();
  try {
    const {valid,skipped}=await recoveryList(props.id);
    records.value=valid;
    message.value=valid.length ? "" : "没有找到历史版本。可从之前导出的整库备份恢复。";
    if(skipped) message.value+=" 已跳过 "+skipped+" 条异常记录。";
  } catch {message.value="无法读取历史，请保留原件并尝试整库备份。";}
});
function restore(){
  if(!preview.value)return;
  const copy=imported(records.value[index.value].data);
  copy.title+=" · 恢复副本";
  emit("open",copy);
}
</script>
<template>
  <dialog class="rescue historyRecovery" ref="modal" aria-label="恢复草稿" @cancel.prevent="emit('close')">
    <div class="line"><strong>恢复草稿</strong><button @click="emit('close')">关闭</button></div>
    <p>只创建独立副本，保留原稿和历史。制作批次将归档，库存和项目不会自动关联。</p>
    <p role="status">{{message}}</p>
    <template v-if="records.length">
      <label>选择历史版本
        <select v-model="index" aria-label="选择历史版本">
          <option v-for="(r,i) in records" :key="i" :value="i">{{ r.locked ? '已锁定 · ' : '' }}{{r.label}} · {{new Date(r.at).toLocaleString()}}</option>
        </select>
      </label>
      <section v-if="preview">
        <b>{{preview.title || '未命名'}}</b>
        <p>{{tools[preview.tool]}} · {{preview.items.length}} 个对象 · {{preview.plays.length}} 条试玩记录</p>
        <small>{{preview.items.slice(0,4).map(p=>p.title).join('、')}}</small>
        <p>{{preview.rules.slice(0,150)}}</p>
      </section>
      <p v-else>此版本已损坏或不属于该文档，请选择其他版本。</p>
    </template>
    <div class="actions">
      <button @click="emit('backup')">从整库备份恢复</button>
      <button class="primary" :disabled="!preview" @click="restore">打开恢复副本</button>
    </div>
  </dialog>
</template>
