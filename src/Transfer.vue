<script setup lang="ts">
import { openingHand } from "./setup";
import { computed, onMounted, onUnmounted, ref, reactive, watch } from "vue";
import {
  destinations,
  proposal,
  propose,
  compareProposal,
  type Preview,
  type Source,
} from "./transfer";
import { stacks } from "./engine";
import type { Draft } from "./model";
const props = defineProps<{ d: Draft; source: Source }>();
const emit = defineEmits<{ cancel: []; accept: [Preview]; configure: [] }>();
const el = ref<HTMLDialogElement>();
const resultPanel = ref<HTMLElement>();
const editing = ref<HTMLElement>();
function scrollToPanel(panel?: HTMLElement) {
  panel?.scrollIntoView({ block: "start" });
}
const form = reactive(proposal(props.d, props.source));
const cards = computed(() => props.d.items.filter((p) => p.kind === "card"));
const piles = computed(() => stacks(props.d));
const hand = computed(
  () =>
    piles.value
      .get(openingHand(props.d)?.pile ?? "")
      ?.filter((r) => r.total) ?? [],
);
const stage = computed(() => props.d.sequence?.phases[form.stage]);
const action = computed(() => form.to === "新增行动");
const ready = computed(() => props.d.sequence?.phases.some((p) => !p.bid));
const preview = computed(() => {
  try {
    return { plan: propose(props.d, props.source, form), error: "" };
  } catch (e) {
    return {
      plan: undefined,
      error: e instanceof Error ? e.message : String(e),
    };
  }
});
const busy = ref(false),
  progress = ref(0),
  error = ref("");
const scores = ref<Awaited<ReturnType<typeof compareProposal>>>();
let ticket = 0;
function cancel() {
  ticket++;
  busy.value = false;
}
function clear() {
  cancel();
  scores.value = undefined;
  error.value = "";
}
watch(form, clear, { deep: true, flush: "sync" });
onMounted(() => el.value?.showModal());
onUnmounted(cancel);
async function test() {
  const p = preview.value.plan;
  if (!p) return;
  clear();
  busy.value = true;
  progress.value = 0;
  const id = ticket;
  try {
    const result = await compareProposal(
      props.d,
      p,
      () => id !== ticket,
      (n) => (progress.value = n),
    );
    if (id === ticket) scores.value = result;
  } catch (e) {
    if (id === ticket) error.value = String(e);
  } finally {
    if (id === ticket) busy.value = false;
  }
}
const retain = ref(false);
function submit() {
  if (busy.value || !preview.value.plan) return;
  const plan = preview.value.plan;
  const pair = scores.value;
  if (action.value && pair && retain.value) {
    const { issueId, issueTitle } = props.source;
    const text = [
      "行动试算 · " + stage.value?.name + " / " + form.title,
      "原版 → 草案 · 各 100 局 · 随机行动 · 分散取样 · 起始种子 42",
      "无可用行动（含可跳过阶段） " + pair[0].rate + " → " + pair[1].rate,
      ...pair.map((r,i) => (i ? "草案" : "原版") + " · 共同失败 " + r.failed + " 局 · 必做阶段卡住 " + r.stalled + " 局 · " + r.detail),
      "试算只用于发现问题，仍需真人试玩。",
    ].join("\n");
    const goal=props.d.goals?.find(g=>g.id===(props.source.feedback?.goalId??props.d.goalId));
    const entry = { id:crypto.randomUUID(),goalId:goal?.id,goalTitle:goal?.title,source:"simulation" as const,tag:"行动试算",date:Date.now(), configuration:pair[0].name, price:props.d.price, text, issueId, issueTitle };
    emit("accept", { ...plan, patch: { ...plan.patch, plays:[entry, ...props.d.plays] } });
    return;
  }
  emit("accept", plan);
}
function addEffect() {
  const r = props.d.sequence?.resources.find(
    (r) => !form.effects.some((e) => e.id === r.id),
  );
  if (r) form.effects.push({ id: r.id, min: 0, delta: 0 });
}
const copy = computed(() => form.to === "新增卡牌" || form.to === "新增板块");
</script>
<template>
  <dialog
    class="transfer"
    ref="el"
    aria-label="转化与预览"
    @cancel.prevent="emit('cancel')"
  >
    <div class="topbar">
      <div>
        <small>{{ source.label }}</small>
        <h2>转化与预览</h2>
      </div>
      <button @click="emit('cancel')">取消</button>
    </div>
    <div class="scroll">
      <section class="targets">
        <button
          v-for="t in destinations"
          :key="t"
          :aria-pressed="form.to === t"
          @click="form.to = t"
        >
          {{ t }}
        </button>
      </section>
      <div class="columns">
        <section ref="editing">
          <h3>编辑草案</h3>
          <details v-if="source.text">
            <summary>查看来源内容</summary>
            <pre>{{ source.text }}</pre>
          </details>
          <label v-if="form.to === '更新牌文'"
            >目标卡牌
            <select v-model="form.target">
              <option v-for="c in cards" :key="c.id" :value="c.id">
                {{ c.pile || "主牌堆" }} · {{ c.title }}
              </option>
            </select>
          </label>
          <label v-else-if="form.to !== '追加规则'"
            >{{ action ? "行动名称" : "成果名称"
            }}<input v-model="form.title" placeholder="给这项设计起个名字"
          /></label>
          <template v-if="!action">
            <label
              >写入内容<textarea
                v-model="form.text"
                rows="5"
                placeholder="保留需要的段落，可在这里改写"
              />
            </label>
            <label v-if="form.to === '新增卡牌'">绑定张数公式（可选）
              <input v-model="form.formula" maxlength="64" placeholder="如 人数*2 或 产量+1" />
            </label>
            <div v-if="copy" class="row">
              <label
                >基础数量<input
                  type="number"
                  :disabled="form.to === '新增卡牌' && !!form.formula?.trim()"
                  v-model.number="form.quantity"
                  min="1"
                  max="99"
              /></label>
              <label v-if="form.to === '新增卡牌'"
                >加入牌堆<input
                  v-model="form.pile"
                  list="transferPiles"
                  placeholder="主牌堆" /><datalist id="transferPiles">
                  <option
                    v-for="name in piles.keys()"
                    :key="name"
                    :value="name"
                  /></datalist
              ></label>
              <label v-else
                >板块形状<select v-model="form.shape">
                  <option value="square">方形</option>
                  <option value="hex">六角</option>
                </select></label
              >
            </div>
          </template>
          <template v-else>
            <p>来源文字仅供参考。请指定实际结算条件，系统不会猜测数值。</p>
            <button v-if="!ready" @click="emit('configure')">
              去建立阶段与资源 ↗
            </button>
            <template v-else-if="d.sequence">
              <label
                >加入阶段<select v-model="form.stage">
                  <option
                    v-for="(p, i) in d.sequence.phases"
                    :key="i"
                    :value="i"
                    :disabled="!!p.bid"
                  >
                    {{ p.name }}{{ p.bid ? " · 暗标" : "" }}
                  </option>
                </select></label
              >
              <small
                >{{ stage?.once ? "起始玩家一次" : "每人依次行动" }} ·
                {{ stage?.required ? "必须执行" : "可以跳过" }}</small
              >
              <label v-if="hand.length"
                >出牌条件<select v-model="form.play">
                  <option value="">无需出牌</option>
                  <option v-for="r in hand" :value="r.p.id" :key="r.p.id">
                    {{ r.p.title }}
                  </option>
                </select></label
              >
              <h4>资源变化</h4>
              <small
                >门槛是行动前至少持有的数量。变化填负数表示支付，正数表示获得。</small
              >
              <div class="effect" v-for="(e, i) in form.effects" :key="i">
                <label
                  >资源<select v-model="e.id">
                    <option
                      v-for="r in d.sequence.resources"
                      :key="r.id"
                      :value="r.id"
                    >
                      {{ r.name }}{{ r.shared ? " · 全桌" : "" }}
                    </option>
                  </select></label
                >
                <label
                  >门槛<input type="number" min="0" v-model.number="e.min"
                /></label>
                <label
                  >变化<input type="number" v-model.number="e.delta"
                /></label>
                <button
                  aria-label="移除变化"
                  @click="form.effects.splice(i, 1)"
                >
                  ×
                </button>
              </div>
              <button
                :disabled="form.effects.length >= d.sequence.resources.length"
                @click="addEffect"
              >
                ＋ 资源变化
              </button>
              <p v-if="!d.sequence.resources.length">
                暂无资源。可先在「资源与胜负」中添加。
              </p>
              <label v-if="!d.rules.includes('[[流程]]')" class="check"
                ><input
                  type="checkbox"
                  v-model="form.link"
                />同时关联完整流程到规则书</label
              >
            </template>
          </template>
        </section>
        <section class="result" ref="resultPanel">
          <button class="jump" @click="scrollToPanel(editing)">
            返回编辑 ↑
          </button>
          <h3>修改预览</h3>
          <template v-if="preview.plan">
            <div v-if="preview.plan.before" class="old">
              <small>{{
                form.to === "追加规则" ? "原正文末尾" : "修改前"
              }}</small>
              <pre>{{ preview.plan.before }}</pre>
            </div>
            <div class="new">
              <small>{{ form.to === "追加规则" ? "将追加" : "写入后" }}</small>
              <pre>{{ preview.plan.after }}</pre>
            </div>
            <h4>影响范围</h4>
            <p v-if="!preview.plan.impacts.length">新增独立对象，来源不变。</p>
            <p v-for="(msg, i) in preview.plan.impacts" :key="i">{{ msg }}</p>
            <p v-for="msg in preview.plan.warnings" :key="msg" class="caution">
              {{ msg }}
            </p>
            <template
              v-if="(action || form.to === '新增卡牌') && d.sequence && d.setup"
            >
              <button v-if="!busy" @click="test">
                对照试算 · 写入前后各 100 局
              </button>
              <button v-else @click="cancel">
                停止试算 · {{ progress }} / 200
              </button>
              <small
                >当前开局方案 · 随机行动 · 分散取样 · 起始种子
                42。不会覆盖手动推演。</small
              >
              <div v-if="scores" class="compare">
                <b>{{ scores[0].name }} · 无可用行动占比</b>
                <strong>{{ scores[0].rate }} → {{ scores[1].rate }}</strong>
                <div v-for="(r, i) in scores" :key="i">
                  <b>{{ i ? "草案" : "原版" }}</b
                  >　共同失败 {{ r.failed }} 局 · 必做阶段卡住
                  {{ r.stalled }} 局
                  <p>{{ r.detail }}</p>
                </div>
                <small
                  >包含可跳过阶段。结果只用于发现问题，仍需真人试玩。</small
                >
              </div>
              <label v-if="scores"><input type="checkbox" v-model="retain" />确认写入时将对照结果存入试玩记录</label>
              <p v-if="error" class="caution">{{ error }}</p>
            </template>
          </template>
          <p class="caution" v-else>{{ preview.error }}</p>
        </section>
      </div>
    </div>
    <footer>
      <button
        v-if="preview.plan"
        class="jump"
        @click="scrollToPanel(resultPanel)"
      >
        看预览 ↓</button
      ><small>{{
        preview.error || "确认前不修改原稿 · 写入后可一次撤销"
      }}</small
      ><button
        class="primary"
        :disabled="busy || !preview.plan"
        @click="submit"
      >
        确认写入
      </button>
    </footer>
  </dialog>
</template>
<style scoped>
.transfer[open] {
  display: flex;
  flex-direction: column;
  border: 0;
  border-radius: 18px;
  color: var(--ink);
  padding: 0;
  width: min(930px, 96vw);
  max-height: 94dvh;
  overflow: hidden;
  overflow-wrap: anywhere;
}
.transfer::backdrop {
  background: #0e302eb0;
}
.topbar,
footer,
.row,
.targets,
.check {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.topbar,
footer {
  padding: 14px 20px;
  background: #f4f8f5;
}
.topbar button,
footer button {
  flex: none;
}
.scroll {
  min-height: 0;
  overflow: auto;
  overscroll-behavior: contain;
  padding: 18px 20px;
}
.targets {
  justify-content: flex-start;
  flex-wrap: wrap;
  margin-bottom: 16px;
}
button {
  font-size: 14px;
  min-height: 38px;
  padding: 7px 11px;
}
.targets button[aria-pressed="true"] {
  background: #125f50;
  color: white;
}
.columns {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 20px;
}
.columns > section,
.row label,
.effect label {
  min-width: 0;
}
.row label {
  flex: 1;
}
.effect {
  display: grid;
  align-items: end;
  grid-template-columns: minmax(0, 1fr) 20% 22% auto;
  gap: 5px;
  margin: 8px 0;
}
.effect label {
  margin: 0;
}
.effect button {
  padding: 5px;
}
select,
input:not([type="checkbox"]),
textarea {
  width: 100%;
  min-width: 0;
  margin: 4px 0 0;
  display: block;
  padding: 8px;
  font: inherit;
}
label,
summary {
  font-size: 14px;
  display: block;
  margin: 12px 0 8px;
}
summary {
  display: list-item;
  cursor: pointer;
  color: #155952;
}
.check {
  display: flex;
  justify-content: flex-start;
}
.result,
.old,
.new,
.compare,
.caution {
  padding: 12px;
  border-radius: 12px;
}
.result {
  background: #f5f7f6;
}
.old,
.compare {
  background: white;
}
.new {
  background: #e1f1e8;
  border: 1px solid #badcca;
}
.old,
.new,
.compare {
  margin: 8px 0;
}
.caution {
  color: #824315;
  background: #fff0dc;
}
h2,
h3,
h4 {
  margin: 4px 0 10px;
}
h2 {
  font-size: 20px;
}
h3 {
  font-size: 16px;
}
h4 {
  margin-top: 14px;
  font-size: 14px;
}
small {
  display: block;
  color: #526a62;
  line-height: 1.6;
}
p,
pre {
  font: inherit;
  font-size: 14px;
  white-space: pre-wrap;
  line-height: 1.55;
  margin: 7px 0;
  overflow-wrap: anywhere;
}
pre {
  max-height: 180px;
  overflow: auto;
}
strong {
  display: block;
  color: #136351;
  font-size: 20px;
  margin: 8px 0;
}
footer small {
  max-height: 56px;
  overflow: auto;
}
.jump {
  display: none;
}
@media (max-width: 740px) {
  .transfer[open] {
    height: 100dvh;
    max-height: 100dvh;
    width: 100vw;
    max-width: 100vw;
    border-radius: 0;
  }
  .topbar,
  footer,
  .scroll {
    padding: 10px 12px;
  }
  .columns {
    grid-template-columns: 100%;
    gap: 12px;
  }
  button {
    min-height: 41px;
    font-size: 13px;
    padding: 6px 9px;
  }
  .targets {
    gap: 5px;
  }
  .targets button {
    flex: 1 0 22%;
    padding-inline: 3px;
  }
  .jump {
    display: inline-block;
  }
  .result .jump {
    float: right;
    min-height: 32px;
  }
  .effect input,
  .effect select {
    padding: 8px 3px;
  }
}
</style>
