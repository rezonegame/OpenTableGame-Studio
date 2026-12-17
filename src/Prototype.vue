<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import { printable } from "./stage";
import type { Shape } from "./atlas";
const shape = ref<Shape | "card">("card"),
  area = ref("");
import { prototypeCards } from "./flow";
import type { Draft, Piece } from "./model";
const props = defineProps<{ d: Draft; picked: string[]; selected: string }>();
const emit = defineEmits<{
  close: [];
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
          <option value="square">方形板块 · 40 mm</option>
          <option value="hex">六角板块 · 边长 20 mm</option>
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
