<script setup lang="ts">
import { computed, ref, onMounted } from "vue";
import { manifest, resolved, type Draft, tools } from "./model";
import { effectText, stacks, concerns, scenario } from "./engine";
import { tableWarnings, ruleIssue } from "./design";
import { problem, tokenPlan, currentSetup } from "./setup";
import { plan } from "./atlas";
import Glyph from "./Glyph.vue";
const props = defineProps<{ d: Draft }>(),
  emit = defineEmits<{ edit:[number,number]; compare:[]; go: [number]; jump: [string]; close: [] }>();
const el = ref<HTMLDialogElement>();
onMounted(() => el.value?.showModal());
const d = props.d,
  cards = manifest(d),
  atlas = plan(d),
  tokens = tokenPlan(d),
  groups = stacks(d);
const links=computed(()=>{
 if(!d.sequence)return [];
 const game=scenario(d,d.sequence);
 return d.items.filter(p=>p.kind==="card").map(p=>{
  const actions=game.phases.flatMap((stage,s)=>stage.moves.flatMap((move,a)=>
    move.play===p.id?[{s,a,title:stage.name+" / "+move.name,detail:effectText(game,move)}]:[]));
  const effects=game.triggers?.filter(t=>t.card===p.id).map(t=>
    (game.resources.find(r=>r.id===t.id)?.name??"缺失资源")+" "+(t.delta>=0?"+":"")+t.delta)??[];
  return {p,actions,effects};
 }).filter(r=>r.actions.length||r.effects.length);
});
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
    <section class="waypoint">
      <b>卡面文字需人工核对 · {{links.length}} 种已关联</b>
      <p>上方计数只检查配置和引用。请对照牌文与实际结算，保留有意的例外。自定义排版请另看印件。</p>
      <details v-for="{p,actions,effects} in links" :key="p.id">
        <summary>{{p.title}} · {{[...actions.map(v=>v.detail),...effects].join(" / ")}}</summary>
        <div class="pair">
          <div>牌文<p>{{resolved(d,p)||'暂无文字'}}</p><button @click="emit('jump',p.id)">查看卡牌 ↗</button></div>
          <div><div v-for="v in actions" :key="v.s+'-'+v.a"><b>{{v.title}}</b><p>{{v.detail}}</p>
          <button @click="emit('edit',v.s,v.a)">编辑行动 ↗</button></div>
          <p v-if="effects.length">额外触发 · {{effects.join(' / ')}}</p></div>
        </div>
      </details>
    </section>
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
.pair{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,210px),1fr));gap:10px;background:white;padding:12px;border-radius:10px}
summary{cursor:pointer;padding:8px 0;border-top:1px solid #c2d9ce}
.review::backdrop{background:#142f2ba6}
.review {
  border:0;border-radius:18px;color:var(--ink);padding:clamp(14px,3vw,26px);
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
