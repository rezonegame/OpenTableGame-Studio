<script setup lang="ts">
import { localStorage } from "./storage.ts";
import { ref, onMounted, watch } from "vue";
import { invoke } from "@tauri-apps/api/core";
import { flushWrites } from "./io";
import { flushVersions } from "./versions";
const props=defineProps<{ home: boolean; blocked:string }>();
type Meta = {
  version: string;
  channel: string;
  build: number;
  notes: string;
  size: number;
};
const info = ref<{
  version: string;
  build: number;
  rollback: boolean;
  channel: string;
}>();
function setting(key:string){try{return localStorage.getItem(key)}catch{return null}}
function remember(key:string,value:string){try{localStorage.setItem(key,value)}catch{message.value="更新偏好无法保存。"}}
// 1.x silently stored the build channel ("nightly") on first launch.
const explicit = setting("studio.channel.explicit");
const legacy = setting("studio.channel");
const channel = ref(explicit || (legacy === "beta" ? "beta" : "stable"));
const auto = ref(setting("studio.auto") === "yes");
const dialog = ref<HTMLDialogElement>();
const message = ref(""),
  busy = ref(false),
  found = ref<Meta | null>(null),
  applying = ref(false);
onMounted(async () => {
  info.value = await invoke("update_info");
  if (auto.value) await check(false);
});
watch(channel, (v) => {
  remember("studio.channel.explicit", v);
  found.value = null;
  message.value = "";
});
watch(auto, (v) => remember("studio.auto", v ? "yes" : "no"));
async function check(offline: boolean) {
  if (busy.value) return;
  busy.value = true;
  message.value = offline ? "请选择 .otgs 文件" : "正在检查 GitHub 发布版本…";
  found.value = null;
  try {
    found.value = await invoke("update_check", {
      channel: channel.value,
      offline,
    });
    message.value = found.value ? "已验证发布签名" : "没有可用的更高版本";
  } catch (e) {
    message.value = String(e);
  } finally {
    busy.value = false;
  }
}
async function apply(rollback = false) {
  if(props.blocked || applying.value)return;
  if (
    !confirm(
      rollback
        ? "备份当前草稿并回到上一个程序版本？草稿不会回退。"
        : "确认切换到 " +
            found.value?.channel +
            " #" +
            found.value?.build +
            "？将备份草稿并重新启动工作台。",
    )
  )
    return;
  busy.value = applying.value = true;
  message.value = "正在校验更新、备份草稿并启动，请保持窗口打开。";
  try {
    await flushWrites();
    await flushVersions();
    if(props.blocked)throw Error(props.blocked);
    await invoke("update_apply", { expected: rollback ? null : found.value });
  } catch (e) {
    message.value = "未完成切换。" + String(e);
    found.value = null;
  } finally {
    busy.value = applying.value = false;
  }
}
</script>
<template>
  <button v-show="home" class="launch-update" @click="dialog?.showModal()">
    {{ found ? "有新版本" : "版本与更新" }}
  </button>
  <dialog ref="dialog" @cancel="applying && $event.preventDefault()">
    <div class="line">
      <h2>版本与更新</h2>
      <button :disabled="applying" @click="dialog?.close()">关闭</button>
    </div>
    <p v-if="info">
      OpenTableGame Studio　{{ info.version }} · {{ info.channel }} #{{
        info.build
      }}
    </p>
    <label
      >检查更新通道　<select v-model="channel" :disabled="busy">
        <option value="stable">Stable · 正式版</option>
        <option value="beta">Beta · 测试版</option>
        <option value="nightly">Nightly · 开发版</option>
      </select></label
    >
    <p v-if="!explicit && legacy==='nightly' && channel==='stable'">1.x 默认通道已转到正式版。需要开发版时，可在上方重新选择。</p>
    <label
      ><input class="opt" type="checkbox" v-model="auto" :disabled="busy" />
      启动时检查 GitHub（不自动安装）</label
    >
    <div class="actions">
      <button class="primary" :disabled="busy" @click="check(false)">
        检查更新</button
      ><button :disabled="busy" @click="check(true)">导入离线包</button>
    </div>
    <p role="status">{{ message }}</p>
    <p v-if="blocked" role="alert">{{ blocked }}</p>
    <article v-if="found">
      <b
        >{{ found.version }} · {{ found.channel }} #{{ found.build }} ·
        {{ (found.size / 1048576).toFixed(1) }} MB</b
      >
      <p>{{ found.notes }}</p>
      <button :disabled="busy || !!blocked" class="primary" @click="apply()">
        确认升级并重启
      </button>
    </article>
    <hr />
    <p>
      切换前自动备份草稿、历史、库存、个人素材与设计资料。请先关闭其他工作台窗口并另存整库备份。启动成功后仅保留当前和上一版更新。请保留原始启动入口。回退不会还原草稿。离线包独立校验，不受所选通道限制。
    </p>
    <button v-if="info?.rollback" :disabled="busy || !!blocked" @click="apply(true)">
      回到上一版本
    </button>
  </dialog>
</template>
<style scoped>
dialog {
  width: min(480px, 90vw);
  color: #203c35;
  border: 1px solid #dde3dc;
  border-radius: 16px;
  padding: 16px 24px;
}
dialog::backdrop {
  background: #112e2966;
}
dialog label {
  display: flex;
  align-items: center;
  gap: 6px;
}
select {
  padding: 7px;
  border: 1px solid #bfcdc8;
  border-radius: 6px;
  background: white;
}
input.opt {
  width: auto;
  margin: 0;
}
p {
  overflow-wrap: anywhere;
  font-size: 13px;
}
.launch-update {
  margin-left: auto;
}
article p {
  white-space: pre-line;
}
</style>
