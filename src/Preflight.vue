<script setup lang="ts">
import Proof from "./Proof.vue";
import PaperPlan from "./PaperPlan.vue";
import { ref, computed } from "vue";
import { type manifest, resolved, type Draft, type Piece } from "./model";
import { runCount } from "./setup";
import { defaults, sheetGrid, backFace } from "./press";
import { expand } from "./layout";
import { resolution, draw, ready } from "./draw";
import { paint } from "./paint";
import { face } from "./atlas";
const props = defineProps<{ d: Draft; rows: ReturnType<typeof manifest> }>();
const proof=ref<InstanceType<typeof Proof>>();
const emit = defineEmits<{ go:[tool:number]; edit: [v: Piece]; tile: [id: string] }>();
const busy = ref(false),
  checked = ref(""),
  errors = ref<{ id: string; name: string; msg: string }[]>([]);
const key = computed(() =>
  JSON.stringify([
    props.d.press,
    props.d.back,
    props.d.media,
    props.d.atlas,
    props.d.items,
    props.d.variables,
    props.d.price,
    props.d.setup,
  ]),
);
const notices = ref<string[]>([]);
async function check() {
  notices.value = [];
  function quality(name: string, layout: Parameters<typeof resolution>[0]) {
    const ppi = resolution(layout, d.media);
    if (ppi < 200)
      notices.value.push(
        name + " · 估算 " + ppi + " ppi，建议核对原图或缩小印刷尺寸",
      );
  }
  busy.value = true;
  errors.value = [];
  const stamp = key.value,
    d = JSON.parse(JSON.stringify(props.d)) as Draft;
  const canvas = document.createElement("canvas"),
    spec = d.press ?? defaults();
  const seen = new Set<string>();
  async function inspect(id: string, name: string, fn: () => Promise<void>) {
    try {
      await fn();
    } catch (e) {
      errors.value.push({
        id,
        name,
        msg: e instanceof Error ? e.message : String(e),
      });
    }
    if (++i % 12 === 0) await new Promise((r) => setTimeout(r, 0));
  }
  let i = 0;
  try {
    for (const p of d.items)
      if (p.kind === "card" && runCount(d, p))
        await inspect(p.id, p.title, async () => {
          const l = expand(d, p);
          sheetGrid(l?.width ?? 63, l?.height ?? 88, spec);
          const text = [
            resolved(d, p),
            ...(l?.layers.filter((v) => v.kind === "text").map((v) => v.text) ??
              []),
          ].join(" ");
          if (/\{[^}]+\}/.test(text)) throw Error("存在未替换的变量");
          if (l) {
            await ready(l, d.media);
            quality(p.title, l);
            draw(canvas, l, d.media, undefined, false, false, 480);
          } else {
            canvas.width = 756;
            const g = canvas.getContext("2d")!;
            for (const [content, size, max] of [
              [p.title, 52, 2],
              [resolved(d, p), 36, 12],
            ] as const) {
              g.font = (size > 40 ? "bold " : "") + size + "px sans-serif";
              let line = "",
                lines = 1;
              for (const c of content) {
                if (c === "\n" || g.measureText(line + c).width > 660) {
                  lines++;
                  line = "";
                }
                if (c !== "\n") line += c;
              }
              if (lines > max) throw Error("默认卡面文字溢出");
            }
          }
          if (spec.flip !== "single") {
            const back = backFace(d, p),
              hash = JSON.stringify(back);
            if (!seen.has(hash)) {
              await ready(back, d.media);
              quality(p.title + " 背面", back);
              draw(canvas, back, d.media, undefined, false, false, 480);
              seen.add(hash);
            }
          }
        });
    for (const t of d.atlas?.tiles ?? [])
      await inspect(t.id, t.title, async () => {
        await ready(t.layout, d.media);
        if (t.part && t.layout) quality(t.title, t.layout);
        paint(canvas, face(d, t), d.media, 480);
      });
    checked.value = stamp;
  } finally {
    busy.value = false;
  }
}
function locate(id: string) {
  const p = props.d.items.find((p) => p.id === id);
  if (p) emit("edit", p);
  else emit("tile", id);
}
</script>
<template>
  <PaperPlan :d="d" :rows="rows" @go="emit('go',$event)" @page="(id,n)=>proof?.showPage(id,n)"/>
  <Proof ref="proof" :key="d.id" :d="d"/>
  <details class="studioBox">
    <summary>
      印前检查 {{ checked && checked !== key ? "· 已过期" : "" }}
    </summary>
    <p>
      检查当前用牌的纸张适配、变量、卡面与卡背绘制，并试绘所有板块。印厂色差与设备对位仍需试印。
    </p>
    <button data-studio="检查印件" :disabled="busy" @click="check">
      {{ busy ? "正在检查…" : "检查印件" }}
    </button>
    <p role="status" v-if="checked && !busy">
      {{
        checked !== key
          ? "内容已更改，请重新检查"
          : errors.length
            ? "发现 " + errors.length + " 项问题"
            : "未发现绘制问题"
      }}
    </p>
    <details v-if="notices.length">
      <summary>图片清晰度提醒 · {{ notices.length }}</summary>
      <p v-for="(v, i) in notices" :key="i">{{ v }}</p>
    </details>
    <button v-for="v in errors" :key="v.id" class="row" @click="locate(v.id)">
      {{ v.name }} · {{ v.msg }} ↗
    </button>
  </details>
</template>
