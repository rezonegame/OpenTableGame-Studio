<script setup lang="ts">
import { ref, onMounted } from "vue";
import { invoke } from "@tauri-apps/api/core";
import { desktop } from "./io";
import { libraryValid, type Template } from "./layout";
import { clone } from "./batch";
import type { Draft } from "./model";
const props = defineProps<{ d: Draft }>();
type Entry = {
  name: string;
  media: Record<string, string>;
  template?: Template;
};
const list = ref<Entry[]>([]),
  message = ref(""),
  busy = ref(true);
const key = "otgs.personal.v1";
let previous = "[]";
async function read(): Promise<string> {
  return desktop
    ? await invoke<string>("read_library")
    : (localStorage.getItem(key) ?? "[]");
}
onMounted(async () => {
  try {
    previous = await read();
    const data = JSON.parse(previous);
    if (
      !Array.isArray(data) ||
      !data.every(
        (r) =>
          r &&
          typeof r.name === "string" &&
          r.media &&
          libraryValid({
            media: r.media,
            templates: r.template ? [r.template] : [],
          } as Draft),
      )
    )
      throw Error("资料库格式有误，已停止写入");
    list.value = data;
    busy.value = false;
  } catch (e) {
    message.value = String(e);
  }
});
async function persist(next: Entry[]) {
  if (busy.value) return;
  busy.value = true;
  try {
    const raw = JSON.stringify(next);
    if ((await read()) !== previous)
      throw Error("资料库已在其他窗口更改，请重新进入批量设计");
    if (desktop) await invoke("write_library", { data: raw });
    else localStorage.setItem(key, raw);
    list.value = next;
    previous = raw;
    message.value = "个人资料库已保存";
  } catch (e) {
    message.value = "保存失败 · " + String(e);
  } finally {
    busy.value = false;
  }
}
function collect(t: Template) {
  const media: Entry["media"] = {};
  for (const l of t.layout.layers)
    if (l.kind === "image") media[l.text] = props.d.media![l.text];
  persist([...list.value, { name: t.name, template: clone(t), media }]);
}
function collectImage(id: string, i: number) {
  const name = prompt("图片名称", "图片 " + (i + 1))?.trim();
  if (name)
    persist([...list.value, { name, media: { [id]: props.d.media![id] } }]);
}
function use(r: Entry) {
  const d = props.d;
  const ids = new Map<string, string>();
  for (const [k, url] of Object.entries(r.media)) {
    d.media ??= {};
    const id =
      Object.keys(d.media).find((id) => d.media![id] === url) ??
      crypto.randomUUID();
    d.media[id] = url;
    ids.set(k, id);
    if (!r.template) {
      d.assets ??= [];
      if (!d.assets.includes(id)) d.assets.push(id);
    }
  }
  if (r.template) {
    const t = clone(r.template);
    t.id = crypto.randomUUID();
    for (const l of t.layout.layers)
      if (l.kind === "image") l.text = ids.get(l.text)!;
    d.templates ??= [];
    d.templates.push(t);
  }
  message.value = r.template
    ? "已复制到文档模板"
    : "已复制，可在视觉排版选择图片";
}
function remove(i: number) {
  if (confirm("从个人库移除？各文档中的副本将保留。"))
    persist(list.value.filter((_, n) => i !== n));
}
</script>
<template>
  <h3>个人资料库</h3>
  <p>仅保存在本机。复制到文档后，修改互不影响。</p>
  <p v-if="message" role="status">{{ message }}</p>
  <details open>
    <summary>本机收藏 · {{ list.length }}</summary>
    <div v-for="(r, i) in list" :key="i" class="entry">
      <img v-if="!r.template" :src="Object.values(r.media)[0]" alt="" /><b
        >{{ r.template ? "模板" : "图片" }} · {{ r.name }}</b
      >
      <div>
        <button @click="use(r)">复制到文档</button
        ><button :disabled="busy" @click="remove(i)">移除</button>
      </div>
    </div>
  </details>
  <details open>
    <summary>收藏当前文档资源</summary>
    <div v-for="(t, i) in d.templates" :key="i">
      <button :disabled="busy" @click="collect(t)">
        ＋ 收藏模板 · {{ t.name }}
      </button>
    </div>
    <button
      v-for="(src, id, i) in d.media"
      :key="id"
      :disabled="busy"
      @click="collectImage(String(id), i)"
    >
      <img :src="src" alt="" /> 收藏图片 {{ i + 1 }}
    </button>
    <p v-if="!d.templates?.length && !Object.keys(d.media ?? {}).length">
      在配件排版中添加图片或另存模板后，即可收藏。
    </p>
  </details>
  <hr />
</template>
<style scoped>
summary {
  cursor: pointer;
  margin: 12px 0;
  font-weight: 600;
}
.entry {
  border-bottom: 1px solid #d6e0da;
  padding: 8px 0;
  font-size: 13px;
}
button,
.entry {
  overflow-wrap: anywhere;
  max-width: 100%;
}
img {
  vertical-align: middle;
  object-fit: contain;
  width: 36px;
  height: 36px;
}
</style>
