<script setup lang="ts">
import { computed, ref, onMounted } from "vue";
import { manifest, resolved, type Draft, tools } from "./model";
import { stacks, concerns, scenario } from "./engine";
import { tableWarnings, ruleIssue } from "./design";
import { problem, tokenPlan, currentSetup } from "./setup";
import { plan } from "./atlas";
import Glyph from "./Glyph.vue";
const props = defineProps<{ d: Draft }>(),
  emit = defineEmits<{ compare:[]; go: [number]; jump: [string]; close: [] }>();
const el = ref<HTMLDialogElement>();
onMounted(() => el.value?.showModal());
const d = props.d,
  cards = manifest(d),
  atlas = plan(d),
  tokens = tokenPlan(d),
  groups = stacks(d);
const rows = [
  {
    tool: 1,
    name: "单桌牌库",
    value: [...groups.values()].flat().reduce((a, b) => a + b.total, 0) + " 张",
    detail: groups.size + " 个牌堆",
  },
  {
    tool: 11,
    name: "机制流程",
    value: (d.sequence?.phases.length ?? 0) + " 阶段",
    detail: (d.sequence?.resources.length ?? 0) + " 种资源",
  },
  {
    tool: 7,
    name: "版图与配件",
    value: atlas.boards.length + " 张",
    detail: atlas.loose.length + " 种配件",
  },
  {
    tool: 4,
    name: "待制作",
    value:
      cards.reduce((a, r) => a + r.n, 0) +
      atlas.rows.reduce((a, r) => a + r.pending, 0) +
      tokens.reduce((a, r) => a + r.pending, 0) +
      " 件",
    detail: "按当前制作模式",
  },
];
const issues = computed(() => {
  const list: { tool: number; label: string; id?: string }[] = [];
  function add(tool: number, label: string, id?: string) {
    if (label) list.push({ tool, label, id });
  }
  if (d.setup) add(6, problem(d.setup));
  add(2, ruleIssue(d));
  if (d.sequence) {
    const c = scenario(d, d.sequence);
    for (const v of concerns(c)) add(11, v);
    if (d.sequence.run && d.sequence.run.key !== JSON.stringify(c))
      add(11, "推演参数已变化");
  }
  for (const m of new Set(resolved(d).match(/\[\[.+?\]\]|\{[^}]+\}/g)))
    add(2, "未解析 " + m);
  for (const p of d.items) {
    if (!p.title.trim()) add(p.kind === "card" ? 1 : 0, "未命名对象", p.id);
    if (p.kind === "card" && /\{[^}]+\}/.test(resolved(d, p)))
      add(1, p.title + " · 有未解析变量", p.id);
    if (p.issue && p.issue !== "已解决")
      add(0, p.title + " · " + p.issue, p.id);
  }
  if (d.table) {
    for (const w of tableWarnings(d.table)) add(10, w);
    const ids = new Set(
      [
        ...d.items,
        ...(d.setup?.supplies ?? []),
        ...(d.atlas?.tiles ?? []),
        ...atlas.boards,
      ].map((v) => v.id),
    );
    for (const v of d.table.objects)
      if (v.source && !ids.has(v.source)) add(10, v.name + " · 摆件来源已移除");
  }
  return list;
});
</script>
<template>
  <dialog ref="el" class="review" aria-label="设计检查" @cancel="emit('close')">
    <div class="line">
      <h2>设计检查</h2>
      <button @click="emit('close')">关闭</button>
    </div>
    <p>{{ d.title }}　·　{{ currentSetup(d)?.name ?? "默认方案" }}</p>
    <div class="overview">
      <button v-for="r in rows" :key="r.tool" @click="emit('go', r.tool)">
        <Glyph :i="r.tool === 11 ? 15 : r.tool" /> {{ r.name
        }}<strong>{{ r.value }}</strong
        ><small>{{ r.detail }}</small>
      </button>
    </div>
    <button v-if="d.setup" @click="emit('compare')">对照开局方案</button>
    <h3>需要核对 · {{ issues.length }}</h3>
    <p v-if="!issues.length">
      当前未发现引用、开局、桌面或机制配置问题。打印前请另行检查印件。
    </p>
    <button
      v-for="(v, i) in issues.slice(0, 80)"
      :key="i"
      class="row"
      @click="v.id ? emit('jump', v.id) : emit('go', v.tool)"
    >
      <b>{{ v.label }}</b
      ><small>{{ tools[v.tool] }} ↗</small>
    </button>
    <h3>按单桌核对牌堆</h3>
    <p v-if="!groups.size">尚未添加卡牌</p>
    <p v-for="[name, group] in groups" :key="name">
      <b>{{ name }} · {{ group.reduce((sum, r) => sum + r.total, 0) }} 张</b
      >　{{
        group
          .slice(0, 12)
          .map((r) => r.p.title + " × " + r.total)
          .join("、")
      }}{{ group.length > 12 ? "…" : "" }}
    </p>
    <div class="actions">
      <button @click="emit('go', 3)">打开设计实验室</button
      ><button @click="emit('go', 5)">查看试玩记录</button
      ><button class="primary" @click="emit('go', 4)">核对印件</button>
    </div>
  </dialog>
</template>
<style scoped>
.review {
  width: min(840px, 94vw);
  max-height: 85vh;
  overflow: auto;
  overflow-wrap: anywhere;
}
.overview {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(140px, 1fr));
  gap: 10px;
}
.overview button {
  text-align: left;
  padding: 14px;
  background: #f4f8f5;
}
.overview button:hover {
  background: #e7f4ee;
}
strong {
  display: block;
  font-size: 21px;
  margin: 6px 0;
}
.glyph {
  vertical-align: middle;
}
small {
  color: #526e67;
}
</style>
