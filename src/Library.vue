<script setup lang="ts">
import { openLibrary, writeLibrary } from "./personalLibrary";
import { ref, computed, onMounted } from "vue";
import { type Template } from "./layout";
import { clone } from "./batch";
import type { Draft } from "./model";
const props = defineProps<{ d: Draft }>();
import { useAsset, type Entry } from "./asset";
const list = ref<Entry[]>([]),
  message = ref(""),
  busy = ref(true);
const visible=computed(()=>list.value.map((r,i)=>({r,i})).filter(({r})=>!r.card&&!r.set&&!r.part&&!r.behavior&&!r.strategy));
let previous = "[]";
onMounted(async () => {
  try {
    const state=await openLibrary();
    previous=state.raw;
    list.value = state.entries;
    busy.value = false;
  } catch (e) { message.value = String(e) }
});
async function persist(next: Entry[]) {
  if (busy.value) return;
  busy.value = true;
  try {
    previous=await writeLibrary(previous,next);
    list.value = next;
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
  useAsset(props.d, r);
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
  <h3>{{$slots.default?'个人资料库':'模板与图片'}}</h3>
  <slot />
  <p>仅保存在本机。复制到文档后，修改互不影响。</p>
  <p v-if="message" role="status">{{ message }}</p>
  <details open>
    <summary>本机收藏 · {{ visible.length }}</summary>
    <div v-for="{r,i} in visible" :key="i" class="entry">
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
