<script setup lang="ts">
import { ref, watchEffect, onMounted, onUnmounted } from "vue";
import { draw } from "./draw";
import { expand } from "./layout";
import type { Draft, Piece } from "./model";
const props = defineProps<{ d: Draft; p: Piece }>();
const c = ref<HTMLCanvasElement>(),
  error = ref("");
const near = ref(false);
const observer = new IntersectionObserver(
  ([v]) => {
    near.value = v.isIntersecting;
  },
  { rootMargin: "200px" },
);
onMounted(() => observer.observe(c.value!));
onUnmounted(() => observer.disconnect());
watchEffect(() => {
  if (!c.value) return;
  if (!near.value) {
    c.value.width = c.value.height = 1;
    return;
  }
  try {
    draw(
      c.value,
      expand(props.d, props.p)!,
      props.d.media,
      undefined,
      false,
      false,
      440,
    );
    error.value = "";
  } catch (e) {
    error.value = (e as Error).message;
  }
});
</script>
<template>
  <canvas ref="c"></canvas><span v-if="error" class="warn">{{ error }}</span>
</template>
<style scoped>
canvas {
  display: block;
  width: 100%;
  height: 100%;
}
.warn {
  position: absolute;
  top: 0;
  left: 0;
}
</style>
