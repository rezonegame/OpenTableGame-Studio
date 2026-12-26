<script setup lang="ts">
import { localStorage } from "./storage.ts";
import { onMounted, ref } from "vue";
import type { Draft } from "./model";
import { output } from "./io";
import { bundle } from "./project";
import { checkPortable, endpoints, type readRelease } from "./portableUpdate";

const props = defineProps<{ home: boolean; docs: Draft[]; blocked:string }>();
// 1.9.2 is served to existing 1.x clients through their original URL.
const channel = import.meta.env.VITE_PORTABLE_CHANNEL === "beta" ? "beta" : "stable";
const build = Number(import.meta.env.VITE_PORTABLE_BUILD);
const version = import.meta.env.VITE_APP_VERSION;
const links = endpoints(channel);
const pref = "studio.portable.auto." + channel;
const dialog = ref<HTMLDialogElement>();
const auto = ref(false),
  busy = ref(false),
  message = ref(""),
  backupMessage = ref("");
const found = ref<ReturnType<typeof readRelease>>(null);
onMounted(() => {
  try {
    const saved = localStorage.getItem(pref);
    auto.value = (saved ?? (channel === "stable" ? localStorage.getItem("studio.portable.auto.nightly") : null)) === "yes";
  } catch {
    /* Storage may be disabled. */
  }
  if (auto.value) void check();
});
function toggle(e: Event) {
  auto.value = (e.target as HTMLInputElement).checked;
  try {
    localStorage.setItem(pref, auto.value ? "yes" : "no");
  } catch {
    message.value = "浏览器未允许保存更新偏好。";
    auto.value = false;
  }
}
async function check() {
  if (busy.value) return;
  busy.value = true;
  message.value = "正在检查 GitHub 发布版本…";
  found.value = null;
  try {
    found.value = await checkPortable(channel, build, version);
    message.value = found.value ? "发现新版便携版" : "此通道没有更新的便携版。";
  } catch (e) {
    message.value =
      e instanceof Error && e.name === "Error"
        ? e.message
        : "暂时无法连接 GitHub。请检查网络或打开发布页，离线创作不受影响。";
  } finally {
    busy.value = false;
  }
}
async function fullBackup(){
  if(busy.value || props.blocked)return;
  busy.value=true;
  backupMessage.value="";
  try{
    const raw=await (await import("./backup")).backup(props.docs);
    if(await output("Studio-"+new Date().toISOString().slice(0,10)+".archive","json",raw))
      backupMessage.value="已请求下载整库备份。请确认文件保存成功，换版后在「备份与恢复」中恢复为副本。";
  }catch(e){
    backupMessage.value="整库导出未完成，请保留当前 HTML 和浏览器数据。"+String(e);
  }finally{busy.value=false}
}
async function backup() {
  try {
    const title = "便携版草稿-" + new Date().toISOString().slice(0, 10);
    await output(title + ".otgs", "json", bundle(title, props.docs));
    backupMessage.value = "已请求下载项目包，请在下载目录确认文件。";
  } catch {
    backupMessage.value = "导出失败，请分别打开重要草稿并导出 JSON。";
  }
}
</script>
<template>
  <button v-show="home" class="portable-update" @click="dialog?.showModal()">
    {{ found ? "有新版本" : "版本与更新" }}
  </button>
  <dialog ref="dialog" aria-label="便携版更新">
    <div class="line">
      <h2>版本与更新</h2>
      <button @click="dialog?.close()">关闭</button>
    </div>
    <p>
      <b>单文件便携版 {{ version }}</b> · 检查{{ channel==="stable"?"正式版":"测试版" }}
      {{ build ? "#" + build : "本地构建" }}
    </p>
    <label
      ><input
        type="checkbox"
        :checked="auto"
        @change="toggle"
      />启动时自动检查更新</label
    >
    <p>
      默认离线。检查时仅向 GitHub
      查询本通道的发布信息，不上传草稿，也不会自动下载或替换文件。
    </p>
    <div class="actions">
      <button class="primary" @click="check" :disabled="busy">检查更新</button>
      <a :href="links.page" target="_blank" rel="noopener noreferrer"
        >查看发布页 ↗</a
      >
    </div>
    <p role="status">{{ message }}</p>
    <article v-if="found">
      <b
        >{{ found.version }} · #{{ found.build }} ·
        {{ (found.size / 1048576).toFixed(2) }} MB</b
      >
      <p class="notes">{{ found.notes }}</p>
    </article>
    <section>
      <strong>更换 HTML 前，请先备份草稿</strong>
      <p v-if="blocked" role="alert">{{blocked}}</p>
      <p>
        草稿保存在当前浏览器里。新文件可能无法直接读取旧草稿。建议先到启动台「备份与恢复」导出整库，换版后从同一入口恢复。请保留旧文件。如使用下方的简易项目包，请通过「项目与素材
        → 导入项目包」恢复。
      </p>
      <p v-if="docs.length">
        项目包将
        {{ docs.length }} 份草稿合并为一个项目，不含版本历史和个人偏好。
      </p>
      <div class="actions">
        <button class="primary" :disabled="busy || !!blocked" @click="fullBackup">导出整库备份</button>
        <button v-if="docs.length" :disabled="busy" @click="backup">导出全部草稿</button>
        <a
          v-if="found"
          :href="links.download"
          rel="noopener noreferrer"
          target="_blank"
          download="Studio-Portable.html"
          class="get"
          >下载新版 HTML</a
        >
      </div>
      <small role="status">{{ backupMessage }}</small>
    </section>
  </dialog>
</template>
<style scoped>
.portable-update {
  margin-left: auto;
}
dialog {
  width: min(490px, 92vw);
  border: 1px solid #dde3dc;
  border-radius: 16px;
  padding: 18px 24px;
  color: #203c35;
  max-height: 90vh;
  overflow: auto;
}
dialog::backdrop {
  background: #112e2966;
}
dialog label {
  display: flex;
  align-items: center;
  gap: 7px;
}
dialog input {
  width: 16px;
  height: 16px;
  margin: 0;
  accent-color: #147158;
}
p,
dialog a {
  font-size: 13px;
  overflow-wrap: anywhere;
  line-height: 1.55;
}
a {
  color: #125e4b;
}
.get {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background: #106e57;
  color: white;
  padding: 8px 14px;
  border-radius: 8px;
  text-decoration: none;
}
.notes {
  white-space: pre-line;
  max-height: 155px;
  overflow: auto;
}
section {
  border-radius: 10px;
  padding: 14px;
  background: #fff4dd;
  color: #684516;
  font-size: 14px;
}
section p {
  margin: 7px 0;
}
</style>
