<script setup lang="ts">
import { computed, defineAsyncComponent, ref, toRef, watch } from "vue";
import { resolved, type Draft, type Piece } from "./model";
import { useCardRows } from "./cardRows";
import { editCount } from "./variables";
import { bankLeft, cardCount, currentSetup, describe, problem, requirement, selectProfile, tokenPlan } from "./setup";
import { dealSummary, pileName } from "./engine";
import { plan } from "./atlas";
import { activeRound, originLabel, recordNote } from "./trialLog";

const FacePreview = defineAsyncComponent(() => import("./FacePreview.vue"));
const props = defineProps<{
  d: Draft;
  pane: "card" | "rules" | "setup" | "kit" | "play";
  selected: string;
  rows?: ReturnType<typeof useCardRows>["value"];
}>();
const emit = defineEmits<{ select: [id: string]; go: [tool: number]; edit: [p: Piece] }>();

// Everything editable points at the live draft. Only the picker's search is local.
const fallback = useCardRows(toRef(props, "d"));
const rows = computed(() => props.rows ?? fallback.value);
const profile = computed(() => currentSetup(props.d));
const cardIndex = computed(() => Math.max(0, rows.value.findIndex(({p}) => p.id === props.selected)));
const card = computed(() => rows.value[cardIndex.value]?.p);
const width = computed(() => card.value?.layout?.width ?? 63);
const height = computed(() => card.value?.layout?.height ?? 88);
const search = ref("");
watch(() => [props.d.id, props.pane], () => { search.value = ""; });
const pageSize = 80;
const choices = computed(() => {
  const q = search.value.trim().toLowerCase();
  const list = rows.value;
  const index = cardIndex.value;
  const start = q ? 0 : Math.floor(index / pageSize) * pageSize;
  const matches: number[] = [];
  // Bounded DOM even for a large catalogue. Keep the preview's selection visible.
  for (let i = start; i < list.length && matches.length < pageSize; i++) {
    const p = list[i].p;
    if (!q || (p.title + " " + pileName(p)).toLowerCase().includes(q)) matches.push(i);
  }
  return matches;
});
function changeCount(p: Piece, e: Event) {
  const input = e.target as HTMLInputElement;
  const n = Number.isFinite(input.valueAsNumber)
    ? Math.max(1, Math.min(99, Math.round(input.valueAsNumber))) : p.n;
  input.value = String(n);
  if (p.n !== n) editCount(p, n);
}

const ruleText = computed(() => resolved(props.d));
const deal = computed(() => dealSummary(props.d));
const inGame = computed(() => {
  const c = profile.value;
  return c ? rows.value.reduce((sum, {p}) => sum + cardCount(p, c), 0) : 0;
});
const tokens = computed(() => tokenPlan(props.d));
const kit = computed(() => {
  const { loose, boards } = plan(props.d);
  const categories = [
    { title: "卡牌", unit: "张", total: 0, pending: 0 },
    { title: "散件", unit: "件", total: 0, pending: 0 },
    { title: "整张版图", unit: "份", total: 0, pending: 0 },
    { title: "纸质标记", unit: "枚", total: 0, pending: 0 },
  ];
  for (const row of rows.value) {
    categories[0].total += row.total;
    categories[0].pending += row.n;
  }
  for (const row of loose) {
    categories[1].total += row.total;
    categories[1].pending += row.pending;
  }
  for (const row of boards) {
    categories[2].total += row.total;
    categories[2].pending += row.pending;
  }
  for (const row of tokens.value) {
    categories[3].total += row.print;
    categories[3].pending += row.pending;
  }
  return categories;
});
const own = computed(() => tokens.value.filter(t => !t.s.print && t.gap));
const shortfall = computed(() => props.d.setup && problem(props.d.setup));
function submitNote(e: KeyboardEvent) {
  if (e.isComposing || !(e.ctrlKey || e.metaKey)) return;
  e.preventDefault();
  recordNote(props.d);
}
</script>
<template>
  <div class="companionBody" :data-pane="pane">
    <template v-if="pane === 'card'">
      <template v-if="card">
        <input v-if="rows.length > pageSize" type="search" v-model="search"
          placeholder="按卡名或牌堆查找" aria-label="副视图搜索卡牌" />
        <div class="picker">
          <button aria-label="副视图上一张" title="上一张" :disabled="!cardIndex"
            @click="emit('select',rows[cardIndex-1].p.id)">‹</button>
          <select aria-label="副视图选择卡牌" :value="card.id"
            @change="emit('select',($event.target as HTMLSelectElement).value)">
            <option v-if="!choices.includes(cardIndex)" :value="card.id">{{cardIndex+1}} · {{card.title || "未命名"}}</option>
            <option v-for="i in choices" :key="rows[i].p.id" :value="rows[i].p.id">
              {{i+1}} · {{rows[i].p.title || "未命名"}}{{rows[i].p.pile?.trim() ? " · " + pileName(rows[i].p) : ""}}
            </option>
          </select>
          <button aria-label="副视图下一张" title="下一张" :disabled="cardIndex+1 >= rows.length"
            @click="emit('select',rows[cardIndex+1].p.id)">›</button>
        </div>
        <small v-if="!choices.length" role="status">没有匹配的卡牌，当前预览已保留。</small>
        <small v-else-if="rows.length > pageSize">共 {{rows.length}} 款 · 每次最多列出 {{pageSize}} 款，左右按钮按原顺序切换。</small>
        <div class="proofArea">
          <div class="companionFace" :style="{ '--ratio': width/height }">
            <FacePreview v-if="card.layout" :p="card" :d="d"/>
            <div v-else class="plainFace">
              <strong>{{card.title || "未命名"}}</strong>
              <div>{{resolved(d, card)}}</div>
            </div>
          </div>
          <div class="proofCaption">
            <span>{{width}} × {{height}} mm</span>
            <span>制作 {{rows[cardIndex].total}} 张</span>
          </div>
        </div>
        <div class="fields" :key="card.id">
          <label>卡名<input aria-label="副视图卡名" v-model="card.title"/></label>
          <label>基础张数<input aria-label="副视图基础张数" type="number" min="1" max="99"
            :value="card.n" @change="changeCount(card, $event)"/></label>
          <small v-if="card.countLink">
            {{card.countLink.override ? "已局部覆盖" : "张数公式"}} {{card.countLink.formula}}{{card.countLink.override ? "，可在属性中恢复。" : "，直接修改将局部覆盖。"}}
          </small>
          <small v-if="profile?.cards[card.id] !== undefined">当前开局单独指定 {{profile.cards[card.id]}} 张，不随基础张数变化。</small>
          <label>卡牌效果<textarea aria-label="副视图卡牌效果" v-model="card.text" rows="3" placeholder="例如，消耗 {价格} 枚金币"></textarea></label>
        </div>
        <div class="foot">
          <button v-if="d.tool !== 1" @click="emit('go',1)">打开卡牌设计</button>
          <button class="primary" aria-label="副视图排版" @click="emit('edit',card)">编辑排版</button>
        </div>
      </template>
      <template v-else>
        <strong>这份作品还没有卡牌</strong>
        <p>新建一张牌，或从画板把便签转为卡牌，这里就能同步看见卡面。</p>
        <button v-if="d.tool !== 1" @click="emit('go',1)">打开卡牌设计</button>
      </template>
    </template>
    <template v-else-if="pane === 'rules'">
      <label>规则正文<textarea aria-label="副视图规则正文" rows="6" v-model="d.rules"
        placeholder="写下规则，可用 {人数} 和 {起始金币} 引用开局参数。"></textarea></label>
      <div class="foot">
        <strong>阅读预览</strong>
        <button v-if="d.tool !== 2" @click="emit('go',2)">打开规则书</button>
      </div>
      <small>按{{profile ? "「"+profile.name+"」" : "当前作品"}}替换变量，并显示适用章节和术语。</small>
      <div class="companionResolved">{{ruleText.trim() || "还没有规则内容。"}}</div>
    </template>
    <template v-else-if="pane === 'setup'">
      <template v-if="d.setup && profile">
        <label>开局方案
          <select aria-label="副视图开局方案" :value="d.setup.selected"
            @change="selectProfile(d, Number(($event.target as HTMLSelectElement).value))">
            <option v-for="(c,i) in d.setup.profiles" :key="i" :value="i">{{c.name || "未命名方案 " + (i+1)}}</option>
          </select>
        </label>
        <small>切换后两侧都使用这个开局，桌面布局也随方案切换。</small>
        <dl class="facts">
          <div><dt>玩家人数</dt><dd>{{profile.players}} 人</dd></div>
          <div><dt>每人起始金币</dt><dd>{{profile.coins}} 枚</dd></div>
          <div><dt>发放后公共金币</dt><dd :class="{alert: bankLeft(profile)<0}">{{bankLeft(profile)}} 枚</dd></div>
          <div><dt>本局用牌</dt><dd>{{inGame}} 张</dd></div>
        </dl>
        <p v-if="bankLeft(profile)<0" class="alert">固定金币不足，还差 {{-bankLeft(profile)}} 枚。</p>
        <div v-if="deal" class="callout">
          <strong>起手分配 · {{deal.hand.pile}}</strong>
          <p>每人 {{deal.hand.start}} 张，共需 {{deal.need}} 张，可用 {{deal.total}} 张。</p>
          <b :class="{alert: deal.issue}">{{deal.issue || "发完剩 "+deal.remaining+" 张"}}</b>
        </div>
        <small v-else>这个开局不发起手牌。</small>
        <strong>本局物资</strong>
        <dl class="facts">
          <div v-for="s in d.setup.supplies" :key="s.id"><dt>{{s.name}}</dt><dd>{{requirement(s,profile)}} 枚</dd></div>
        </dl>
      </template>
      <template v-else>
        <strong>尚未设置开局</strong>
        <p>先在开局配置中选择人数和物资，再来核对起手牌与数量。</p>
      </template>
      <button v-if="d.tool !== 6" @click="emit('go',6)">打开开局配置</button>
    </template>
    <template v-else-if="pane === 'kit'">
      <strong>{{d.setup ? describe(d.setup) : "按基础数量制作"}}</strong>
      <p v-if="shortfall" class="alert">{{shortfall}}</p>
      <table class="companionTotals" aria-label="副视图制作核对">
        <thead><tr><th>配件</th><th>总量</th><th>待制作</th></tr></thead>
        <tbody>
          <tr v-for="row in kit" :key="row.title">
            <th scope="row">{{row.title}}</th>
            <td>{{row.total}} {{row.unit}}</td>
            <td :class="{pending: row.pending}">{{row.pending}} {{row.unit}}</td>
          </tr>
        </tbody>
      </table>
      <small>待制作包含首印、修改后的重印和数量补差。导出后在制作清单确认完成，数量才会扣减。</small>
      <template v-if="own.length">
        <strong>还需自备</strong>
        <dl class="facts">
          <div v-for="r in own" :key="r.s.id"><dt>{{r.s.name}}</dt><dd>{{r.gap}} 枚</dd></div>
        </dl>
      </template>
      <button v-if="d.tool !== 4" @click="emit('go',4)">打开制作清单</button>
    </template>
    <template v-else>
      <label>试玩笔记<textarea v-model="d.playDraft" aria-label="副视图试玩笔记" rows="5"
        placeholder="先记下这一轮观察到的现象" @keydown.enter="submitNote"></textarea></label>
      <div class="foot">
        <small>{{activeRound(d) ? "第 "+activeRound(d)+" 回合" : "开局"}} · {{d.playTag || "一般观察"}}</small>
        <button class="primary" aria-label="副视图记录本轮" title="记录本轮 · Ctrl / ⌘ Enter"
          :disabled="!d.playDraft?.trim()" @click="recordNote(d)">记录本轮</button>
      </div>
      <div class="foot recentHeading">
        <strong>最近记录</strong>
        <button v-if="d.tool !== 5" @click="emit('go',5)">打开试玩记录</button>
      </div>
      <small v-if="!d.plays.length">还没有记录。输入笔记后，点「记录本轮」保存一条。</small>
      <div v-for="(play,i) in d.plays.slice(0,5)" :key="play.date+'-'+i" class="entry">
        <small>{{originLabel(play)}} · {{new Date(play.date).toLocaleString('zh-CN',{hour12:false})}}</small>
        <p>{{play.text}}</p>
      </div>
    </template>
  </div>
</template>
<style scoped>
.companionBody {
  container-type: inline-size;
  padding: 14px;
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  align-content: start;
  gap: 12px;
  overflow-wrap: anywhere;
  color: var(--ink);
  font-size: 14px;
}
.companionBody :is(input, textarea, select, button) {
  min-height: 44px;
  min-width: 0;
  border-radius: 8px;
}
.companionBody :is(input, textarea, select) {
  display: block;
  width: 100%;
  padding: 8px 10px;
  border: 1px solid var(--line);
  background: white;
  font: inherit;
  color: var(--ink);
  font-size: 16px;
}
.companionBody :is(input, select, textarea, button):focus-visible {
  outline: 2px solid var(--green);
  outline-offset: 1px;
}
.companionBody textarea { resize: vertical; min-height: 88px; }
.companionBody label {
  display: grid;
  gap: 4px;
  min-width: 0;
  margin: 0;
  font-size: 13px;
  color: #48605a;
}
.companionBody button { padding: 7px 10px; font-size: 14px; }
.companionBody p, .companionBody dd, .companionBody dl { margin: 0; }
.companionBody small { font-size: 13px; line-height: 1.6; color: #506762; }
.picker, .fields { display: grid; gap: 8px; }
.picker { grid-template-columns: 44px minmax(0, 1fr) 44px; }
.picker button { font-size: 24px; line-height: 1; }
.picker select { text-overflow: ellipsis; }
.fields { grid-template-columns: minmax(0, 1fr) 86px; }
.fields :is(small, label:last-child) { grid-column: 1 / -1; }
.proofArea {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 12px;
  padding: 16px 10px 9px;
  border-radius: 10px;
  background: #eff3ef;
}
.companionFace {
  position: relative;
  margin: auto;
  width: min(96%, calc(clamp(165px, 31vh, 300px) * var(--ratio)));
  aspect-ratio: var(--ratio);
  overflow: hidden;
  border-radius: 6px;
  background: white;
  box-shadow: 0 2px 6px #1b302f1c, 0 0 0 1px #1b302f12;
}
.plainFace {
  position: absolute;
  inset: 0;
  border-top: 6px solid var(--green);
  padding: 10px;
  overflow: auto;
  font-size: 13px;
  white-space: pre-wrap;
}
.plainFace strong { display: block; margin-bottom: 8px; font-size: 16px; }
.foot, .proofCaption, .facts > div {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
}
.proofCaption { color: #48605a; font-size: 13px; }
.foot button.primary { margin-left: auto; }
.companionResolved, .entry p { white-space: pre-wrap; line-height: 1.75; }
.callout, .companionResolved { padding: 12px; background: #eff5f1; border-radius: 8px; }
.callout p, .entry p { margin-top: 4px; }
.facts > div { padding: 7px 0; }
.facts > div + div, .recentHeading, .entry { border-top: 1px solid var(--line); }
.recentHeading, .entry { padding-top: 10px; }
.facts dd, .companionTotals, .proofCaption { font-variant-numeric: tabular-nums; }
.facts dd { font-weight: 600; margin-left: auto; }
.companionTotals { width: 100%; border-collapse: collapse; }
.companionTotals :is(td, th) {
  padding: 9px 4px;
  border-bottom: 1px solid var(--line);
  text-align: right;
}
.companionTotals th:first-child { text-align: left; }
.companionTotals thead th { font-size: 13px; color: #506762; font-weight: 500; }
.companionTotals .pending { color: var(--green); font-weight: 700; }
.companionBody .alert { color: #9a4218; }
@container (min-width: 380px) {
  .fields { grid-template-columns: minmax(0, 1fr) 112px; }
  .proofArea { padding-inline: 18px; }
}
</style>
