<script setup lang="ts">
import { tools, toolGlyph } from "./catalog";
import Glyph from "./Glyph.vue";
defineProps<{ ids:number[]; current:number; temporary:boolean; name:string; drop:number }>();
defineEmits<{ go:[id:number]; home:[]; space:[]; pin:[]; directory:[] }>();
</script>
<template>
  <nav id="studio-rail" aria-label="常用组件">
    <button class="back" aria-label="← 启动台" title="启动台" @click="$emit('home')">← <span>启动台</span></button>
    <button class="spaceName" :aria-label="'工作空间 · '+name" :title="name" @click="$emit('space')">
      <Glyph :i="11" /><span>{{ name }} ▾</span>
    </button>
    <template v-for="i in ids" :key="i">
      <small v-if="temporary && current===i" class="railTitle">临时打开</small>
      <button :data-transfer="i===1||i===7?i:undefined" :class="{on:current===i,dropReady:drop===i}"
        :title="tools[i]" :aria-label="tools[i]" :aria-current="current===i?'page':undefined" @click="$emit('go',i)">
        <Glyph :i="toolGlyph(i)"/><span>{{ tools[i] }}</span>
      </button>
    </template>
    <button v-if="temporary" aria-label="固定到当前作品" title="固定到当前作品" @click="$emit('pin')">＋ <span>固定到此稿</span></button>
    <button class="browseTools" title="全部工具 · Ctrl / ⌘ K" aria-label="全部工具" @click="$emit('directory')"><Glyph :i="10"/><span>全部工具</span></button>
  </nav>
</template>
<style scoped>
.workspace nav .spaceName {font-size:13px;color:var(--green);margin:10px 0;background:#f2f6f2}
.spaceName span {overflow:hidden;text-overflow:ellipsis}
.browseTools {margin-top:12px}
</style>
