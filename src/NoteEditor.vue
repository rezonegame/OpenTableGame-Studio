<script setup lang="ts">
import { onMounted, ref } from "vue";
import type { Piece } from "./model";
const props = defineProps<{ note: Piece; field: "title" | "text" }>();
const emit = defineEmits<{ close: []; grab: [e: PointerEvent] }>();
const title = ref<HTMLInputElement>(),
  text = ref<HTMLTextAreaElement>();
const original = { title: props.note.title, text: props.note.text };
onMounted(() => {
  const el = props.field === "title" ? title.value! : text.value!;
  el.focus({ preventScroll: true });
  if (props.field === "title") el.select();
  else el.setSelectionRange(el.value.length, el.value.length);
});
function key(e: KeyboardEvent) {
  if (e.isComposing || e.keyCode === 229) return;
  if (e.key === "Escape") {
    e.preventDefault();
    e.stopPropagation();
    Object.assign(props.note, original);
    emit("close");
  } else if (e.key === "Enter") {
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
      emit("close");
    } else if (e.target === title.value) {
      e.preventDefault();
      text.value?.focus({ preventScroll: true });
    }
  }
}
function leave(e: FocusEvent) {
  if (
    !(e.currentTarget as HTMLElement).contains(e.relatedTarget as Node | null)
  )
    emit("close");
}
</script>
<template>
  <div
    class="noteEdit"
    @pointerdown.stop
    @dblclick.stop
    @wheel.stop
    @keydown="key"
    @focusout="leave"
  >
    <div class="editHeader" @pointerdown.prevent="emit('grab', $event)">
      <strong>✦ 便签</strong
      ><button
        @pointerdown.stop.prevent
        @click="emit('close')"
        title="完成编辑 · Ctrl / ⌘ + Enter"
      >
        完成
      </button>
    </div>
    <input
      ref="title"
      v-model="note.title"
      aria-label="便签标题"
      placeholder="写一个标题"
    />
    <textarea
      ref="text"
      v-model="note.text"
      aria-label="便签正文"
      placeholder="写下你的想法…"
    />
  </div>
</template>
<style scoped>
.noteEdit {
  position: absolute;
  z-index: 2;
  display: grid;
  grid-template-rows: 24px 31px minmax(0, 1fr);
  width: 220px;
  height: 164px;
  padding: 9px 12px 12px;
  gap: 4px;
  cursor: default;
  background: #ffedbc;
  outline: 2px solid #21795e;
  outline-offset: 2px;
  border-radius: 12px;
  box-shadow: 0 8px 24px #193b3126;
  transform-origin: top left;
}
.editHeader {
  cursor: grab;
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 12px;
  color: #725222;
}
.editHeader button {
  background: transparent;
  border: none;
  padding: 2px 6px;
  color: #125746;
  font-size: 12px;
  min-height: 24px;
}
.noteEdit :is(input, textarea) {
  min-height: 0;
  min-width: 0;
  width: 100%;
  height: 100%;
  padding: 3px 5px;
  border: 1px solid transparent;
  border-radius: 5px;
  outline: 0;
  box-shadow: none;
  margin: 0;
  background: transparent;
  color: #193c36;
  user-select: text;
  -webkit-user-select: text;
  touch-action: auto;
}
.noteEdit :is(input, textarea):focus {
  background: #fff9e6;
  border-color: #a69867;
}
.noteEdit input {
  font-size: 18px;
  font-weight: 700;
}
.noteEdit textarea {
  font-size: 14px;
  line-height: 1.45;
  resize: none;
}
@media (any-pointer: coarse) {
  .editHeader button {
    min-height: 32px;
    padding-inline: 10px;
  }
}
</style>
