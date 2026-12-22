<script setup lang="ts">
import { ref, shallowRef, computed, onMounted, nextTick } from "vue";
import { backup, prepareRestore, restoreStatus } from "./backup";
import { parseArchive, summary, type Archive } from "./archive";
import { output, damaged } from "./io";
import type { Draft } from "./model";
const props = defineProps<{ docs: Draft[]; initialFile?: File }>();
const emit = defineEmits<{
  close: [];
  restored: [group: Draft[], space?: Archive["personal"]["space"]];
}>();
const modal = ref<HTMLDialogElement>(),
  status = ref<HTMLElement>(),
  previewPanel = ref<HTMLElement>(),
  input = ref<HTMLInputElement>();
const selected = shallowRef<Archive>(),
  stats = computed(() => selected.value && summary(selected.value));
const progress = ref<"interrupted" | "done">(),
  startOver = ref(false),
  busy = ref(false),
  space = ref(false),
  message = ref(""),
  failed = ref(false);
onMounted(() => {
  modal.value?.showModal();
  const file=props.initialFile;
  if (file) run(() => preview(file));
});
async function run(job: () => Promise<void>) {
  if (busy.value) return;
  busy.value = true;
  failed.value = false;
  message.value = "";
  try {
    await job();
  } catch (e) {
    failed.value = true;
    message.value =
      (e instanceof Error ? e.message : String(e)) +
      (String(e).includes("Quota")
        ? " · 浏览器空间不足，请保留备份并换到有足够空间的浏览器恢复。"
        : "");
  } finally {
    busy.value = false;
    await nextTick();
    const target = message.value ? status.value : previewPanel.value;
    target?.scrollIntoView({ block: "nearest" });
  }
}
function save() {
  run(async () => {
    const raw = await backup(props.docs);
    if (
      await output(
        "Studio-" + new Date().toISOString().slice(0, 10) + ".archive",
        "json",
        raw,
      )
    )
      message.value =
        "已发起导出，请确认文件保存成功。备份含个人设计资料，请妥善保管。";
  });
}
async function preview(file: File) {
  selected.value = undefined;
  progress.value = undefined;
  startOver.value = space.value = false;
  const archive = parseArchive(await file.text());
  progress.value = await restoreStatus(archive);
  selected.value = archive;
}
function choose() {
  const file = input.value?.files?.[0];
  if (!file) return;
  input.value!.value = "";
  run(() => preview(file));
}
function restore() {
  run(async () => {
    const archive = selected.value!;
    const status = await restoreStatus(archive);
    if (status !== progress.value) {
      progress.value = status;
      startOver.value = false;
      throw Error("恢复进度已更改，请先核对本机副本。");
    }
    const plan = await prepareRestore(archive, space.value, startOver.value);
    const notes = [];
    if (plan.resume) notes.push("将复核上次恢复的历史与个人资料，继续写入同一批副本。");
    else if (status) notes.push("这份备份曾在本机导入，新副本可能重复。");
    if (plan.conflicts.length) notes.push("保留本机已有内容。同标识冲突 · " + plan.conflicts.join("、"));
    if (plan.applySpace) notes.push("本机工作空间设置将替换为备份设置。");
    notes.push("合并个人资料并添加 " + archive.rows.length + " 份草稿副本？");
    if (!confirm(notes.join("\n"))) return;
    try {
      const result = await plan.commit();
      emit("restored", result.group, result.applySpace ? result.space : undefined);
      selected.value = undefined;
      message.value = "已恢复 " + result.group.length + " 份草稿，原稿保留。" + result.warning;
    } catch (e) {
      startOver.value = false;
      progress.value = await restoreStatus(archive);
      throw e;
    }
  });
}
</script>
<template>
  <dialog ref="modal" @cancel.prevent="!busy && emit('close')">
    <div class="line">
      <h2>备份与恢复</h2>
      <button :disabled="busy" @click="emit('close')">关闭</button>
    </div>
    <p v-if="!selected">换设备或更新 HTML 前，保存本地整库。两版均可离线恢复。</p>
    <section :class="{ shelf: selected && !damaged.length }">
      <strong>当前工作台 · {{ docs.length }} 份草稿</strong>
      <p v-if="!selected">
        包含项目分组、内嵌素材、制作记录、版本历史、个人配件和素材、资料包与收藏、计算工具及工作空间。密钥和更新设置不随库迁移。
      </p>
      <p v-if="damaged.length" class="warn">
        未包含 {{ damaged.length }} 份已隔离的损坏草稿。
      </p>
      <button :class="{ primary: !selected }" :disabled="busy" @click="save">
        导出整库备份
      </button>
    </section>
    <div class="line">
      <strong>从文件恢复</strong
      ><button :disabled="busy" @click="input?.click()">选择备份文件</button>
      <input hidden type="file" ref="input" accept=".json" @change="choose" />
    </div>
    <section v-if="selected && stats" class="preview" ref="previewPanel">
      <h3>恢复预览</h3>
      <strong>{{ new Date(selected.created).toLocaleString() }}</strong>
      <p>
        {{ selected.rows.length }} 份草稿 · {{ stats.groups }} 个项目 ·
        {{ stats.history }} 个历史版本
      </p>
      <p>
        {{ selected.personal.stock.length }} 种配件 ·
        {{ selected.personal.library.length }} 份素材 ·
        {{ selected.personal.resources.packs.length }} 个资料包 ·
        {{ selected.personal.resources.stars.length }} 项收藏 ·
        {{ selected.personal.calculators.length }} 个工具
      </p>
      <details>
        <summary>查看文档清单</summary>
        <div v-for="r in selected.rows" :key="r.doc.id">
          {{ r.doc.project?.name || "独立文档" }} · {{ r.doc.title }}
        </div>
      </details>
      <p v-if="stats.missing" class="warn">
        {{ stats.missing }} 个来源未包含在备份中，将保留已有预览。
      </p>
      <p>保留原稿，添加项目与草稿副本。个人资料合并，同标识冲突会在确认前列出。</p>
      <div v-if="progress" class="caution">
        <strong>{{ progress === "interrupted" ? "上次恢复进度待核对" : "最近已恢复过这份备份" }}</strong>
        <p v-if="progress === 'interrupted'">继续时会复核上次写入的内容和设置。已有副本或资料有变化时会停下，请先回启动台核对。</p>
        <p v-else>再次恢复会新增一批副本。</p>
        <label><input type="checkbox" v-model="startOver" :disabled="busy" />
          已核对，另建一批副本</label>
      </div>
      <label v-if="!progress || startOver">
        <input type="checkbox" v-model="space" :disabled="busy" />
        同时替换工作空间设置
      </label>
      <button class="primary" :disabled="busy || (progress === 'done' && !startOver)" @click="restore">
        {{ progress === "interrupted" && !startOver ? "核对并继续恢复" : "恢复为副本" }}
      </button>
    </section>
    <p role="status" ref="status" :class="{ warn: failed }">
      {{ busy ? "正在处理，请保持窗口打开…" : message }}
    </p>
  </dialog>
</template>
<style scoped>
dialog {
  width: min(520px, 94vw);
  border: 0;
  border-radius: 18px;
  color: var(--ink);
  padding: 20px;
  max-height: 90dvh;
  overflow: auto;
  overflow-wrap: anywhere;
}
dialog::backdrop {
  background: #122f2a77;
}
.line {
  justify-content: space-between;
}
h2 {
  margin: 0;
}
section {
  background: #eff6f2;
  padding: 15px;
  border-radius: 12px;
  margin: 14px 0;
}
p {
  font-size: 13px;
  line-height: 1.65;
}
label {
  display: flex;
  align-items: center;
  gap: 6px;
  margin: 12px 0;
}
label input {
  width: 18px;
  height: 18px;
  accent-color: #16654f;
}
details {
  max-height: 140px;
  overflow: auto;
}
.shelf {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
  font-size: 13px;
  padding: 10px;
}
[role="status"] { scroll-margin-bottom: 12px; }
.preview h3 { font-size: 16px; margin: 0 0 6px; }
.caution {
  background: #fff7e7;
  border-left: 3px solid #b56715;
  color: #64370f;
  margin: 12px 0;
  padding: 10px 12px;
}
.caution p, .caution label { margin: 6px 0 0; }
label { min-height: 44px; cursor: pointer; }
.line { flex-wrap: wrap; gap: 8px; }
@media (max-width: 460px) {
  dialog { padding: 14px; }
  section { padding: 12px; }
  .preview .primary { width: 100%; }
}
.warn {
  color: #96361d;
}
</style>
