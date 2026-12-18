<script setup lang="ts">
import {tasks} from "./aiWorkspace";
defineProps<{tool:number;active:boolean}>();
defineEmits<{start:[]}>();
</script>
<template>
 <button class="assistHint" :title="tasks[tool][1]" @click="$emit('start')">
 ✦ {{tasks[tool][0]}}<span v-if="active && tool!==0"> · {{tasks[tool][1]}}</span></button>
</template>
<style scoped>
.assistHint{color:#15584d;background:#eff8f3;border:1px solid #c2ded4;font-size:13px;max-width:100%;white-space:normal;text-align:left}
.assistHint span{font-weight:400}
@media(max-width:600px){.assistHint{min-height:40px}}
</style>