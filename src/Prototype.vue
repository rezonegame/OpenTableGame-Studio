<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import { prototypeCards } from "./flow";
import type { Draft, Piece } from "./model";
const props = defineProps<{ d: Draft; selected: string }>();
const emit = defineEmits<{
  close: [];
  generate: [cards: Piece[]];
  print: [cards: Piece[]];
}>();
const box = ref<HTMLDialogElement>(),
  error = ref("");
const notes = computed(() => props.d.items.filter((p) => p.kind === "note"));
const used = computed(() => new Set(props.d.items.map((p) => p.sourceId)));
const chosen = ref(
  new Set(notes.value.filter((p) => p.id === props.selected).map((p) => p.id)),
);
onMounted(() => box.value!.showModal());
function run(print: boolean) {
  try {
    const cards = prototypeCards(
      props.d,
      notes.value.filter((p) => chosen.value.has(p.id)),
    );
    if (!cards.length) throw Error("请选择便签");
    if (print) emit("print", cards);
    else emit("generate", cards);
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
      每张便签生成一张 63 × 88 mm 卡牌，机制数值写入卡面。<br />保留原便签，重复生成会创建新副本。
    </p>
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
        生成可编辑卡牌
      </button>
    </div>
  </dialog>
</template>
<style scoped>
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
