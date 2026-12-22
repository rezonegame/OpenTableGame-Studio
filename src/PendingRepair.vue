<script setup lang="ts">
import { ref } from "vue";
import type { Draft } from "./model";
import { exportPendingGroup, quarantinePendingGroup, retryPendingGroups, type PendingGroup } from "./io";
import Glyph from "./Glyph.vue";

const props=defineProps<{ groups:PendingGroup[]; docs:Draft[] }>();
const emit=defineEmits<{ refreshed:[fresh:Draft[],isolated:boolean]; open:[d:Draft] }>();
const busy=ref(false), message=ref(""), exported=ref(new Set<string>());
const confirm=ref<HTMLDialogElement>(), selected=ref<PendingGroup>();
const acknowledged=ref(false);
function originals(group:PendingGroup) {
  const ids=new Set(group.conflicts);
  return props.docs.filter(d=>ids.has(d.id));
}
async function save(group:PendingGroup) {
  if (busy.value) return;
  busy.value=true;
  message.value="";
  try {
    if (await exportPendingGroup(group.id)) {
      exported.value.add(group.id);
      message.value="请确认下载文件已保存。完整记录可从启动台「打开文件」导入为独立副本。";
    }
  } catch(e) {message.value="无法导出记录。"+String(e)}
  finally {busy.value=false}
}
function ask(group:PendingGroup) {
  acknowledged.value=false;
  selected.value=group;
  confirm.value?.showModal();
}
async function retry(isolate=false) {
  if (busy.value || (isolate && (!acknowledged.value || !selected.value))) return;
  busy.value=true;
  message.value="";
  let isolated=false;
  try {
    if (isolate) {
      await quarantinePendingGroup(selected.value!.id);
      isolated=true;
    }
    const fresh=await retryPendingGroups();
    exported.value.clear();
    emit("refreshed",fresh,isolated);
    message.value=isolated ? "已隔离这组记录，请核对原项目是否完整。" : "检查完成。仍有未解决的项目，请查看下方说明。";
  } catch(e) {
    message.value=(isolated?"原记录已隔离，请重新打开工作台。":"操作未完成，已保留原稿。")+String(e);
  } finally { busy.value=false; confirm.value?.close() }
}
</script>

<template>
  <section class="pendingRepair" aria-label="待恢复项目">
    <div class="repairHead">
      <Glyph :i="12"/><strong>{{groups.length}} 组项目需要检查</strong>
      <button :disabled="busy" @click="retry()">重新检查</button>
    </div>
    <p>其他草稿可以继续编辑。为避免遗漏，整库备份与恢复、批量导入和升级暂时停用。</p>
    <p role="status" v-if="message">{{message}}</p>
    <div v-for="group in groups" :key="group.id" class="repairGroup">
      <strong>{{group.titles[0] || '未完成的写入'}}{{group.count ? ' · '+group.count+' 份文档' : ''}}</strong>
      <p>{{group.message}}</p>
      <details v-if="group.titles.length>1">
        <summary>查看涉及的文档</summary>
        <ol><li v-for="(title,i) in group.titles" :key="i">{{title || '未命名'}}</li></ol>
      </details>
      <div class="repairActions">
        <button v-for="d in originals(group)" :key="d.id" :disabled="busy" @click="emit('open',d)">查看原稿 · {{d.title || "未命名"}}</button>
        <button class="primary" :disabled="busy || !group.canExport" @click="save(group)">导出待恢复记录</button>
        <button v-if="exported.has(group.id)" :disabled="busy" @click="ask(group)">隔离这组记录</button>
      </div>
    </div>
    <dialog ref="confirm" aria-label="确认隔离" @cancel="busy && $event.preventDefault()">
      <h2>暂停恢复这组项目？</h2>
      <p>工作台会另外保存原始记录，停止自动补写。已经写入的草稿会重新显示，原项目可能不完整。请关闭其他正在编辑的窗口。</p>
      <p>隔离后，可用「打开文件」将完整记录导入为副本。损坏的记录可能无法导入。</p>
      <label><input type="checkbox" v-model="acknowledged" />我已确认导出的记录文件保存在本机</label>
      <div class="repairActions">
        <button :disabled="busy" @click="confirm?.close()">取消</button>
        <button class="primary" :disabled="busy || !acknowledged" @click="retry(true)">确认隔离</button>
      </div>
    </dialog>
  </section>
</template>

<style scoped>
.pendingRepair { max-width:1120px; margin:0 auto 20px; border:1px solid #decba3; border-radius:12px; padding:16px 20px; background:#fff9ed; color:var(--ink); font-size:14px; line-height:1.6; overflow-wrap:anywhere }
.repairHead,.repairActions,.pendingRepair label {display:flex; gap:8px; align-items:center; flex-wrap:wrap}
.repairHead {font-size:17px}
.repairHead .glyph { color:#84501b }
.repairHead button {margin-left:auto}
.repairGroup {border-top:1px solid #e6d9bc; margin-top:10px; padding-top:12px}
.pendingRepair p {margin:6px 0}
.pendingRepair p[role=status] {font-weight:600}
.repairActions {margin-top:12px}
.pendingRepair button {min-height:42px; white-space:normal; overflow-wrap:anywhere}
.pendingRepair ol {max-height:180px; overflow:auto; padding-inline-start:24px}
.pendingRepair dialog {border:1px solid var(--line);width:min(450px,95vw);max-height:92dvh;overflow:auto;border-radius:14px;padding:20px;color:var(--ink)}
.pendingRepair dialog::backdrop { background:#12353155 }
.pendingRepair dialog h2 {font-size:19px}
.pendingRepair label {margin-top:16px;min-height:44px;cursor:pointer}
.pendingRepair input {width:18px;height:18px;accent-color:var(--green)}
.pendingRepair dialog .repairActions {justify-content:flex-end}
@media(max-width:900px) {
  .pendingRepair {padding:12px}
  .pendingRepair button,.pendingRepair summary {min-height:44px}
}
</style>
