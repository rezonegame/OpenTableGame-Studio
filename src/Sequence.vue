<script setup lang="ts">
import { ref, computed } from "vue";
import type { Draft } from "./model";
import {
  concerns,
  phase,
  resource,
  move,
  scenario,
  simulate,
  stacks,
  sequence,
  effectText,
  type Move,
} from "./engine";
import Survey from "./Survey.vue";
import Qty from "./Qty.vue";
import { output } from "./io";
const props = defineProps<{ d: Draft }>();
const emit = defineEmits<{ go: [number] }>();
const s = computed(() => props.d.sequence),
  c = computed(() => s.value && scenario(props.d, s.value));
const errors = computed(() => (c.value ? concerns(c.value) : []));
const step = ref(0),
  tab = ref(s.value?.run ? 2 : 0),
  seed = ref(s.value?.run?.seed ?? 42);
const stages = computed(() => s.value?.phases ?? []),
  index = computed(() =>
    Math.max(0, Math.min(step.value, stages.value.length - 1)),
  ),
  active = computed(() => stages.value[index.value]);
const piles = computed(() => stacks(props.d));
const run = computed(() => s.value?.run);
const changed = computed(
  () => !!run.value && run.value.key !== JSON.stringify(c.value),
);
const game = computed(() =>
  c.value && run.value && !errors.value.length && !changed.value
    ? simulate(c.value, run.value.seed, run.value.choices)
    : undefined,
);
const status = ref("");
function init(demo: boolean) {
  const n = sequence();
  if (!demo) {
    n.resources = [];
    n.phases = [phase("准备")];
  }
  props.d.sequence = n;
  tab.value = demo ? 0 : 1;
}
function replay(r: { seed: number; choices: number[] }) {
  if (
    run.value?.choices.length &&
    !confirm("使用有阻塞的样本覆盖当前推演步骤？")
  )
    return;
  s.value!.run = { ...r, key: JSON.stringify(c.value) };
  seed.value = r.seed;
  tab.value = 2;
  status.value = "已定位到首次没有合法行动的时刻，可撤回并尝试其他选择。";
}
function start() {
  if (errors.value.length) return;
  if (
    run.value?.choices.length &&
    !confirm("重新初始化推演？将清空当前推演步骤，已归档记录不受影响。")
  )
    return;
  s.value!.run = {
    key: JSON.stringify(c.value),
    seed: seed.value,
    choices: [],
  };
  status.value = "";
  tab.value = 2;
}
function shift(dir: number) {
  const i = index.value;
  stages.value.splice(i + dir, 0, ...stages.value.splice(i, 1));
  step.value = i + dir;
}
function discard(i: number) {
  if (!confirm("移除这一阶段和其中的行动？")) return;
  stages.value.splice(i, 1);
  step.value = Math.max(0, i - 1);
}
function addEffect(m: Move) {
  const v = s.value!.resources.find(
    (r) => !m.effects.some((e) => e.id === r.id),
  );
  if (v) m.effects.push({ id: v.id, delta: 1, min: 0 });
}
function choose(i: number) {
  if (
    !game.value ||
    game.value.invalid ||
    game.value.done ||
    game.value.blocked[i] ||
    run.value!.choices.length >= 4096
  )
    return;
  run.value!.choices.push(i);
  status.value = "";
}
function link() {
  if (!props.d.rules.includes("[[流程]]")) props.d.rules += "\n\n[[流程]]";
  emit("go", 2);
}
const summary = computed(() => {
  const g = game.value;
  return g
    ? [
        "## 机制推演 · " + c.value!.profile + " · 种子 " + run.value!.seed,
        "玩家得分　" +
          g.scores.map((v, i) => "P" + (i + 1) + " " + v).join(" / "),
        g.done
          ? "获胜玩家 " + g.winners.join("、")
          : "第 " + g.round + " 轮中途记录",
        ...g.log,
      ].join("\n\n")
    : "";
});
function archive() {
  props.d.plays.unshift({
    text: summary.value,
    date: Date.now(),
    price: props.d.price,
    configuration: c.value!.profile,
  });
  emit("go", 5);
}
async function report() {
  try {
    if (await output(props.d.title + "-推演", "md", summary.value))
      status.value = "推演记录已导出";
  } catch (e) {
    status.value = String(e);
  }
}
</script>
<template>
  <div class="seq">
    <section v-if="!s" class="studioBox introSeq">
      <small>回合制桌游</small>
      <h2>把一轮游戏拆成可执行的行动</h2>
      <p>
        建立资源和阶段，设置支付、收益与抽牌。每一步都可以撤回，确认流程后再同步到规则书。
      </p>
      <div class="actions">
        <button class="primary" @click="init(true)">试用交易机制</button
        ><button @click="init(false)">从空白编排</button>
      </div>
    </section>
    <template v-else-if="c">
      <div class="context">
        <strong>{{ c.profile }} · {{ c.players }} 人</strong
        ><span>{{ s.phases.length }} 阶段　{{ s.resources.length }} 资源</span
        ><button @click="emit('go', 6)">调整开局</button
        ><button @click="link">
          {{
            d.rules.includes("[[流程]]") ? "查看关联规则" : "关联流程到规则书"
          }}
        </button>
      </div>
      <div class="seg">
        <button
          v-for="(name, i) in [
            '阶段与行动',
            '资源与胜负',
            '回合推演',
            '批量试算',
          ]"
          :key="i"
          :aria-pressed="tab === i"
          @click="tab = i"
        >
          {{ name }}
        </button>
      </div>
      <p v-for="msg in errors" class="warn" :key="msg">{{ msg }}</p>
      <template v-if="tab === 0">
        <div class="track">
          <button
            v-for="(v, i) in stages"
            :key="i"
            :aria-pressed="i === index"
            @click="step = i"
          >
            <small
              >{{ String(i + 1).padStart(2, "0") }}　{{
                v.once ? "一次" : "每人"
              }}</small
            ><b>{{ v.name || "未命名阶段" }}</b
            ><small>{{ v.moves.length }} 项行动</small>
          </button>
          <button
            :disabled="stages.length >= 32"
            @click="step = stages.push(phase()) - 1"
          >
            ＋ 阶段
          </button>
        </div>
        <template v-if="active">
          <div class="bar">
            <input aria-label="阶段名称" v-model="active.name" /><label
              ><input type="checkbox" v-model="active.once" />仅起始玩家</label
            >
            <button :disabled="!index" @click="shift(-1)">前移</button
            ><button :disabled="index === stages.length - 1" @click="shift(1)">
              后移
            </button>
            <button @click="discard(index)">删除阶段</button>
          </div>
          <section class="studioBox" v-for="(m, i) in active.moves" :key="i">
            <div class="bar">
              <input aria-label="行动名称" v-model="m.name" /><span>{{
                effectText(c, c.phases[index].moves[i])
              }}</span
              ><button @click="active.moves.splice(i, 1)">移除行动</button>
            </div>
            <div v-for="(e, j) in m.effects" class="bar effect" :key="j">
              <label
                >资源<select aria-label="作用资源" v-model="e.id">
                  <option v-for="v in s.resources" :key="v.id" :value="v.id">
                    {{ v.name }}
                  </option>
                </select></label
              >
              <Qty v-model="e.min">持有至少</Qty
              ><Qty v-if="!e.price" :min="-9999" v-model="e.delta">变化量</Qty>
              <label
                ><input type="checkbox" v-model="e.price" />支付共享价格</label
              ><button aria-label="移除效果" @click="m.effects.splice(j, 1)">
                ×
              </button>
            </div>
            <div class="bar">
              <button
                :disabled="m.effects.length >= s.resources.length"
                @click="addEffect(m)"
              >
                ＋ 资源效果</button
              ><button v-if="!s.resources.length" @click="tab = 1">
                先定义资源
              </button>
              <select v-model="m.draw" aria-label="行动抽牌">
                <option value="">不抽牌</option>
                <option v-if="m.draw && !piles.has(m.draw)" :value="m.draw">
                  缺失 · {{ m.draw }}
                </option>
                <option v-for="name in piles.keys()" :key="name" :value="name">
                  抽取 · {{ name }}
                </option></select
              ><Qty v-if="m.draw" :min="1" :max="20" v-model="m.amount"
                >张数</Qty
              ><button v-if="!piles.size" @click="emit('go', 1)">
                设计卡牌
              </button>
            </div>
          </section>
          <button
            @click="active.moves.push(move())"
            :disabled="active.moves.length >= 32"
          >
            ＋ 行动
          </button>
        </template>
      </template>
      <template v-else-if="tab === 1">
        <div class="studioBox">
          <div class="bar">
            <Qty v-model="s.rounds" :min="1" :max="99">总轮数</Qty
            ><Qty v-model="s.goal">提前获胜分数 · 0 关闭</Qty
            ><label
              ><input type="checkbox" v-model="s.rotate" />轮换起始玩家</label
            >
          </div>
          <p>
            每轮按阶段顺序进行。每个行动机会可选一项行动或跳过。达到目标分或完成末轮后结算，最高分获胜，同分共享。
          </p>
        </div>
        <section class="studioBox" v-for="(r, i) in s.resources" :key="r.id">
          <div class="bar">
            <input aria-label="资源名称" v-model="r.name" /><label
              ><input type="checkbox" v-model="r.shared" />全桌共享</label
            ><label
              ><input type="checkbox" v-model="r.coins" />跟随起始金币</label
            >
            <button
              :disabled="
                stages.some((p) =>
                  p.moves.some((m) => m.effects.some((e) => e.id === r.id)),
                )
              "
              title="已被行动引用的资源需先移除对应效果"
              @click="s.resources.splice(i, 1)"
            >
              删除资源
            </button>
          </div>
          <div class="bar">
            <Qty v-if="!r.coins" v-model="r.start">初始数量</Qty
            ><span v-else>初始 {{ c.resources[i].start }}</span
            ><Qty v-model="r.limit">上限 · 0 不限</Qty
            ><Qty :min="-999" :max="999" v-model="r.weight">每单位得分</Qty>
          </div>
        </section>
        <button
          @click="s.resources.push(resource())"
          :disabled="s.resources.length >= 32"
        >
          ＋ 资源
        </button>
      </template>
      <Survey
        v-else-if="tab === 3"
        :d="d"
        :c="c"
        :invalid="!!errors.length"
        @replay="replay"
      />
      <template v-else>
        <div class="bar seedBar">
          <Qty v-model="seed" :min="1" :max="999999">下局随机种子</Qty>
          <button class="primary" :disabled="!!errors.length" @click="start">
            {{ run ? "重新推演" : "开始推演" }}</button
          ><small>同种子与相同行动可复现抽牌顺序</small>
        </div>
        <p class="warn" v-if="changed">
          方案或牌堆发生变化，已暂停。恢复原参数可继续，也可以重新推演。
        </p>
        <p class="warn" v-if="game?.invalid">推演步骤不匹配，请重新推演。</p>
        <template v-if="game && !game.invalid && run">
          <div class="round">
            <small
              >第 {{ game.round }} / {{ s.rounds }} 轮　·　{{
                run.choices.length
              }}
              步　·　种子 {{ run.seed }}</small
            >
            <h2>
              {{
                game.done
                  ? "推演结束 · 获胜玩家 " + game.winners.join("、")
                  : stages[game.phaseIndex].name + "　玩家 " + (game.actor + 1)
              }}
            </h2>
            <div v-if="!game.done" class="bar">
              <button
                v-for="(m, i) in c.phases[game.phaseIndex].moves"
                :key="i"
                :disabled="!!game.blocked[i] || run.choices.length >= 4096"
                @click="choose(i)"
              >
                <b>{{ m.name }}</b
                ><small>{{
                  game.blocked[i] || effectText(c, m)
                }}</small></button
              ><button
                @click="choose(-1)"
                :disabled="run.choices.length >= 4096"
              >
                跳过
              </button>
            </div>
          </div>
          <p v-if="run.choices.length >= 4096" class="warn">
            已达 4096 步，请先归档。
          </p>
          <div class="matrix">
            <table>
              <thead>
                <tr>
                  <th>玩家</th>
                  <th v-for="v in s.resources" :key="v.id">
                    {{ v.name }}{{ v.shared ? " · 共享" : "" }}
                  </th>
                  <th>得分</th>
                </tr>
              </thead>
              <tbody>
                <tr
                  v-for="(score, i) in game.scores"
                  :key="i"
                  :class="{ acting: i === game.actor && !game.done }"
                >
                  <td>玩家 {{ i + 1 }}</td>
                  <td v-for="(v, j) in s.resources" :key="v.id">
                    {{ game.slots[j][v.shared ? 0 : i] }}
                  </td>
                  <td>
                    <b>{{ score }}</b>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
          <div class="bar">
            <span v-for="p in game.piles" :key="p.name"
              >{{ p.name }} · 剩 {{ p.left }} 张</span
            ><button
              :disabled="!run.choices.length"
              @click="
                run.choices.pop();
                status = '';
              "
            >
              撤回一步</button
            ><button @click="archive">归档到试玩</button
            ><button @click="report">导出推演记录</button>
          </div>
          <p role="status">{{ status }}</p>
          <p
            v-for="(v, i) in game.log.slice(-30).reverse()"
            :key="i"
            class="log"
          >
            {{ v }}
          </p>
        </template>
      </template>
      <div class="end" v-if="tab < 2">
        <button class="primary" @click="tab = 2">进入推演 →</button>
      </div>
    </template>
  </div>
</template>
<style scoped>
.seq {
  font-size: 14px;
  line-height: 1.55;
}
.introSeq {
  padding: clamp(20px, 5vw, 60px);
  background: linear-gradient(120deg, #fff, #e6f3ee);
}
.bar,
.context,
.track,
.end {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  margin: 10px 0;
}
.context {
  margin: 0 0 14px;
  color: #507069;
}
.bar span,
.context span {
  flex: 1;
  color: #57726e;
  min-width: 100px;
  overflow-wrap: anywhere;
}
.bar :is(input:not([type="checkbox"]), select) {
  max-width: 148px;
  display: block;
}
.bar label :is(input[type="number"], select) {
  width: 104px;
  margin-top: 3px;
}
.bar label {
  margin: 0;
  font-size: 12px;
}
.effect {
  padding: 9px 10px;
  background: #f2f6f4;
  border-radius: 8px;
  align-items: end;
}
.track {
  align-items: stretch;
  margin: 16px 0;
}
.track button {
  flex: 1;
  min-width: 110px;
  text-align: left;
  padding: 10px 12px;
  max-width: 240px;
  overflow-wrap: anywhere;
}
.track button[aria-pressed="true"] {
  box-shadow: inset 0 3px #197b61;
  background: #e6f5ee;
  border-color: #70b69e;
}
.track b,
.track small,
.round small {
  display: block;
}
.track b {
  margin: 4px 0;
  font-size: 16px;
}
.warn {
  color: #854014;
  background: #fff0d9;
  padding: 8px 12px;
  border-radius: 8px;
}
.end {
  justify-content: flex-end;
}
.round {
  background: #123f3d;
  color: #fff;
  border-radius: 14px;
  padding: 18px 20px;
  margin: 16px 0;
}
.round h2 {
  margin: 3px 0 14px;
  color: white;
}
.round button {
  text-align: left;
  background: #fff;
  color: #13433d;
}
.round button:disabled {
  opacity: 0.75;
}
.round small {
  color: #b9dfca;
}
.round button small {
  color: #486d64;
  margin-top: 4px;
}
.matrix {
  overflow: auto;
}
.matrix table {
  width: 100%;
  border-collapse: collapse;
  white-space: nowrap;
  background: white;
}
.matrix :is(td, th) {
  padding: 9px 12px;
  border-bottom: 1px solid #dfe7e4;
  text-align: right;
}
.matrix tr > :first-child {
  text-align: left;
}
.acting {
  background: #e2f3eb;
  color: #155747;
}
.log {
  margin: 0;
  padding: 8px;
  border-bottom: 1px solid #d9e6df;
}
@media (max-height: 660px) {
  .seq .context {
    margin: 0 0 6px;
  }
  .seq .round {
    margin: 6px 0;
    padding: 8px 12px;
  }
  .seq .round h2 {
    font-size: 17px;
    margin: 0;
  }
  .seq .bar {
    margin: 4px 0;
  }
  .seq .matrix :is(td, th) {
    padding: 4px 9px;
  }
  .seq .seedBar small {
    display: none;
  }
  .seq .seedBar label input {
    display: inline;
    width: 64px;
    margin: 0 6px;
  }
}
</style>
