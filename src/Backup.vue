<script setup lang="ts">
import { ref, shallowRef, computed, onMounted } from "vue";
import { backup, prepareRestore } from "./backup";
import { parseArchive, summary, type Archive } from "./archive";
import { output, damaged } from "./io";
import type { Draft } from "./model";
const props = defineProps<{ docs: Draft[]; initialFile?: File }>();
const emit = defineEmits<{
  close: [];
  restored: [group: Draft[], space?: Archive["personal"]["space"]];
}>();
const modal = ref<HTMLDialogElement>(),
  input = ref<HTMLInputElement>();
const selected = shallowRef<Archive>(),
  stats = computed(() => selected.value && summary(selected.value));
const busy = ref(false),
  space = ref(false),
  message = ref(""),
  failed = ref(false);
onMounted(() => {
  modal.value?.showModal();
  const file=props.initialFile;
  if(file) run(async()=>{selected.value=parseArchive(await file.text());});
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
      String(e) +
      (String(e).includes("Quota")
        ? " · 浏览器空间不足，请保留备份并换到有足够空间的浏览器恢复。"
        : "");
  } finally {
    busy.value = false;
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
function choose() {
  const file = input.value?.files?.[0];
  if (!file) return;
  input.value!.value = "";
  selected.value = undefined;
  space.value = false;
  run(async () => {
    selected.value = parseArchive(await file.text());
  });
}
function restore() {
  run(async () => {
    const plan = await prepareRestore(selected.value!, space.value);
    const warning = plan.conflicts.length
      ? "以下同标识扩展保留本机版本：" + plan.conflicts.join("、") + "。\n"
      : "";
    if (
      !confirm(
        warning +
          "合并个人资料并新增 " +
          selected.value!.rows.length +
          " 份草稿副本？" +
          (space.value ? "本机工作空间设置将替换为备份设置。" : ""),
      )
    )
      return;
    const result = await plan.commit();
    emit("restored", result.group, space.value ? result.space : undefined);
    selected.value = undefined;
    message.value = "已恢复 " + result.group.length + " 份草稿，原稿保留。";
  });
}
</script>
<template>
  <dialog ref="modal" @cancel.prevent="!busy && emit('close')">
    <div class="line">
      <h2>备份与恢复</h2>
      <button :disabled="busy" @click="emit('close')">关闭</button>
    </div>
    <p>换设备或更新 HTML 前，保存本地整库。两版均可离线恢复。</p>
    <section>
      <strong>当前工作台 · {{ docs.length }} 份草稿</strong>
      <p>
        包含项目分组、内嵌素材、制作记录、版本历史、个人配件和素材、资料包与收藏、计算工具及工作空间。密钥和更新设置不随库迁移。
      </p>
      <p v-if="damaged.length" class="warn">
        未包含 {{ damaged.length }} 份已隔离的损坏草稿。
      </p>
      <button class="primary" :disabled="busy" @click="save">
        导出整库备份
      </button>
    </section>
    <div class="line">
      <strong>从文件恢复</strong
      ><button :disabled="busy" @click="input?.click()">选择备份文件</button>
      <input hidden type="file" ref="input" accept=".json" @change="choose" />
    </div>
    <section v-if="selected && stats">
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
      <p>草稿与项目作为副本添加，个人资料合并。重复恢复会新增副本。</p>
      <label
        ><input type="checkbox" v-model="space" :disabled="busy" />
        同时替换工作空间设置</label
      >
      <button class="primary" :disabled="busy" @click="restore">
        恢复为副本
      </button>
    </section>
    <p role="status" :class="{ warn: failed }">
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
.warn {
  color: #96361d;
}
</style>
