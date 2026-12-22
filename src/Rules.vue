<script setup lang="ts">
import { computed, ref, watch, onMounted, nextTick } from "vue";
import { resolved, type Draft } from "./model";
import { currentSetup, problem } from "./setup";
import { stacks, instructions, scenario } from "./engine";
import { diagram } from "./diagram";
import { objects, indexCardTitles, ruleIssue, tableIssue } from "./design";
import type { Chapter } from "./design";
import Qty from "./Qty.vue";
import { output } from "./io";
const props = defineProps<{ d: Draft; active:number; writtenIndex?: number }>();
const emit = defineEmits<{ located: []; ready:[]; insert:[text:string]; focusChapter:[ch:Chapter]; chapterBlur:[ch:Chapter,e:FocusEvent]; jump:[index:number] }>();
onMounted(async () => {
  const index = props.writtenIndex;
  if (index === undefined) { emit("ready"); return; }
  // This editor is lazy-loaded. Wait until the destination and its scroll container exist.
  await nextTick();
  if (props.writtenIndex !== index) return;
  const box = index < 0
    ? document.querySelector<HTMLTextAreaElement>('textarea.rules')
    : document.querySelectorAll<HTMLTextAreaElement>('textarea[aria-label="章节正文"]')[index];
  if (box) {
    box.focus({ preventScroll: true });
    box.setSelectionRange(box.value.length, box.value.length);
    box.scrollTop = box.scrollHeight;
    box.scrollIntoView({ block: "center" });
  }
  emit("located");
});
const groups = computed(() => stacks(props.d));
const items = computed(() => objects(props.d));
const referenceQuery=ref(""), referencePage=ref(1);
const results=computed(()=>{
  const q=referenceQuery.value.trim().toLowerCase();
  return q ? items.value.filter(v=>(v.title+" "+v.type).toLowerCase().includes(q)) : items.value;
});
const pages=computed(()=>Math.max(1, Math.ceil(results.value.length/60)));
watch(referenceQuery,()=>referencePage.value=1);
watch(pages,n=>referencePage.value=Math.min(n,referencePage.value));
const choices=computed(()=>results.value.slice((referencePage.value-1)*60,referencePage.value*60));
const matchCard = computed(() => indexCardTitles(props.d));
const mismatches = computed(() => {
  const d = props.d;
  const result: { label: string; fix: () => void }[] = [];
  for (const section of [
    {
      get body() {
        return d.rules;
      },
      set body(v: string) {
        d.rules = v;
      },
    },
    ...(d.chapters ?? []).filter(
      (c) => !c.players || c.players === currentSetup(d)?.players,
    ),
  ]) {
    for (const m of section.body.matchAll(/\d+\s*张\s*/g)) {
      const start = m.index!,
        tail = section.body.slice(start + m[0].length),
        match = matchCard.value(tail);
      if (!match || match.total === parseInt(m[0])) continue;
      const { p, total } = match;
      result.push({
        label: m[0] + p.title + " · 当前牌库 " + total + " 张",
        fix() {
          section.body =
            section.body.slice(0, start) +
            "[[数量:" +
            p.id +
            "]] 张[[" +
            p.id +
            "]]" +
            tail.slice(p.title.length);
        },
      });
    }
  }
  return result;
});
function addReferences(out: Set<string>, text: string) {
  for (const m of text.matchAll(/\[\[.+?\]\]|\{[^}]+\}/g))
    out.add("未解析的引用 " + m[0]);
}
// Typing in the rulebook does not invalidate the deck's reference checks.
const itemIssues = computed(() => {
  const out = new Set<string>(), d = props.d;
  for (const p of d.items) addReferences(out, resolved(d, p));
  return out;
});
const issues = computed(() => {
  const d = props.d,
    out = new Set<string>();
  const issue = ruleIssue(d), setupIssue = d.setup && problem(d.setup);
  if (issue) out.add(issue);
  if (setupIssue) out.add(setupIssue);
  addReferences(out, resolved(d));
  for (const item of itemIssues.value) out.add(item);
  const counts = new Map<string, number>();
  for (const t of d.terms ?? []) counts.set(t.name, (counts.get(t.name) ?? 0) + 1);
  for (const v of d.terms ?? []) {
    if (!v.name || !v.meaning) out.add("术语缺少名称或释义");
    if (counts.get(v.name)! > 1)
      out.add("术语重复 " + v.name);
  }
  if (d.chapters?.some((c) => c.players) && !currentSetup(d))
    out.add("未设置开局人数，限定人数章节已隐藏");
  return [...out];
});
const status = ref("");
async function print() {
  if (ruleIssue(props.d)) {
    status.value = ruleIssue(props.d);
    return;
  }
  try {
    const { PDFDocument } = await import("pdf-lib");
    const pdf = await PDFDocument.create();
    const canvas = document.createElement("canvas");
    canvas.width = 1240;
    canvas.height = 1754;
    const g = canvas.getContext("2d")!;
    let y = 0;
    function start() {
      g.fillStyle = "white";
      g.fillRect(0, 0, 1240, 1754);
      g.fillStyle = "#173832";
      y = 115;
    }
    async function page() {
      const p = pdf.addPage([595.28, 841.89]);
      p.drawImage(await pdf.embedPng(canvas.toDataURL()), {
        width: 595.28,
        height: 841.89,
        x: 0,
        y: 0,
      });
    }
    start();
    for (const text of [
      "# " + props.d.title,
      ...resolved(props.d).split("\n"),
    ]) {
      const head = /^#{1,6} /.test(text);
      g.font = head ? "bold 42px sans-serif" : "28px sans-serif";
      let line = "";
      for (const c of text.replace(/^#{1,6} /, "")) {
        if (g.measureText(line + c).width > 1050) {
          g.fillText(line, 92, y);
          line = "";
          y += 44;
          if (y > 1630) {
            await page();
            start();
          }
        }
        line += c;
      }
      g.fillText(line, 92, y);
      y += head ? 72 : 47;
      if (y > 1630) {
        await page();
        start();
      }
    }
    if (y > 115) await page();
    const d = props.d;
    if (
      d.table &&
      [
        d.rules,
        ...(d.chapters ?? [])
          .filter((c) => !c.players || c.players === currentSetup(d)?.players)
          .map((c) => c.body),
      ].some((s) => s.includes("{{桌面}}"))
    ) {
      const c = await diagram(d.table, d);
      const page = pdf.addPage([841.89, 595.28]),
        scale = Math.min(780 / c.width, 535 / c.height),
        w = c.width * scale,
        h = c.height * scale;
      page.drawImage(await pdf.embedPng(c.toDataURL()), {
        x: (841.89 - w) / 2,
        y: (595.28 - h) / 2,
        width: w,
        height: h,
      });
    }
    if (await output(props.d.title + "-规则", "pdf", await pdf.save()))
      status.value = "已导出当前人数的规则";
  } catch (e) {
    status.value = String(e);
  }
}
</script>
<template>
  <div class="listControls" v-if="items.length>60">
    <input type="search" v-model="referenceQuery" aria-label="搜索规则引用" placeholder="按名称或类型查找配件与数量" />
    <div class="listPages">
      <button :disabled="referencePage===1" @click="referencePage--">上页</button>
      <span>{{referencePage}} / {{pages}} · {{results.length}} 项</span>
      <button :disabled="referencePage>=pages" @click="referencePage++">下页</button>
    </div>
    <small>{{results.length ? "下方配件引用和数量使用本页结果，牌库仍包含全部卡牌。" : "没有匹配配件，请换一个关键词。"}}</small>
  </div>
  <div class="actions">
    <button data-studio="导出规则 PDF" @click="print">规则 PDF</button
    ><button data-studio="添加章节"
      @click="
        (d.chapters ??= []).push({ name: '新章节', body: '', players: 0 });emit('jump',d.chapters.length-1)
      "
    >
      添加章节</button
    ><button data-studio="添加术语" @click="(d.terms ??= []).push({ name: '', meaning: '' })">
      添加术语
    </button>
    <select
      v-if="items.length"
      aria-label="插入配件引用"
      @change="
        (e) => {
          const s = e.target as HTMLSelectElement;
          if (s.value) emit('insert','[[' + s.value + ']]');
          s.value = '';
        }
      "
    >
      <option value="">插入配件引用…</option>
      <option v-for="v in choices" :key="v.id" :value="v.id">
        {{ v.title }}
      </option>
    </select>
  </div>
  <details v-if="d.sequence && (d.rules.includes('[[流程]]') || d.chapters?.some(ch=>ch.body.includes('[[流程]]')))" class="waypoint">
    <summary>已关联机制流程 · 展开预览</summary>
    <p>阅读与导出时，[[流程]] 会自动替换为当前规则。要修改下面的内容，请到机制编排。</p>
    <div style="white-space:pre-wrap">{{instructions(scenario(d,d.sequence))}}</div>
  </details>
  <div class="actions">
    <select
      v-if="groups.size"
      aria-label="插入牌堆"
      @change="
        (e) => {
          const el = e.target as HTMLSelectElement;
          if (el.value) emit('insert','[[牌库:' + el.value + ']]');
          el.value = '';
        }
      "
    >
      <option value="">插入指定牌堆…</option>
      <option v-for="n in groups.keys()" :key="n">{{ n }}</option>
    </select>
    <select
      aria-label="插入数量"
      @change="
        (e) => {
          const s = e.target as HTMLSelectElement;
          if (s.value) emit('insert','[[数量:' + s.value + ']]');
          s.value = '';
        }
      "
    >
      <option value="">插入数量…</option>
      <option
        v-for="v in choices.filter((v) => v.n !== undefined)"
        :key="v.id"
        :value="v.id"
      >
        {{ v.title }} × {{ v.n }}
      </option>
    </select>
  </div>
  <p v-for="(m, i) in mismatches" :key="i">
    核对数量 · {{ m.label }} <button @click="m.fix()">改用实时引用</button>
  </p>
  <p role="status">{{ status }}</p>
  <div class="studioBox" :class="{activeChapter:active===i}" v-for="(c, i) in d.chapters" :key="i">
    <div class="actions">
      <input aria-label="章节名称" v-model="c.name" /><Qty
        v-model="c.players"
        :max="99"
        >限定人数 · 0 通用</Qty
      >
      <button
        :disabled="!i"
        @click="d.chapters!.splice(i - 1, 0, ...d.chapters!.splice(i, 1))"
      >
        上移</button
      ><button @click="d.chapters!.splice(i, 1)">移除章节</button>
    </div>
    <textarea v-model="c.body" aria-label="章节正文" @focus="emit('focusChapter',c)" @blur="emit('chapterBlur',c,$event)"></textarea>
    <svg
      v-if="
        d.table &&
        !tableIssue(d) &&
        (!c.players || c.players === currentSetup(d)?.players) &&
        c.body.includes('{{桌面}}')
      "
      :viewBox="'0 0 ' + d.table.w + ' ' + d.table.h"
      style="background: #e1f0e9; width: 100%; max-height: 320px"
    >
      <g v-for="o in d.table.objects" :key="o.id">
        <rect
          :x="o.x"
          :y="o.y"
          :width="o.w"
          :height="o.h"
          :rx="o.round ? o.w / 2 : 1"
          stroke="#15413a"
          fill="white"
        />
        <text
          :x="o.x + o.w / 2"
          :y="o.y + o.h / 2"
          text-anchor="middle"
          :font-size="Math.min(16, o.w / (o.name.length + 1))"
        >
          {{ o.name }}
        </text>
      </g>
    </svg>
  </div>
  <div class="actions" v-for="(t, i) in d.terms" :key="i">
    <input aria-label="术语" v-model="t.name" placeholder="术语" /><input
      aria-label="释义"
      v-model="t.meaning"
      placeholder="释义"
    /><button @click="d.terms!.splice(i, 1)">移除术语</button>
  </div>
  <p class="warn" v-for="s in issues" :key="s">{{ s }}</p>
</template>
