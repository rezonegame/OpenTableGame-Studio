<script setup lang="ts">
import { computed, defineAsyncComponent, ref, toRef, watch } from "vue";
import { resolved, type Draft, type Piece } from "./model";
import { useCardRows } from "./cardRows";
import { editCount } from "./variables";
import { bankLeft, cardCount, currentSetup, describe, problem, requirement, selectProfile, tokenPlan } from "./setup";
import { dealSummary, pileName } from "./engine";
import { plan } from "./atlas";
import { activeRound, observationTags, originLabel, recordNote } from "./trialLog";
import { backLayout } from "./press";
import { cardWindow, proofView, searchCards } from "./companionCards";

const FacePreview = defineAsyncComponent(() => import("./FacePreview.vue"));
const props = defineProps<{
  d: Draft;
  pane: "card" | "rules" | "setup" | "kit" | "play";
  selected: string;
  pinned?: string;
  mainId?: string;
  rows?: ReturnType<typeof useCardRows>["value"];
}>();
const emit = defineEmits<{ select: [id: string]; go: [tool: number]; edit: [p: Piece] }>();

// Editing always goes to the same live draft as the main view.
const fallback = useCardRows(toRef(props, "d"));
const rows = computed(() => props.rows ?? fallback.value);
const profile = computed(() => currentSetup(props.d));
const cardIndex = computed(() => Math.max(0, rows.value.findIndex(({p}) => p.id === props.selected)));
const card = computed(() => rows.value[cardIndex.value]?.p);
const width = computed(() => card.value?.layout?.width ?? 63);
const height = computed(() => card.value?.layout?.height ?? 88);
const proof = computed(() => proofView(props.d));
const matches = computed(() => searchCards(rows.value, proof.value.query));
const requested = ref<number>();
watch([() => props.d.id, () => props.selected, () => proof.value.query], () => { requested.value = undefined; });
const result = computed(() => cardWindow(rows.value.length, matches.value, cardIndex.value, requested.value));
const status = computed(() => {
  const r = result.value;
  if (!r.count) return "无匹配，保留当前卡";
  const position = r.shown ? r.position + 1 : (r.start + 1) + "–" + r.end;
  return (matches.value ? "匹配 " : "") + position + " / " + r.count;
});
const main = computed(() => {
  if (!props.pinned || !props.mainId || props.mainId === card.value?.id) return;
  const p = rows.value.find(r => r.p.id === props.mainId)?.p;
  if (p) return (props.d.tool === 8 ? "主表" : "主视图") + " · " + (p.title || "未命名");
});
function stepTo(i?: number) {
  if (i !== undefined && rows.value[i]) emit("select", rows.value[i].p.id);
}
function chooseFirst(e: KeyboardEvent) {
  if (e.isComposing || e.keyCode === 229) return;
  e.preventDefault();
  e.stopPropagation();
  stepTo(result.value.choices[0]);
}
const duplex = computed(() => !!props.d.press && props.d.press.flip !== "single");
const back = computed(() => {
  const p = card.value;
  return p && duplex.value && proof.value.reverse ? { ...p, layout: backLayout(props.d,p) } : undefined;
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
const liveSession = computed(() => !!props.d.sessions?.[0] && !props.d.sessions[0].end);
const note = ref<HTMLTextAreaElement>();
function changeRound(e: Event) {
  const input = e.target as HTMLInputElement;
  const n = Number.isFinite(input.valueAsNumber)
    ? Math.max(0, Math.min(9999, Math.round(input.valueAsNumber))) : activeRound(props.d);
  if (!liveSession.value && n !== activeRound(props.d)) props.d.playRound = n;
  input.value = String(activeRound(props.d));
}
function saveNote() {
  if (!props.d.playDraft?.trim()) return;
  recordNote(props.d);
  note.value?.focus({preventScroll:true});
}
function submitNote(e: KeyboardEvent) {
  if (e.isComposing || e.keyCode === 229 || !(e.ctrlKey || e.metaKey)) return;
  e.preventDefault();
  e.stopPropagation();
  saveNote();
}
</script>
<template>
  <div class="companionBody" :data-pane="pane">
    <template v-if="pane === 'card'">
      <template v-if="card">
        <div class="lookup">
          <div v-if="rows.length > 8 || proof.query" class="query">
            <input type="search" v-model="proof.query" placeholder="卡名、牌堆或 #序号"
              aria-label="副视图搜索卡牌" title="可组合卡名和牌堆，或输入 #序号。回车选本页第一张。"
              @keydown.enter="chooseFirst" />
            <select v-if="result.pages > 1" aria-label="副视图结果页" :value="result.page"
              :title="'共 '+result.pages+' 页，换页后从下方选择卡牌'"
              @change="requested=Number(($event.target as HTMLSelectElement).value)">
              <option v-for="i in result.pages" :key="i" :value="i">第 {{i}} 页</option>
            </select>
          </div>
          <div class="picker">
            <button aria-label="副视图上一张" :title="result.shown?'上一张':'选本页最后一张'"
              :disabled="result.prev === undefined" @click="stepTo(result.prev)">‹</button>
            <select aria-label="副视图选择卡牌" :value="card.id" :disabled="!result.count"
              :title="card.title+' · '+pileName(card)"
              @change="emit('select',($event.target as HTMLSelectElement).value)">
              <option v-if="!result.shown" :value="card.id" disabled>当前 · {{card.title || "未命名"}}</option>
              <option v-for="i in result.choices" :key="rows[i].p.id" :value="rows[i].p.id">
                {{i+1}} · {{rows[i].p.title || "未命名"}}{{rows[i].p.pile?.trim() ? " · " + pileName(rows[i].p) : ""}}
              </option>
            </select>
            <button aria-label="副视图下一张" :title="result.shown?'下一张':'选本页第一张'"
              :disabled="result.next === undefined" @click="stepTo(result.next)">›</button>
          </div>
          <small class="lookupStatus" role="status">
            <span :class="{outside:!result.shown}">{{status}}</span>
            <span :title="main || pileName(card)">{{main || pileName(card)}}</span>
          </small>
        </div>
        <div class="proofArea">
          <div class="companionFace" :style="{ '--ratio': width/height }">
            <FacePreview v-if="back || card.layout" :p="back || card" :d="d"/>
            <div v-else class="plainFace">
              <strong>{{card.title || "未命名"}}</strong>
              <div>{{resolved(d, card)}}</div>
            </div>
          </div>
          <div class="proofCaption">
            <span>{{width}} × {{height}} mm</span>
            <span>{{rows[cardIndex].n ? "待印 "+rows[cardIndex].n : "已备齐"}} / {{rows[cardIndex].total}} 张</span>
            <button v-if="duplex" aria-label="副视图切换卡面" :aria-pressed="!!back"
              :title="back?'正在看背面，切回正面':'正在看正面，查看背面'"
              @click="proof.reverse=!proof.reverse">{{back?"看正面":"看背面"}}</button>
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
      <div class="playComposer">
        <div class="playMeta">
          <label>观察分类
            <select aria-label="副视图试玩分类" :value="d.playTag || ''"
              @change="d.playTag=($event.target as HTMLSelectElement).value">
              <option value="">一般观察</option>
              <option v-if="d.playTag && !observationTags.includes(d.playTag)">{{d.playTag}}</option>
              <option v-for="tag in observationTags" :key="tag">{{tag}}</option>
            </select>
          </label>
          <small v-if="liveSession">计时中 · {{activeRound(d) ? "第 "+activeRound(d)+" 回合" : "开局"}}</small>
          <label v-else>回合 · 0 为开局
            <input type="number" aria-label="副视图试玩回合" min="0" max="9999" :value="activeRound(d)" @change="changeRound"/>
          </label>
        </div>
        <label>试玩笔记<textarea ref="note" v-model="d.playDraft" aria-label="副视图试玩笔记" rows="4"
          placeholder="记下本轮观察到的现象" @keydown.enter="submitNote"></textarea></label>
        <div class="foot">
          <small>Ctrl / ⌘ + Enter</small>
          <button class="primary" aria-label="副视图记录本轮" title="记录本轮 · Ctrl / ⌘ Enter"
            :disabled="!d.playDraft?.trim()" @click="saveNote">记录本轮</button>
        </div>
      </div>
      <div class="recentNotes">
        <div class="foot recentHeading">
          <strong>最近记录</strong>
          <button v-if="d.tool !== 5" @click="emit('go',5)">打开试玩记录</button>
        </div>
        <small v-if="!d.plays.length">还没有记录。输入笔记后，点「记录本轮」保存一条。</small>
        <div v-for="(play,i) in d.plays.slice(0,5)" :key="play.date+'-'+i" class="entry">
          <small>
            {{play.tag || originLabel(play)}}
            <span v-if="play.round !== undefined"> · {{play.round ? "第 "+play.round+" 回合" : "开局"}}</span>
            · {{new Date(play.date).toLocaleString('zh-CN',{hour12:false})}}
          </small>
          <p>{{play.text}}</p>
        </div>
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
.picker, .fields, .lookup, .playComposer, .playMeta, .recentNotes { display: grid; min-width: 0; gap: 8px; }
.lookup, .playComposer, .recentNotes { grid-template-columns: minmax(0, 1fr); }
.query, .lookupStatus { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.query select { flex: 0 0 86px; padding-inline: 5px; font-size: 14px; }
.lookupStatus { font-variant-numeric: tabular-nums; }
.lookupStatus .outside { color: #99451e; }
.lookupStatus span:last-child { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.lookupStatus span:first-child { flex: none; max-width: 100%; }
.playMeta { grid-template-columns: minmax(0, 1fr) 102px; align-items: end; }
.playMeta small { align-self: center; }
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
.proofCaption:has(button) { display: grid; grid-template-columns: 1fr auto; row-gap: 0; }
.proofCaption button { grid-area: 1/2/3/3; font-size: 13px; padding: 4px 8px; }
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
@container desk (min-width: 0px) {
  .foot button { font-size: 13px; padding-inline: 6px; }
  .recentHeading { border-top: 0; padding-top: 0; }
  .playComposer { grid-template-columns: minmax(124px, 1fr) minmax(0, 1.6fr); }
  .playMeta { grid-template-columns: minmax(0, 1fr); grid-row: 1/3; align-content: start; }
  .playComposer textarea { height: 96px; }
  .playComposer .foot small { font-size: 12px; }
  .picker { gap: 4px; }
  .query input, .picker select { padding-inline: 5px; font-size: 14px; }
  .query select { flex-basis: 72px; font-size: 13px; }
  .lookupStatus { font-size: 12px; }
}
</style>
