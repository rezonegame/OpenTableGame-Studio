<script setup lang="ts">
import { computed, ref, onMounted } from "vue";
import { objects } from "./design";
import { piece, type Draft } from "./model";
const props = defineProps<{ d: Draft }>();
const emit = defineEmits<{ close: []; jump: [id: string]; rules: [] }>();
const modal = ref<HTMLDialogElement>(),
  q = ref(""),
  type = ref(""),
  category = ref("行动");
onMounted(() => modal.value?.showModal());
const list = computed(() => objects(props.d)),
  types = computed(() => new Set(list.value.map((v) => v.type)));
const filtered = computed(() =>
  list.value.filter(
    (v) =>
      (!type.value || type.value === v.type) &&
      v.title.toLowerCase().includes(q.value.trim().toLowerCase()),
  ),
);
const usage = computed(() => {
  const d = props.d,
    m = new Map<string, number>();
  function mark(id?: string) {
    if (id) m.set(id, (m.get(id) ?? 0) + 1);
  }
  for (const r of [d.rules, ...(d.chapters ?? []).map((c) => c.body)])
    for (const x of r.matchAll(/\[\[(?:数量:)?([^\]]+)\]\]/g)) {
      if (x[1] === "牌库")
        d.items.forEach((p) => {
          if (p.kind === "card") mark(p.id);
        });
      else mark(x[1]);
    }
  for (const pair of d.links) pair.forEach(mark);
  for (const t of [d.table, ...(d.setup?.profiles ?? []).map((p) => p.layout)])
    t?.objects.forEach((o) => mark(o.source));
  for (const v of [...d.items, ...(d.atlas?.tiles ?? [])]) mark(v.sourceId);
  for (const id of [...(d.atlas?.hex ?? []), ...(d.atlas?.square ?? [])])
    if (id) mark(id);
  for (const o of d.atlas?.free?.objects ?? []) mark(o.id);
  return m;
});
function add() {
  const d = props.d,
    p = piece(
      q.value.trim() || "新" + category.value,
      "note",
      120 + 20 * (d.items.length % 8),
      160,
    );
  p.category = category.value;
  d.items.push(p);
  emit("jump", p.id);
}
function cite(id: string, count = false) {
  props.d.rules += (count ? "[[数量:" + id + "]] × " : "") + "[[" + id + "]]";
  emit("rules");
}
</script>
<template>
  <dialog aria-label="设计对象" ref="modal" @cancel="emit('close')">
    <div class="line">
      <h2>设计对象 · {{ filtered.length }}</h2>
      <button @click="emit('close')">关闭</button>
    </div>
    <div class="actions">
      <input
        autofocus
        aria-label="查找设计对象"
        v-model="q"
        placeholder="查找名称或输入新对象名"
      /><select v-model="type" aria-label="对象筛选">
        <option value="">全部类型</option>
        <option v-for="v in types" :key="v">{{ v }}</option>
      </select>
    </div>
    <div class="actions">
      <select v-model="category" aria-label="新对象类型">
        <option
          v-for="v in ['行动', '资源', '角色', '地点', '阶段', '胜利条件']"
          :key="v"
        >
          {{ v }}
        </option></select
      ><button @click="add">在画板创建</button>
    </div>
    <p>数量按单桌计算。关联包含规则、连线、原型、版图和桌面摆件。</p>
    <div v-for="v in filtered.slice(0, 80)" class="actions row" :key="v.id">
      <small>{{ v.type }}</small
      ><b>{{ v.title }} {{ v.n === undefined ? "" : "× " + v.n }}</b
      ><small>{{ usage.get(v.id) ?? 0 }} 处关联</small
      ><button @click="emit('jump', v.id)">定位</button
      ><button @click="cite(v.id)">引入规则</button
      ><button v-if="v.n !== undefined" @click="cite(v.id, true)">
        带数量引用
      </button>
    </div>
    <p v-if="filtered.length > 80">仅显示前 80 项，请缩小查找范围</p>
  </dialog>
</template>
<style scoped>
dialog {
  width: min(760px, 94vw);
  max-height: 86vh;
}
.row {
  border-top: 1px solid #d5e6de;
  padding: 9px 0;
}
.row b {
  flex: 1;
  overflow-wrap: anywhere;
}
</style>
