<script setup lang="ts">
import { plan } from "./atlas";
import { tokenPlan } from "./setup";
import { dependencies } from "./design";
import { computed, ref, onMounted } from "vue";
import { manifest, tools, create, type Draft } from "./model";
import { save, saveGroup, output, flushWrites } from "./io";
import { clone } from "./batch";
import { useAsset, type Entry } from "./asset";
import {
  prepare,
  collect,
  copyGroup,
  bundle,
  unpack,
  catalog,
} from "./project";
const props = defineProps<{ docs: Draft[]; initialFile?: File }>();
const emit = defineEmits<{
  close: [];
  save: [ds: Draft[]];
  open: [d: Draft];
}>();
const modal = ref<HTMLDialogElement>(),
  file = ref<HTMLInputElement>();
const projects = computed(
  () =>
    new Map(
      props.docs.flatMap((d) =>
        d.project ? [[d.project.id, d.project.name] as const] : [],
      ),
    ),
);
const selected = ref([...projects.value.keys()][0] ?? "");
const name = ref(""),
  picked = ref<string[]>([]),
  auto = ref(true),
  target = ref(""),
  tool = ref(0),
  busy = ref(false),
  msg = ref(""),
  search = ref("");
const members = computed(() =>
  props.docs.filter((d) => d.project?.id === selected.value),
);
const candidates = computed(() =>
  props.docs.filter(
    (d) =>
      d.project?.id !== selected.value &&
      !members.value.some((m) => m.project?.source === d.id),
  ),
);
const pending = computed(() =>
  collect(
    props.docs,
    candidates.value.filter((d) => picked.value.includes(d.id)),
    auto.value,
    members.value,
  ),
);
const resume = ref(false),
  preview = computed(() => prepare(exportSet.value.docs));
const inventory = computed(() =>
  preview.value.docs
    .filter((d) => members.value.some((m) => m.id === d.id))
    .map((v) => ({
      v,
      links: dependencies(v).length,
      cards: manifest(v).reduce((n, r) => n + r.n, 0),
      tiles: plan(v).rows.reduce((n, r) => n + r.pending, 0),
      tokens: tokenPlan(v).reduce((n, r) => n + r.pending, 0),
    })),
);
const assets = computed(() => catalog(members.value));
const destination = computed(
  () => members.value.find((d) => d.id === target.value) ?? members.value[0],
);
const exportSet = computed(() =>
  collect(props.docs, members.value, auto.value),
);
onMounted(() => modal.value!.showModal());
function select(id: string) {
  selected.value = id;
  target.value = "";
  picked.value = [];
  msg.value = "";
  search.value = "";
  name.value = "";
}
async function run(fn: () => Promise<void>) {
  if (busy.value) return;
  busy.value = true;
  msg.value = "";
  try {
    await flushWrites();
    await fn();
  } catch (e) {
    msg.value = "操作失败 · " + String(e);
  } finally {
    busy.value = false;
  }
}
async function register(ds: Draft[]) {
  await saveGroup(ds);
  emit("save", ds);
  select(ds[0].project!.id);
  msg.value = "已保存 " + ds.length + " 份项目文档";
}
function add(blank: boolean) {
  run(async () => {
    const id = selected.value || crypto.randomUUID();
    const title = projects.value.get(id) ?? name.value.trim();
    if (!title) throw Error("请输入项目名称");
    await register(
      copyGroup(
        blank ? [create(tool.value)] : pending.value.docs,
        { id, name: title },
        members.value,
        false,
        resume.value,
      ),
    );
  });
}
function pack() {
  run(async () => {
    const title = projects.value.get(selected.value)!;
    if (
      await output(title + ".otgs", "json", bundle(title, exportSet.value.docs))
    )
      msg.value = "已导出 " + exportSet.value.docs.length + " 份文档";
  });
}
onMounted(()=>{
  const f=props.initialFile;
  if(f) run(async()=> {
    const ds=unpack(await f.text(),resume.value);
    if(confirm("导入项目「"+ds[0].project!.name+"」的 "+ds.length+" 份文档？将新建独立项目，保留原稿。")) await register(ds);
    else msg.value="已取消，未导入项目";
  });
});
function load() {
  const f = file.value!.files?.[0];
  file.value!.value = "";
  if (f) run(async () => register(unpack(await f.text(), resume.value)));
}
function copy(entry: Entry) {
  run(async () => {
    const d = clone(destination.value);
    useAsset(d, entry);
    d.date = Date.now();
    await save(d);
    emit("save", [d]);
    target.value = d.id;
    msg.value = "素材已复制到 " + d.title;
  });
}
</script>
<template>
  <dialog
    ref="modal"
    @cancel.prevent="!busy && emit('close')"
    aria-label="项目与素材"
  >
    <div class="line">
      <h2>项目与素材</h2>
      <button :disabled="busy" @click="emit('close')">关闭</button>
    </div>
    <fieldset :disabled="busy">
      <label
        ><input
          type="checkbox"
          v-model="resume"
        />复制或导入时沿用制作进度（仅同一套实物）</label
      >
      <details v-if="preview.notes.length">
        <summary>打包同步预览 · {{ preview.notes.length }}</summary>
        <p v-for="(n, i) in preview.notes" :key="i">{{ n }}</p>
      </details>
      <div class="actions">
        <select
          aria-label="当前项目"
          :value="selected"
          @change="select(($event.target as HTMLSelectElement).value)"
        >
          <option value="">新建项目</option>
          <option v-for="[id, title] in projects" :key="id" :value="id">
            {{ title }} · {{ id.slice(0, 6) }}
          </option></select
        ><button @click="select('')">新建项目</button
        ><button @click="file?.click()">导入项目包</button
        ><input ref="file" type="file" hidden accept=".json" @change="load" />
        <button v-if="selected" class="primary" @click="pack">
          导出项目包
        </button>
      </div>
      <p role="status" v-if="busy || msg">{{ busy ? "正在处理…" : msg }}</p>
      <div class="columns">
        <section>
          <label v-if="!selected"
            >项目名称<input
              v-model="name"
              maxlength="100"
              placeholder="例如 雾港集市"
          /></label>
          <template v-else>
            <h3>项目文档 · {{ members.length }}</h3>
            <button
              class="doc"
              v-for="d in members"
              :key="d.id"
              @click="emit('open', d)"
            >
              {{ d.title || "未命名" }}<small>{{ tools[d.tool] }} ↗</small>
            </button>
            <p
              v-if="exportSet.missing || exportSet.docs.length > members.length"
            >
              打包时附带
              {{ exportSet.docs.length - members.length }} 份引用文档，{{
                exportSet.missing
              }}
              个未收集的来源只保留快照。
            </p>
          </template>
          <div class="actions">
            <select aria-label="新文档类型" v-model="tool">
              <option v-for="(t, i) in tools" :key="t" :value="i">
                {{ t }}
              </option></select
            ><button @click="add(true)">新建项目文档</button>
          </div>
          <h3>复制现有草稿</h3>
          <input type="search" v-model="search" placeholder="查找草稿" />
          <div class="list">
            <label
              v-for="d in candidates.filter((d) => d.title.includes(search))"
              :key="d.id"
              ><input type="checkbox" v-model="picked" :value="d.id" />{{
                d.title || "未命名"
              }}
              · {{ d.project?.name ?? tools[d.tool] }}</label
            >
          </div>
          <label
            ><input
              type="checkbox"
              v-model="auto"
            />复制和打包时收集引用文档</label
          >
          <p v-if="pending.missing">
            {{ pending.missing }} 个来源只保留引用快照。
          </p>
          <button
            class="primary"
            :disabled="!pending.docs.length"
            @click="add(false)"
          >
            复制到项目 · {{ pending.docs.length }} 份
          </button>
        </section>
        <section>
          <details class="studioBox" v-if="members.length">
            <summary>项目制作与依赖</summary>
            <p>按各稿自己的开局配置统计待制作数量。</p>
            <button
              class="row"
              v-for="r in inventory"
              :key="r.v.id"
              @click="emit('open', r.v)"
            >
              {{ r.v.title }} · {{ r.links }} 个来源 · {{ r.cards }} 卡 /
              {{ r.tiles }} 板 / {{ r.tokens }} 标记
            </button>
          </details>
          <h3>项目素材 · {{ assets.length }}</h3>
          <p>
            自动汇总图片与排版模板。复制后可以独立修改，在批量设计中可收藏到个人库。
          </p>
          <label v-if="assets.length"
            >复制到<select
              aria-label="素材目标文档"
              :value="destination.id"
              @change="target = ($event.target as HTMLSelectElement).value"
            >
              <option v-for="d in members" :key="d.id" :value="d.id">
                {{ d.title }}
              </option>
            </select></label
          >
          <div v-for="(item, i) in assets" :key="i" class="asset">
            <img
              loading="lazy"
              v-if="!item.template"
              :src="Object.values(item.media)[0]"
              alt=""
            /><span
              >{{ item.template ? "模板" : "图片" }} · {{ item.name }}</span
            ><button
              :aria-label="'复制素材 ' + item.name + ' 到 ' + destination.title"
              @click="copy(item)"
            >
              复制素材
            </button>
          </div>
          <hr />
          <p>
            项目包包含设计与内嵌素材。导入为新项目，保留原稿，重置制作进度和本机库存关联。个人收藏及编辑历史留在本机。
          </p>
        </section>
      </div>
    </fieldset>
  </dialog>
</template>
<style scoped>
dialog {
  width: min(850px, 94vw);
  max-height: 88dvh;
  overflow: auto;
  color: inherit;
  padding: 22px;
  border: 0;
  border-radius: 18px;
}
dialog::backdrop {
  background: #112f2a66;
}
fieldset {
  padding: 0;
  border: none;
  min-width: 0;
}
.columns {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 310px), 1fr));
  gap: 24px;
  margin-top: 12px;
}
section {
  min-width: 0;
  overflow-wrap: anywhere;
}
.actions {
  margin: 12px 0;
}
.actions select {
  width: auto;
  max-width: 100%;
}
input[type="checkbox"] {
  width: auto;
  margin-right: 8px;
}
.list {
  max-height: 185px;
  overflow: auto;
  margin: 10px 0;
}
label {
  display: block;
  margin: 8px 0;
}
.doc,
.asset {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  justify-content: space-between;
  margin: 6px 0;
  text-align: left;
}
small,
.asset button {
  flex: none;
}
img {
  width: 54px;
  height: 54px;
  object-fit: contain;
}
p {
  font-size: 13px;
  line-height: 1.65;
}
[role="status"] {
  background: #edf6ef;
  padding: 8px;
  color: #245747;
}
</style>
