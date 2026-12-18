<script setup lang="ts">
import { ref, onMounted, computed } from "vue";
import { invoke } from "@tauri-apps/api/core";
import { piece, resolved, type Draft, type Piece } from "./model";
import { endpoint, browserSuggest } from "./assistant";
import { desktop } from "./io";
const props = defineProps<{ d: Draft; p?: Piece }>(),
  emit = defineEmits<{ close: [] }>();
const dialog = ref<HTMLDialogElement>(),
  url = ref("http://127.0.0.1:11434/v1/chat/completions"),
  model = ref(""),
  key = ref(""),
  busy = ref(false),
  context = ref(0),
  question = ref(""),
  reply = ref(""),
  error = ref(""),
  action = ref("只读");
onMounted(() => dialog.value!.showModal());
const payload = computed(
  () =>
    question.value +
    (context.value === 1 && props.p
      ? "\n\n" + props.p.title + "\n" + resolved(props.d, props.p)
      : context.value === 2
        ? "\n\n" + resolved(props.d)
        : ""),
);
async function ask() {
  error.value = "";
  try {
    const request = {
      url: endpoint(url.value),
      key: key.value,
      model: model.value,
      prompt: payload.value,
    };
    if (
      !confirm(
        "将预览中的文字及本次凭据发送给 " +
          request.url +
          " ？" +
          (reply.value ? "成功后将替换当前建议草稿。" : ""),
      )
    )
      return;
    busy.value = true;
    reply.value = desktop
      ? await invoke<string>("suggest", request)
      : await browserSuggest(request);
  } catch (e) {
    error.value = String(e);
  } finally {
    busy.value = false;
    key.value = "";
  }
}
function apply() {
  if (
    action.value === "只读" ||
    !reply.value.trim() ||
    !confirm("确认" + action.value + "？可在文档中撤销。")
  )
    return;
  if (action.value === "追加规则") props.d.rules += "\n\n" + reply.value;
  else props.d.items.push(piece("设计建议", "note", 80, 80, reply.value));
  emit("close");
}
</script>
<template>
  <dialog ref="dialog" @cancel.prevent="emit('close')">
    <div class="line">
      <h2>设计助手</h2>
      <button @click="emit('close')">关闭</button>
    </div>
    <p>
      默认不联网。只发送下方预览的文字，模型不能读取文件或执行操作。可以不连接模型，手动粘贴建议。
    </p>
    <fieldset :disabled="busy">
      <small v-if="!desktop"
        >服务需允许浏览器跨域访问。密钥仅用于本次请求。</small
      >
      <label
        >兼容 Chat Completions 的完整地址<input
          v-model="url"
          type="url"
          autocomplete="off"
          @input="key = ''"
      /></label>
      <label
        >模型<input v-model="model" placeholder="输入服务使用的模型名"
      /></label>
      <label
        >本次密钥 · 本地可留空<input
          type="password"
          autocomplete="off"
          v-model="key"
      /></label>
      <label
        >允许读取<select v-model="context">
          <option :value="0">仅问题</option>
          <option v-if="p" :value="1">当前对象文字</option>
          <option :value="2">规则正文与当前适用章节</option>
        </select></label
      >
      <label
        >设计问题<textarea
          v-model="question"
          placeholder="例如，检查先手优势可能来自哪些规则"
        ></textarea>
      </label>
      <details open>
        <summary>请求预览</summary>
        <pre>{{ payload }}</pre>
      </details>
      <button :disabled="!question.trim() || !model.trim()" @click="ask">
        {{ busy ? "等待响应…" : "确认发送" }}
      </button>
      <p class="warn">{{ error }}</p>
      <label
        >建议草稿<textarea
          v-model="reply"
          placeholder="粘贴或编辑建议"
        ></textarea>
      </label>
      <div class="actions">
        <select v-model="action" aria-label="批准方式">
          <option>只读</option>
          <option>新增便签</option>
          <option>追加规则</option></select
        ><button
          :disabled="!reply.trim() || action === '只读'"
          class="primary"
          @click="apply"
        >
          批准写入
        </button>
      </div>
    </fieldset>
  </dialog>
</template>
<style scoped>
dialog {
  width: min(580px, 92vw);
  max-height: 88vh;
  border: none;
  border-radius: 18px;
  color: inherit;
  padding: 24px;
}
dialog::backdrop {
  background: #132c2a77;
}
fieldset {
  border: 0;
  min-width: 0;
}
pre {
  white-space: pre-wrap;
  overflow: auto;
  overflow-wrap: anywhere;
  max-height: 170px;
}
textarea {
  height: 84px;
}
label {
  display: block;
  margin: 10px auto;
}
</style>
