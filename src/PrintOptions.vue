<script setup lang="ts">
import { computed } from "vue";
import type { Draft, manifest } from "./model";
import {
  defaults,
  flips,
  pageCount,
  backFace,
  dimensions,
  sheetGrid,
} from "./press";
import { draw } from "./draw";
import { watchEffect, ref } from "vue";
const props = defineProps<{ d: Draft; rows: ReturnType<typeof manifest> }>();
const settings = computed(() => props.d.press ?? defaults());
const paper = computed(() => {
  try {
    const count = pageCount(props.rows, settings.value),
      rest = pageCount(props.rows, settings.value, true);
    return { count, rest };
  } catch (e) {
    return { error: (e as Error).message };
  }
});
const active = ref(""),
  canvas = ref<HTMLCanvasElement>(),
  error = ref("");
const card = computed(
  () => props.rows.find((r) => r.p.id === active.value)?.p ?? props.rows[0]?.p,
);
const capacity = computed(() => {
  if (!card.value || paper.value.error) return;
  const { width, height } = dimensions(card.value);
  try {
    return sheetGrid(width, height, settings.value).per;
  } catch {
    return;
  }
});
watchEffect(() => {
  if (!canvas.value || !card.value) return;
  try {
    draw(
      canvas.value,
      backFace(props.d, card.value),
      props.d.media,
      "#ffffff",
      false,
      false,
      320,
    );
    error.value = "";
  } catch (e) {
    error.value = String(e);
  }
});
</script>
<template>
  <section v-if="card" class="press">
    <details class="plainHelp"><summary>第一次打印，怎么选？</summary>
      <p>先用单面和裁切线试印一页，打印机选「实际大小」或 100%。不要选「适合页面」，否则成品尺寸会改变。</p>
      <p>拼版就是把多张卡排到一页上。出血是裁切时留在卡面外的背景余量。双面打印前，先用一张纸检查翻转方向和正反对齐。</p>
    </details>
    <div class="options">
      <label
        >印刷方式<select
          :value="settings.flip"
          @change="
            d.press = {
              ...settings,
              flip: ($event.target as HTMLSelectElement)
                .value as keyof typeof flips,
            }
          "
        >
          <option v-for="(title, k) in flips" :key="k" :value="k">
            {{ title }}
          </option>
        </select></label
      >
      <label
        >每边出血<select
          :value="settings.bleed"
          @change="
            d.press = {
              ...settings,
              bleed: Number(($event.target as HTMLSelectElement).value),
            }
          "
        >
          <option v-for="b in [0, 1, 2, 3, 4, 5]" :key="b" :value="b">
            {{ b }} mm
          </option>
        </select></label
      >
      <label class="check"
        ><input
          type="checkbox"
          :checked="settings.marks"
          @change="d.press = { ...settings, marks: !settings.marks }"
        />裁切线</label
      >
    </div>
    <p v-if="paper.error" role="alert">{{ paper.error }}</p>
    <p v-else>
      <b
        >全部 {{ paper.count }} 张 A4 ·
        {{ (paper.count ?? 0) * (settings.flip === "single" ? 1 : 2) }} 页</b
      >　补打 {{ paper.rest }} 张纸
    </p>
    <small v-if="settings.bleed"
      >出血镜像延展边缘，按成品尺寸裁切。{{
        settings.marks ? "" : "建议开启裁切线。"
      }}</small
    >
    <div v-if="settings.flip !== 'single'" class="preview">
      <canvas ref="canvas" aria-label="牌背预览"></canvas>
      <div>
        <label
          >检查牌背<select
            :value="card.id"
            @change="active = ($event.target as HTMLSelectElement).value"
          >
            <option v-for="{ p } in rows" :key="p.id" :value="p.id">
              {{ p.title }}
            </option>
          </select></label
        >
        <b>{{ card.back ? "单卡牌背" : d.back ? "共用牌背" : "默认牌背" }}</b>
        <span v-if="capacity"> · 每面最多 {{ capacity }} 张</span>
        <p v-if="error" role="alert">{{ error }}</p>
        <p>
          <span v-if="settings.offset && settings.offset.flip===settings.flip">背面已按水平 {{settings.offset.x}}、垂直 {{settings.offset.y}} mm 偏差修正。换打印机请先在「试印与校准」中清除或重测。</span>
          正反页交替输出。请按所选翻边方式双面打印，先试印一张检查对位。可在卡牌设计中编辑牌背。
        </p>
      </div>
    </div>
  </section>
</template>
<style scoped>
.press {
  background: #ecf4f0;
  border: 1px solid #d9e7df;
  padding: 14px;
  border-radius: 12px;
  margin-bottom: 12px;
}
.options,
.preview,
.check {
  display: flex;
  gap: 12px;
  align-items: center;
  flex-wrap: wrap;
}
.preview {
  border-top: 1px solid #cfdfd6;
  padding-top: 10px;
  margin-top: 10px;
}
.preview div {
  flex: 1;
  min-width: 140px;
}
canvas {
  max-width: 100px;
  max-height: 126px;
  border-radius: 4px;
}
label {
  margin: 0;
}
select {
  display: block;
  padding: 7px;
  color: inherit;
  border: 1px solid #c2d5ce;
  border-radius: 7px;
  background: white;
  margin: 5px 0;
  max-width: 190px;
}
.check {
  gap: 5px;
  cursor: pointer;
}
.check input {
  width: auto;
  margin: 0;
}
p {
  margin: 7px 0;
}
[role="alert"] {
  color: #943e22;
}
</style>
