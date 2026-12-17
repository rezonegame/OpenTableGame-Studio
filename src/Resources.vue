<script setup lang="ts">
import { ref, onMounted, computed, watch } from "vue";
import { invoke } from "@tauri-apps/api/core";
import { desktop, output } from "./io";
import {
  core,
  empty,
  parsePack,
  install,
  readShelf,
  catalog,
  find,
  categories,
  template,
  type Pack,
  type Shelf,
} from "./resources";
import type { Method } from "./model";
defineProps<{ pairing?: boolean }>();
const emit = defineEmits<{ close: []; use: [m: Method] }>();
const dialog = ref<HTMLDialogElement>(),
  input = ref<HTMLInputElement>();
const shelf = ref(empty()),
  manage = ref(false),
  favorite = ref(false),
  q = ref(""),
  kind = ref(""),
  pack = ref(""),
  selected = ref(""),
  notice = ref(""),
  busy = ref(false),
  failed = ref(false),
  limit = ref(60);
const pending = ref<Pack>();
const all = computed(() => catalog(shelf.value));
const hits = computed(() =>
  find(
    all.value,
    q.value,
    kind.value,
    pack.value,
    favorite.value ? shelf.value.stars : undefined,
  ),
);
const current = computed(
  () => hits.value.find((x) => x.key === selected.value) ?? hits.value[0],
);
const storage = "otgs.resources";
onMounted(async () => {
  dialog.value!.showModal();
  busy.value = true;
  try {
    shelf.value = readShelf(
      desktop
        ? await invoke<string>("read_resources")
        : localStorage.getItem(storage),
    );
  } catch (e) {
    failed.value = true;
    notice.value = "本地资料加载失败，已暂停写入。" + String(e);
  } finally {
    busy.value = false;
  }
});
watch([q, kind, pack, favorite], () => {
  selected.value = "";
  limit.value = 60;
});
function clear() {
  kind.value = "";
  pack.value = "";
  q.value = "";
  favorite.value = false;
  selected.value = "";
}
async function save(next: Shelf, msg = "") {
  if (busy.value || failed.value) return;
  busy.value = true;
  try {
    const data = JSON.stringify(next);
    if (desktop) await invoke("write_resources", { data });
    else localStorage.setItem(storage, data);
    shelf.value = next;
    notice.value = msg;
    pending.value = undefined;
  } catch (e) {
    notice.value = "保存失败，原资料未更改。" + String(e);
  } finally {
    busy.value = false;
  }
}
function toggle(a: string[], k: string) {
  return a.includes(k) ? a.filter((v) => v !== k) : [...a, k];
}
async function load() {
  const f = input.value?.files?.[0];
  if (!f) return;
  input.value!.value = "";
  pending.value = undefined;
  notice.value = "";
  busy.value = true;
  try {
    if (f.size > 1048576) throw Error("单个资料包不得超过 1 MB");
    const p = parsePack(await f.text());
    install(shelf.value, p);
    pending.value = p;
  } catch (e) {
    notice.value = String(e);
  } finally {
    busy.value = false;
  }
}
function remove(p: Pack) {
  if (!confirm("移除「" + p.title + "」及其收藏？文档中已复制的内容会保留。"))
    return;
  const s = shelf.value;
  save(
    {
      packs: s.packs.filter((x) => x.id !== p.id),
      disabled: s.disabled.filter((x) => x !== p.id),
      stars: s.stars.filter((x) => !x.startsWith(p.id + "/")),
    },
    "已移除",
  );
  clear();
}
async function download(p: Pack) {
  try {
    await output(p.id + ".resources", "json", JSON.stringify(p, null, 2));
  } catch (e) {
    notice.value = String(e);
  }
}
function take() {
  if (current.value) emit("use", template(current.value));
}
</script>
<template>
  <dialog
    ref="dialog"
    class="resources"
    aria-label="设计资源库"
    @cancel="busy ? $event.preventDefault() : emit('close')"
  >
    <div class="top">
      <h2>设计资源库</h2>
      <button :aria-pressed="!manage" @click="manage = false">浏览资料</button
      ><button :aria-pressed="manage" @click="manage = true">管理资料包</button
      ><button
        :disabled="busy"
        style="margin-left: auto"
        @click="emit('close')"
      >
        关闭资料库
      </button>
    </div>
    <p v-if="notice" role="status">{{ notice }}</p>
    <section v-if="manage" class="manage">
      <h3>本机资料包</h3>
      <p>
        通过 JSON 离线安装，先预览再写入。更新需要相同 ID
        和更高版本。停用或移除不会修改文档中的副本。
      </p>
      <input ref="input" hidden type="file" accept=".json" @change="load" />
      <button
        class="primary"
        :disabled="busy || failed"
        @click="input?.click()"
      >
        导入资料包
      </button>
      <div v-if="pending" class="preview">
        <b
          >{{ pending.title }} · v{{ pending.version }} ·
          {{ pending.entries.length }} 条</b
        >
        <p>
          {{ pending.id }}　{{
            pending.entries
              .slice(0, 4)
              .map((x) => x.name)
              .join("、")
          }}
        </p>
        <button
          class="primary"
          :disabled="busy"
          @click="save(install(shelf, pending), '已安装 ' + pending.title)"
        >
          {{
            shelf.packs.some((x) => x.id === pending?.id)
              ? "确认更新"
              : "确认安装"
          }}
        </button>
        <button :disabled="busy" @click="pending = undefined">取消导入</button>
      </div>
      <div class="pack" v-for="p in [core, ...shelf.packs]" :key="p.id">
        <div>
          <b>{{ p.title }}</b
          ><small
            >{{ p.id }} · v{{ p.version }} · {{ p.entries.length }} 条</small
          >
        </div>
        <button @click="download(p)">导出资料包</button>
        <template v-if="p.id !== 'core'"
          ><button
            :disabled="busy || failed"
            @click="
              save({ ...shelf, disabled: toggle(shelf.disabled, p.id) });
              clear();
            "
          >
            {{ shelf.disabled.includes(p.id) ? "启用" : "停用" }}
          </button>
          <button class="danger" :disabled="busy || failed" @click="remove(p)">
            移除资料包
          </button></template
        >
      </div>
    </section>
    <template v-else>
      <div class="filters">
        <input
          type="search"
          aria-label="搜索设计资料"
          placeholder="搜索机制、变体或试玩问题"
          v-model="q"
        />
        <select aria-label="资料分类" v-model="kind">
          <option value="">全部分类</option>
          <option v-for="c in categories" :key="c">{{ c }}</option>
        </select>
        <select aria-label="资料来源" v-model="pack">
          <option value="">全部来源</option>
          <option
            v-for="p in [core, ...shelf.packs].filter(
              (x) => !shelf.disabled.includes(x.id),
            )"
            :value="p.id"
            :key="p.id"
          >
            {{ p.title }}
          </option>
        </select>
        <button :aria-pressed="favorite" @click="favorite = !favorite">
          只看收藏
        </button>
      </div>
      <div class="split">
        <section class="results">
          <small>找到 {{ hits.length }} 条</small
          ><button
            v-for="e in hits.slice(0, limit)"
            :key="e.key"
            :aria-pressed="current?.key === e.key"
            @click="selected = e.key"
          >
            <span>{{ e.kind }}</span
            >{{ e.name }}{{ shelf.stars.includes(e.key) ? " ★" : "" }}
          </button>
          <button v-if="limit < hits.length" @click="limit += 60">
            显示更多
          </button>
        </section>
        <section v-if="current" class="detail" :key="current.key">
          <small>{{ current.source }}　/　{{ current.kind }}</small>
          <div class="top">
            <h2>{{ current.name }}</h2>
            <button
              :disabled="busy || failed"
              @click="
                save({ ...shelf, stars: toggle(shelf.stars, current.key) })
              "
            >
              {{ shelf.stars.includes(current.key) ? "取消收藏" : "☆ 收藏" }}
            </button>
          </div>
          <button
            class="tag"
            v-for="t in current.tags"
            :key="t"
            @click="
              clear();
              q = t;
            "
          >
            {{ t }}
          </button>
          <div v-for="(p, i) in current.prompts" :key="i">
            <h4>
              {{
                current.kind === "机制" && current.prompts.length === 3
                  ? ["基本玩法", "可试变体", "试玩观察"][i]
                  : "步骤 " + (i + 1)
              }}
            </h4>
            <p>{{ p }}</p>
          </div>
          <button class="primary" @click="take">
            {{ pairing ? "与此资料组合" : "用作构思模板" }}
          </button>
          <small>创建可编辑副本，后续修改不会影响资料库。</small>
        </section>
        <section v-else class="detail">
          <p>没有匹配的资料。</p>
          <button @click="clear">清除筛选</button>
        </section>
      </div>
    </template>
  </dialog>
</template>
<style scoped>
.resources {
  border: 0;
  border-radius: 18px;
  width: min(930px, 94vw);
  max-width: 94vw;
  height: min(700px, 90vh);
  max-height: 90vh;
  padding: 20px;
  color: inherit;
  overflow: auto;
  overflow-wrap: anywhere;
}
.resources::backdrop {
  background: #09272466;
}
.top,
.filters,
.pack {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
h2 {
  font-size: 20px;
  margin: 0 12px 0 0;
}
.filters {
  margin: 16px 0;
}
.filters input {
  flex: 1;
  min-width: 140px;
  margin: 0;
}
select {
  width: auto;
  max-width: 166px;
  margin: 0;
  padding: 8px;
  border-radius: 9px;
  background: white;
  color: inherit;
  border: 1px solid #c1d6cd;
}
.split {
  display: grid;
  grid-template-columns: minmax(190px, 32%) 1fr;
  gap: 20px;
  height: calc(100% - 110px);
  min-height: 260px;
}
section {
  overflow: auto;
  min-width: 0;
}
.results {
  border-right: 1px solid #d4e3dc;
  padding-right: 10px;
}
.results button {
  display: block;
  text-align: left;
  width: 100%;
  border: none;
  white-space: normal;
  margin: 3px 0;
}
button[aria-pressed="true"] {
  color: #145841;
  background: #dbf1e7;
}
.results span,
.tag {
  background: #f1f6f3;
  color: #496657;
  padding: 4px 6px;
  font-size: 12px;
  margin-right: 7px;
  border-radius: 6px;
  border: 0;
}
.detail {
  background: #f5f8f5;
  border-radius: 14px;
  padding: 18px 24px;
}
.detail .top {
  justify-content: space-between;
  margin: 8px 0;
}
h4 {
  margin: 18px 0 4px;
  color: #17614e;
}
p {
  white-space: pre-wrap;
  line-height: 1.7;
  margin: 6px 0 14px;
}
small {
  display: block;
  margin: 7px 0;
}
.pack {
  border-top: 1px solid #d4e3dc;
  padding-top: 12px;
  margin-top: 14px;
}
.pack div {
  flex: 1;
  min-width: 110px;
}
.preview {
  margin: 12px 0;
  padding: 14px;
  border-radius: 12px;
  background: #e3f4ed;
}
</style>
