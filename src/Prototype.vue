<script setup lang="ts">
import { diffCopy, syncCopy } from "./variables";
import { computed, onMounted, ref } from "vue";
import { printable } from "./stage";
import { gridFor, type Shape } from "./atlas";
const props = defineProps<{
  initialShape: "card" | "square";
  d: Draft;
  picked: string[];
  selected: string;
}>();
const shape = ref<Shape | "card">(props.initialShape),
  area = ref("");
import { prototypeCards } from "./flow";
import type { Draft, Piece } from "./model";
const emit = defineEmits<{
  close: [];
  idea:[notes:Piece[]];
  promote: [cards: Piece[], shape: Shape];
  generate: [cards: Piece[]];
  print: [cards: Piece[], shape: string];
}>();
const box = ref<HTMLDialogElement>(),
  error = ref("");
const all = computed(() => printable(props.d));
const areas = computed(() => [
  ...new Set(all.value.map((p) => p.area).filter(Boolean)),
]);
const notes = computed(() =>
  all.value.filter((p) => !area.value || p.area === area.value),
);
const used = computed(
  () =>
    new Set(
      [...props.d.items, ...(props.d.atlas?.tiles ?? [])].map(
        (p) => p.sourceId,
      ),
    ),
);
const picked = new Set(props.picked.length ? props.picked : [props.selected]);
const chosen = ref(
  new Set(notes.value.filter((p) => picked.has(p.id)).map((p) => p.id)),
);
onMounted(() => box.value!.showModal());
const changes = computed(() => {
  const targets =
    shape.value === "card"
      ? props.d.items.filter((p) => p.kind === "card")
      : (props.d.atlas?.tiles.filter((t) => t.shape === shape.value) ?? []);
  const ids = new Set(targets.map((t) => t.sourceId));
  const selected = notes.value.filter(
    (p) => chosen.value.has(p.id) && ids.has(p.id),
  );
  if (!selected.length) return [];
  try {
    const next = new Map(
      prototypeCards(props.d, selected).map((p) => [p.sourceId, p]),
    );
    return targets.flatMap((t) => {
      const n = t.sourceId && next.get(t.sourceId);
      if (!n) return [];
      const fields = diffCopy(t, n);
      return fields.length ? [{ t, n, fields }] : [];
    });
  } catch {
    return [];
  }
});
function update() {
  for (const { t, n } of changes.value) syncCopy(t, n);
  box.value?.close();
}
function run(print: boolean) {
  try {
    const cards = prototypeCards(
      props.d,
      notes.value.filter((p) => chosen.value.has(p.id)),
    );
    if (!cards.length) throw Error("请选择便签");
    if (print) emit("print", cards, shape.value);
    else if (shape.value === "card") emit("generate", cards);
    else emit("promote", cards, shape.value);
    box.value?.close();
  } catch (e) {
    error.value = (e as Error).message;
  }
}
</script>
<template>
  <dialog ref="box" @close="emit('close')">
    <h2>快速原型 · {{ chosen.size }} 张</h2>
    <div class="ideaPath">
      <span>想把便签发展成一局游戏？</span>
      <button :disabled="!chosen.size" @click="emit('idea',notes.filter(p=>chosen.has(p.id)))">用便签做创意原型</button>
    </div>
    <p>
      每张便签生成一个配件，机制数值写入版面。<br />已排除关闭输出的区域和图层。<br
        v-if="shape !== 'card'"
      />{{
        shape === "card"
          ? "保留原便签，重复生成会创建新副本。"
          : "生成独立板块后可编辑、铺设版图和补打。"
      }}
    </p>
    <div class="line">
      <label
        >配件样式<select v-model="shape">
          <option value="card">卡牌 · 63 × 88 mm</option>
          <option value="square">
            方形板块 · {{ gridFor(d.atlas, "square").size }} mm
          </option>
          <option value="hex">
            六角板块 · 边长 {{ gridFor(d.atlas, "hex").size / 2 }} mm
          </option>
        </select></label
      ><label v-if="areas.length"
        >输出区域<select v-model="area" @change="chosen.clear()">
          <option value="">全部区域</option>
          <option v-for="a in areas" :key="a" :value="a">{{ a }}</option>
        </select></label
      >
    </div>
    <p v-if="!notes.length">没有可输出便签，请检查区域与图层。</p>
    <div class="line">
      <button @click="chosen = new Set(notes.map((p) => p.id))">全选便签</button
      ><button @click="chosen.clear()">清空选择</button>
    </div>
    <div class="choices">
      <label v-for="p in notes" :key="p.id"
        ><input type="checkbox" v-model="chosen" :value="p.id" />{{
          p.title || "未命名"
        }}<small v-if="used.has(p.id)">已有副本</small></label
      >
    </div>
    <section v-if="changes.length">
      <h3>已有配件 · 差异预览</h3>
      <div class="diff">
        <div v-for="r in changes" :key="r.t.id">
          <b>{{ r.t.title }}</b>
          <p v-for="f in r.fields" :key="f.key">
            {{ f.key === "text" ? "正文" : "名称" }} ·
            {{ f.edited ? "保留手改或旧版内容" : "更新为 " + f.value }}
          </p>
        </div>
      </div>
      <button
        :disabled="!changes.some((r) => r.fields.some((f) => !f.edited))"
        @click="update"
      >
        更新未改写字段
      </button>
      <small> 保留排版、位置和数量</small>
    </section>
    <p v-if="error" class="danger" role="alert">{{ error }}</p>
    <div class="line">
      <button @click="box?.close()">取消</button
      ><button :disabled="!chosen.size" @click="run(true)">仅导出 PDF</button
      ><button class="primary" :disabled="!chosen.size" @click="run(false)">
        {{ shape === "card" ? "生成可编辑卡牌" : "生成可编辑板块" }}
      </button>
    </div>
  </dialog>
</template>
<style scoped>
section {
  background: #eef6f1;
  padding: 12px;
  border-radius: 10px;
  margin-bottom: 10px;
}
.diff {
  max-height: 20vh;
  overflow: auto;
  max-width: 420px;
  overflow-wrap: anywhere;
}
.diff p {
  margin: 4px 0 9px;
}
select {
  display: block;
  max-width: 200px;
  padding: 8px;
  font: inherit;
  color: inherit;
  border-radius: 8px;
  border: 1px solid #cadcd1;
}
dialog {
  border: none;
  border-radius: 16px;
  padding: 24px;
  color: inherit;
}
.ideaPath{display:flex;align-items:center;flex-wrap:wrap;gap:8px;color:#245f50;font-size:14px}
.ideaPath button{min-height:44px;color:var(--green);font-weight:600}
dialog::backdrop {
  background: #132a2655;
}
.choices {
  overflow: auto;
  max-height: 40vh;
  margin: 12px 0;
}
.choices label {
  display: flex;
  gap: 10px;
  align-items: center;
  padding: 8px;
  cursor: pointer;
  overflow-wrap: anywhere;
  margin: 0;
}
.choices input {
  width: auto;
  margin: 0;
  accent-color: #24725d;
}
.choices label:hover {
  background: #eff5f0;
}
small {
  margin-left: auto;
  white-space: nowrap;
}
</style>
