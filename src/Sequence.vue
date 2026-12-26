<script setup lang="ts">
import Routes from "./Routes.vue";
import { ruleCopy, ruleTargets, rulePatch } from "./handoff";
import { ref, computed, watch, nextTick, onBeforeUnmount, defineAsyncComponent } from "vue";
import { editorContext } from "./editorContext";
import { resolved, type Draft } from "./model";
import {
  concerns, instructions,
  bidText,
  floorText,
  settlement,
  phase,
  resource,
  move,
  scenario,
  simulate,
  stacks,
  sequence,
  effectText,
  type Move,
  type Trace,
} from "./engine";
import Survey from "./Survey.vue";
import OpeningHand from "./OpeningHand.vue";
import Qty from "./Qty.vue";
import { output } from "./io";
const props = defineProps<{
  d: Draft;
  destination?: {anchor:string};
  target?: { stage: number; action: number };
}>();
const Arena=defineAsyncComponent(()=>import("./Arena.vue"));
const seat=ref(0);
const Replay=defineAsyncComponent(()=>import("./Replay.vue"));
const inspector=ref<"review"|"check">();
const emit = defineEmits<{ strategy:[seat:number,collect:boolean]; assets:[origin?:string];experiment:[stage:number,action:number];transfer:[string,string];section:[number]; compare:[]; go: [number]; checkpoint: []; writeRules: [number] }>();
const s = computed(() => props.d.sequence),
  c = computed(() => s.value && scenario(props.d, s.value));
const errors = computed(() => (c.value ? concerns(c.value) : []));
const previous = props.target ? undefined : editorContext(props.d).sequence;
const step = ref(props.target?.stage ?? previous?.stage ?? 0),
  tab = ref(previous?.tab ?? (!props.target && s.value?.run ? 2 : 0)),
  seed = ref(s.value?.run?.seed ?? 42);
const stages = computed(() => s.value?.phases ?? []),
  index = computed(() =>
    Math.max(0, Math.min(step.value, stages.value.length - 1)),
  ),
  active = computed(() => stages.value[index.value]);
const editIndex = ref(props.target?.action ??
  Math.min(previous?.action ?? 0, Math.max(0, (active.value?.moves.length ?? 0) - 1))),
  expandAll = ref(previous?.expand ?? false);
watch(index, () => {
  editIndex.value = 0;
  expandAll.value = false;
},{flush:"sync"});
const pendingGuide=ref("");
watch(()=>[props.destination,props.target] as const,([dest,t])=>{
 pendingGuide.value=dest?.anchor??"";
 if(t){step.value=t.stage;editIndex.value=t.action;tab.value=0;locate("action"+t.action)}
 else if(dest) route();
},{immediate:true});
function locate(key:string){
 nextTick(()=>{
  const node=document.querySelector<HTMLElement>('.seq [data-jump="'+key+'"]');
  node?.focus({preventScroll:true});node?.scrollIntoView({block:"center"});
 });
}
function locateBehavior(origin:string){
 const [stage,action]=origin.split(":").map(Number);
 if(!Number.isInteger(stage) || !stages.value[stage])return;
 step.value=stage;
 tab.value=0;
 pendingGuide.value="";
 const hasMove=Number.isInteger(action)&&stages.value[stage].moves[action];
 editIndex.value=hasMove?action:0;
 locate(hasMove?"action"+action:"moves");
}
defineExpose({locateBehavior});
function assets(){
 const stage=tab.value===2 && game.value?game.value.phaseIndex:index.value;
 emit("assets",stages.value[stage]?stage+":"+(stage===index.value?editIndex.value:0):undefined);
}
function route(){
 const key=pendingGuide.value;
 if(!s.value || !key)return;
 if(key==="arena" || key.startsWith("arena:")){
   seat.value=Number(key.split(":")[1])||0;
   tab.value=4;
   locate("play");
   return;
 }
 tab.value=key==="moves"?0:key==="play"?2:1;
 locate(key==="discard"&&!c.value?.piles.length?"hand":key);
}
const compactMoves = computed(
  () => !!active.value && active.value.moves.length >= 4 && !expandAll.value,
);
watch(tab,value=>emit("section",value),{immediate:true});
const piles = computed(() => stacks(props.d));
const run = computed(() => s.value?.run);
const changed = computed(
  () => !!run.value && run.value.key !== JSON.stringify(c.value),
);
const changeSummary=computed(()=>{
 if(!changed.value||!run.value||!c.value)return "";
 try{
  const old=JSON.parse(run.value.key), now=c.value;
  const names=(x:typeof now)=>x.phases.flatMap(p=>p.moves.map(m=>m.name));
  const before=new Set(names(old)), added=names(now).filter(n=>!before.has(n));
  if(added.length)return "新增行动「"+added.join("、")+"」。";
  if(JSON.stringify(old.phases)!==JSON.stringify(now.phases))return "阶段或行动条件已调整。";
  if(JSON.stringify(old.piles)!==JSON.stringify(now.piles))return "牌堆组成已调整。";
 }catch{}
 return "规则、开局或牌堆发生变化。";
});
const game = computed(() =>
  c.value && run.value && !errors.value.length && !changed.value
    ? simulate(
        c.value,
        run.value.seed,
        run.value.choices,
        undefined,
        run.value.bonus,
      )
    : undefined,
);
const status = ref("");
const reveal = ref(false);
watch(
  [game, tab],
  () => {
    reveal.value = false;
  },
  { flush: "sync" },
);
const handCards = computed(
  () => c.value?.piles.find((p) => p.name === c.value?.hand?.pile)?.cards ?? [],
);
function resume(t: Trace) {
  s.value!.run = t;
  seed.value = t.seed;
  bonus.value = [];
  handoff.value = false;
  status.value = "";
}
const personal = computed(
  () => s.value?.resources.filter((v) => !v.shared) ?? [],
);
const shared = computed(() => s.value?.resources.filter((v) => v.shared) ?? []);
const available = computed(
  () =>
    c.value?.piles.flatMap((p) =>
      p.cards.map((card) => ({
        id: card.id,
        title: p.name + " · " + card.name,
      })),
    ) ?? [],
);
function recyclePile(name: string) {
  const seq = s.value!;
  if (seq.recycle?.includes(name))
    seq.recycle = seq.recycle.filter((n) => n !== name);
  else if ((seq.recycle?.length ?? 0) < 128) (seq.recycle ??= []).push(name);
}
const bidPhase = computed(() =>
  game.value && !game.value.done
    ? c.value?.phases[game.value.phaseIndex]?.bid
    : undefined,
);
const handoff = ref(previous?.handoff ?? false);
onBeforeUnmount(() => {
  editorContext(props.d).sequence = {
    stage: index.value, action: editIndex.value, tab: tab.value,
    expand: expandAll.value, handoff: handoff.value,
  };
});
const bonus = ref<number[]>([]);
function addBid() {
  const p = phase("暗标");
  p.bid = {
    pay: personal.value[0].id,
    reward: personal.value.at(-1)!.id,
    amount: 1,
    max: 2,
    lower: true,
  };
  step.value = stages.value.push(p) - 1;
}
function duplicate(m: Move) {
  const copy: Move = JSON.parse(JSON.stringify(m));
  copy.name += " · 副本";
  editIndex.value = active.value.moves.push(copy) - 1;
}
function undo() {
  const r = run.value!;
  if (r.bonus) delete r.bonus;
  else r.choices.pop();
  status.value = "";
  handoff.value = false;
  bonus.value = [];
}
function continueFrom(name:string){
  inspector.value=undefined;
  bonus.value=[];
  handoff.value=!!game.value?.submitted;
  status.value="已保留「"+name+"」。可在推演分支中找回，或撤销本次操作。";
}
function inspectAction(i:number) {
  inspector.value=undefined;
  emit("checkpoint");
  choose(i);
  emit("checkpoint");
}
function confirmScore() {
  if (!game.value?.pending) return;
  run.value!.bonus = game.value.scores.map((_, i) => bonus.value[i] ?? 0);
  bonus.value = [];
}

function init(demo: boolean) {
  const n = sequence();
  if (!demo) {
    n.resources = [];
    n.phases = [phase("准备")];
  }
  props.d.sequence = n;
  tab.value = demo ? 0 : 1;
  route();
}
function replay(r: { seed: number; choices: number[] }) {
  if (
    run.value?.choices.length &&
    !confirm("使用选中的试算样本覆盖当前推演步骤？")
  )
    return;
  s.value!.run = { ...r, key: JSON.stringify(c.value) };
  seed.value = r.seed;
  tab.value = 2;
  status.value = "已载入试算样本，可撤回并尝试其他选择。";
  handoff.value = false;
  bonus.value = [];
}
function start() {
  if (errors.value.length) return;
  if (
    run.value?.choices.length &&
    !confirm("重新初始化推演？将清空当前推演步骤，已归档记录不受影响。")
  )
    return;
  handoff.value = false;
  bonus.value = [];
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
  if (i < 0 && (bidPhase.value || stages.value[game.value.phaseIndex].required))
    return;
  const bidding = !!bidPhase.value;
  run.value!.choices.push(i);
  handoff.value = bidding && !!game.value?.submitted;
  if (bidding && document.activeElement instanceof HTMLElement)
    document.activeElement.blur();
  status.value = "";
}
const rulesDialog = ref<HTMLDialogElement>();
const copyPreview = ref("");
const live=ref(false);
const linkedIndex=computed(()=>{
  const d=props.d;
  if(d.rules.includes("[[流程]]"))return -1;
  const index=d.chapters?.findIndex(ch=>ch.body.includes("[[流程]]") && (!ch.players||ch.players===c.value?.players));
  return index!==undefined && index>=0 ? index : undefined;
});
const block=computed(()=>live.value?"[[流程]]":copyPreview.value);
const destinations = computed(() =>
  copyPreview.value ? ruleTargets(props.d, block.value) : [],
);
function previewRules(asLink=false) {
  if (!c.value || errors.value.length) return;
  live.value=asLink;
  copyPreview.value = asLink ? instructions(c.value) : ruleCopy(props.d, c.value);
  rulesDialog.value?.showModal();
}
function writeRules(index: number) {
  if (!rulesDialog.value?.open || !c.value || errors.value.length) return;
  const patch = rulePatch(props.d, index, block.value);
  if (!patch) return;
  emit("checkpoint");
  Object.assign(props.d, patch);
  rulesDialog.value.close();
  emit("writeRules", index);
  emit("checkpoint");
}
function link() {
  if(linkedIndex.value!==undefined)emit("writeRules",linkedIndex.value);
  else previewRules(true);
}
const summary = computed(() => {
  const g = game.value;
  return g
    ? [
        "## 机制推演 · " + c.value!.profile + " · 种子 " + run.value!.seed,
        (g.pending ? "基础分　" : "玩家得分　") +
          g.scores.map((v, i) => "P" + (i + 1) + " " + v).join(" / "),
        g.done ? g.verdict : "第 " + g.round + " 轮中途记录",
        ...g.log,
      ].join("\n\n")
    : "";
});
function archive() {
  props.d.plays.unshift({
    id:crypto.randomUUID(),goalId:props.d.goalId,goalTitle:props.d.goals?.find(g=>g.id===props.d.goalId)?.title,
    text: summary.value, source:"simulation",tag:"机制推演",round:game.value?.round,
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
      <small>回合制桌游</small><p v-if="pendingGuide" class="waypoint">先选「从空白编排」或试用示例，随后将带你到所选设置。</p>
      <h2>把一轮游戏拆成可执行的行动</h2>
      <p>
        建立资源和阶段，设置支付、收益与抽牌。每一步都可以撤回，确认流程后再同步到规则书。
      </p>
      <div class="actions">
        <button data-studio="试用交易机制" class="primary" @click="init(true)">试用交易机制</button
        ><button data-studio="从空白编排" @click="init(false)">从空白编排</button>
        <button @click="assets">行为资产</button>
      </div>
    </section>
    <template v-else-if="c">
      <div v-if="tab!==4" class="context">
        <div class="mechanismSummary">
          <strong>{{ c.players }} 人 · {{ s.rounds }} 轮</strong>
          <span>{{ s.phases.length }} 阶段 · {{ s.resources.length }} 资源</span>
          <span v-if="c.hand">{{c.hand.pile}} · 每人 {{c.hand.start}} 张</span>
        </div>
        <button data-studio="行为资产" @click="assets">行为资产</button>
        <button @click="emit('go', 6)">调整开局</button
        ><button data-studio="对照开局方案" v-if="d.setup" @click="emit('compare')">对照开局方案</button><button :disabled="linkedIndex===undefined && !!errors.length" @click="link">
          {{
            linkedIndex!==undefined ? "查看关联规则" : "关联流程到规则书"
          }}
        </button>
        <button data-studio="写入规则" :disabled="!!errors.length" @click="previewRules()">
          写入规则
        </button>
      </div>
      <small v-if="tab!==4" class="ruleHint">关联流程会随机制更新，写入规则会保留当前文字。两种方式都能先预览再选择章节。</small>
      <dialog ref="rulesDialog" class="copyDialog" aria-label="写入规则" @close="copyPreview = ''">
        <div class="actions copyHeading">
          <h2>{{live?"关联流程":"写入规则"}}</h2>
          <button autofocus @click="rulesDialog?.close()">取消</button>
        </div>
        <p v-if="live">在所选章节末尾插入 [[流程]]。阅读和导出时按当前方案与机制实时生成。</p>
        <p v-else>在所选章节末尾追加可编辑的文字副本。修改机制不会改变这段文字。</p>
        <div tabindex="0" class="copyText">{{ copyPreview }}</div>
        <h3>追加到</h3>
        <div class="actions">
          <button v-for="target in destinations" :key="target.index"
            :disabled="!!target.reason" @click="writeRules(target.index)">
            {{ target.name }}{{ target.reason ? " · " + target.reason : "" }}
          </button>
        </div>
      </dialog>
      <div class="seg" data-jump="play" tabindex="-1">
        <button
          v-for="(name, i) in [
            '阶段与行动',
            '资源与胜负',
            '回合推演',
            '批量试算',
            '自动试玩',
          ]"
          :key="i"
          :data-guide="i===2?'simulation':undefined"
          :data-studio="name" :aria-pressed="tab === i"
          @click="tab = i; pendingGuide=''"
        >
          {{ name }}
        </button>
        <b v-if="tab===2 && game && !game.done" class="turnBadge">第 {{game.round}} 轮 · 玩家 {{game.actor+1}} · {{stages[game.phaseIndex].name}}</b>
      </div>
      <p v-for="msg in errors" class="warn" :key="msg">{{ msg }}
        <button v-if="msg.includes('手牌')" @click="tab=1;locate('hand')">检查起手分配</button>
      </p>
      <template v-if="tab === 0">
        <div class="track" tabindex="-1" data-jump="moves">
          <button
            v-for="(v, i) in stages"
            :key="i"
            :aria-pressed="i === index"
            @click="step = i"
          >
            <small
              >{{ String(i + 1).padStart(2, "0") }}　{{
                v.bid ? "暗标" : v.once ? "一次" : "每人"
              }}</small
            ><b>{{ v.name || "未命名阶段" }}</b
            ><small>{{
              v.bid
                ? "同时揭示"
                : v.moves.length + " 项行动" + (v.required ? " · 必选" : "")
            }}</small>
          </button>
          <button
            :disabled="stages.length >= 32"
            @click="step = stages.push(phase()) - 1"
          >
            ＋ 阶段
          </button>
          <button
            :disabled="stages.length >= 32 || personal.length < 2"
            title="需要两种个人资源"
            aria-label="＋ 暗标"
            @click="addBid"
          >
            ＋ 暗标<small>{{
              personal.length < 2 ? "需两种个人资源" : "同时揭示"
            }}</small>
          </button>
        </div>
        <template v-if="active">
          <details class="plainHelp">
            <summary>阶段、行动和变化量怎么填？</summary>
            <p>例如「采购」是阶段，「买木材」是行动。给行动添加两个效果，金币的变化量填 -2，木材填 1，就表示花 2 金币买 1 木材。</p>
            <p>「持有至少」是执行前必须满足的数量。勾选「仅起始玩家」，该阶段就只由起始玩家执行。勾选「必须执行」后，如果没有一个行动可选，推演会停在这里。</p>
          </details>
          <div class="bar">
            <input aria-label="阶段名称" v-model="active.name" /><label
              v-if="!active.bid"
              ><input type="checkbox" v-model="active.once" />仅起始玩家</label
            >
            <label v-if="!active.bid"
              ><input
                type="checkbox"
                v-model="active.required"
              />必须执行</label
            >
            <button :disabled="!index" @click="shift(-1)">前移</button
            ><button :disabled="index === stages.length - 1" @click="shift(1)">
              后移
            </button>
            <button @click="discard(index)">删除阶段</button>
          </div>
          <section v-if="active.bid" class="studioBox">
            <h3>暗标结算</h3>
            <div class="bar">
              <label
                >支付资源<select v-model="active.bid.pay">
                  <option v-for="r in personal" :key="r.id" :value="r.id">
                    {{ r.name }}
                  </option>
                </select></label
              >
              <Qty v-model="active.bid.max" :min="1" :max="20">最高出价</Qty>
              <label
                >奖励资源<select v-model="active.bid.reward">
                  <option v-for="r in personal" :key="r.id" :value="r.id">
                    {{ r.name }}
                  </option>
                </select></label
              >
              <Qty v-model="active.bid.amount" :min="1" :max="999"
                >奖励数量</Qty
              >
              <label
                ><input
                  type="checkbox"
                  v-model="active.bid.lower"
                />同价时奖励资源较少者优先</label
              >
            </div>
            <p>{{ bidText(c, active.bid) }}</p>
          </section>
          <div class="movePicker" v-if="active.moves.length >= 4">
            <button
              v-for="(m, i) in active.moves"
              :key="i"
              :aria-pressed="compactMoves && i === editIndex"
              @click="
                editIndex = i;
                expandAll = false;
              "
            >
              {{ i + 1 }} · {{ m.name }}
            </button>
            <button @click="expandAll = !expandAll">
              {{ expandAll ? "单项编辑" : "展开全部" }}
            </button>
          </div>
          <section
            class="studioBox actionEdit"
            v-for="(m, i) in active.moves"
            @focusin="editIndex=i"
            :key="i"
            v-show="!compactMoves || i === editIndex"
          >
            <div class="bar">
              <input :data-jump="'action'+i" aria-label="行动名称" v-model="m.name" /><span>{{
                effectText(c, c.phases[index].moves[i])
              }}</span
              ><button @click="emit('experiment',index,i)">单独验证</button>
              <button @click="emit('transfer',m.name,effectText(c,c.phases[index].moves[i]))">转化行动</button><button
                :disabled="active.moves.length >= 32"
                @click="duplicate(m)"
              >
                复制行动</button
              ><button
                @click="
                  active.moves.splice(i, 1);
                  editIndex = Math.max(0, i - 1);
                "
              >
                移除行动
              </button>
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
              <select
                v-if="c.hand || m.play"
                aria-label="行动出牌"
                :value="m.play || ''"
                @change="
                  m.play =
                    ($event.target as HTMLSelectElement).value || undefined
                "
              >
                <option value="">无需出牌</option>
                <option
                  v-if="m.play && !handCards.some((v) => v.id === m.play)"
                  :value="m.play"
                >
                  缺失手牌
                </option>
                <option v-for="v in handCards" :key="v.id" :value="v.id">
                  打出 · {{ v.name }}
                </option>
              </select>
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
            v-if="!active.bid"
            @click="editIndex = active.moves.push(move()) - 1"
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
              ><input type="checkbox" data-jump="rotate" v-model="s.rotate" />轮换起始玩家</label
            >
          </div>
          <OpeningHand :d="d" @cards="emit('go',1)" />
          <button v-if="pendingGuide==='discard'&&c.piles.length" @click="locate('discard')">前往抽牌与弃牌 ↓</button>
          <p v-if="c.hand">
            在「阶段与行动」里指定出牌和补牌。此堆的效果在打出时执行。洗回仅限弃牌。
          </p>
          <h3 data-jump="loss" tabindex="-1">结算顺序</h3><p v-if="!shared.length">设置共同失败前，请在下方添加资源并勾选共享。</p>
          <div v-for="(f, i) in s.floors" :key="i" class="bar effect">
            <label
              >共同失败资源<select v-model="f.id">
                <option v-for="r in shared" :key="r.id" :value="r.id">
                  {{ r.name }}
                </option>
              </select></label
            >
            <Qty v-model="f.min" :min="1">低于</Qty>
            <label
              ><input
                type="checkbox"
                v-model="f.immediate"
              />开局及行动后立即检查</label
            >
            <span>{{ floorText(c, f) }}</span
            ><button @click="s.floors!.splice(i, 1)">移除条件</button>
          </div>
          <button
            :disabled="!shared.length || (s.floors?.length ?? 0) >= 16"
            @click="
              (s.floors ??= []).push({
                id: shared[0].id,
                min: 1,
                immediate: false,
              })
            "
          >
            ＋ 共同失败条件
          </button>
          <small v-if="!shared.length"> 先创建全桌共享资源</small>
          <label class="review"
            >终局人工裁定<input
              v-model="s.review"
              maxlength="500"
              placeholder="留空自动计分，例如每份达成的密约加 3 分"
          /></label>
          <p class="ruling">{{ settlement(c) }}</p>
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
                s.triggers?.some((t) => t.id === r.id) ||
                s.floors?.some((f) => f.id === r.id) ||
                stages.some(
                  (p) => p.bid?.pay === r.id || p.bid?.reward === r.id,
                ) ||
                stages.some((p) =>
                  p.moves.some((m) => m.effects.some((e) => e.id === r.id)),
                )
              "
              title="请先移除关联的行动、暗标或失败条件"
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
        <section
          class="studioBox"
          v-if="c.piles.length || s.triggers?.length || s.recycle?.length"
        >
          <h3 data-jump="discard" tabindex="-1">抽牌与弃牌</h3>
          <p>
            公开牌抽到时触发，手牌打出时触发。按列表顺序结算，个人资源作用于行动玩家，超出上下限时取边界值。
          </p>
          <div class="bar">
            <label
              v-for="name in new Set([
                ...c.piles.map((p) => p.name),
                ...(s.recycle ?? []),
              ])"
              :key="name"
            >
              <input
                type="checkbox"
                :checked="s.recycle?.includes(name)"
                @change="recyclePile(name)"
              />{{ name }} 抽空后洗回</label
            >
          </div>
          <div class="bar effect" v-for="(t, i) in s.triggers" :key="i">
            <label
              >抽到<select v-model="t.card">
                <option v-for="v in available" :key="v.id" :value="v.id">
                  {{ v.title }}
                </option>
              </select></label
            >
            <label
              >触发资源<select v-model="t.id">
                <option v-for="v in s.resources" :key="v.id" :value="v.id">
                  {{ v.name }}
                </option>
              </select></label
            >
            <Qty v-model="t.delta" :min="-9999">触发增减</Qty>
            <button @click="s.triggers!.splice(i, 1)">移除触发</button>
          </div>
          <button
            :disabled="
              !available.length ||
              !s.resources.length ||
              (s.triggers?.length ?? 0) >= 128
            "
            @click="
              (s.triggers ??= []).push({
                card: available[0].id,
                id: s.resources[0].id,
                delta: 1,
              })
            "
          >
            ＋ 抽牌触发
          </button>
        </section>
      </template>
      <Arena v-else-if="tab===4" :d="d" :c="c" :seat="seat" :key="d.id"
        @strategy="(i,collect)=>emit('strategy',i,collect)" @checkpoint="emit('checkpoint')" @go="emit('go',$event)" />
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
            {{ run ? "重新推演" : "开始推演" }}</button>
          <button v-if="game && !game.invalid && (!game.done || game.stalled) && !(bidPhase && handoff)" @click="inspector='check'">行动验证</button>
          <button v-if="run" @click="inspector='review'">局内回放</button>
          <small>种子是洗牌用的编号。保持编号、配置和行动相同，就能重现抽牌顺序。</small>
        </div>
        <Replay v-if="run && inspector" :d="d" :s="s" :c="c" :initial="inspector"
          @checkpoint="emit('checkpoint')" @fork="continueFrom" @act="inspectAction" @close="inspector=undefined" />
        <p v-if="status" role="status" class="ruling">{{status}}</p>
        <p class="warn" v-if="changed">
          {{changeSummary}}旧推演已暂停。可以打开「局内回放」查看旧规则下的过程，恢复原参数可继续，也可以重新推演。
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
                  ? game.pending
                    ? "仅基础分，待人工裁定"
                    : game.stalled
                      ? "推演暂停 · 强制行动阻塞"
                      : "推演结束 · " + game.verdict
                  : stages[game.phaseIndex].name + "　玩家 " + (game.actor + 1)
              }}
            </h2>
            <div v-if="!game.done" class="turnStats">
              <span v-for="(r, i) in c.resources" :key="r.id"
                >{{ r.shared ? "全桌 · " : "" }}{{ r.name }}
                <b>{{ game.slots[i][r.shared ? 0 : game.actor] }}</b></span
              >
            </div>
            <p v-if="game.pending">{{ c.review }}</p>
            <p v-if="game.stalled">
              {{ game.stalled }} · {{ game.blocked.join(" / ") }}
            </p>
            <div v-if="c.hand && !game.done && !bidPhase" class="private">
              <button @click="reveal = !reveal" :aria-pressed="reveal">
                {{
                  reveal ? "收起手牌" : "玩家 " + (game.actor + 1) + " 查看手牌"
                }}
              </button>
              <small
                >当前 {{ game.hands[game.actor].length }} /
                {{ c.hand.limit }} 张 · 交接设备前收起，行动后自动隐藏</small
              >
              <div v-if="reveal" class="hand">
                <article v-for="(id, i) in game.hands[game.actor]" :key="i">
                  <b>{{ handCards.find((v) => v.id === id)?.name }}</b>
                  <div>
                    {{ resolved(d, d.items.find((v) => v.id === id)!) }}
                  </div>
                </article>
              </div>
            </div>
            <p v-if="bidPhase">
              已提交 {{ game.submitted }} / {{ c.players }} ·
              传递设备，最后一人提交时揭示。草稿会保存出价。
            </p>
            <button v-if="bidPhase && handoff" @click="handoff = false">
              玩家 {{ game.actor + 1 }} 开始出价
            </button>
            <div
              v-else-if="
                !game.done &&
                (!c.hand ||
                  bidPhase ||
                  reveal ||
                  !c.phases[game.phaseIndex].moves.some(
                    (m) => m.play || m.draw === s?.hand?.pile,
                  ))
              "
              class="bar"
            >
              <button
                data-guide="move"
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
                v-if="!bidPhase && !stages[game.phaseIndex].required"
                @click="choose(-1)"
                :disabled="run.choices.length >= 4096"
              >
                跳过
              </button>
            </div>
          </div>
          <div class="bar studioBox" v-if="game.pending">
            <Qty
              v-for="(_, i) in game.scores"
              :key="i"
              :model-value="bonus[i] ?? 0"
              :min="-9999"
              @update:model-value="bonus[i] = $event"
              >玩家 {{ i + 1 }} 加减分</Qty
            >
            <button class="primary" @click="confirmScore">确认裁定</button>
          </div>
          <div class="ruling" v-if="game.log.length">{{ game.log.at(-1) }}</div>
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
                  <th>{{ game.pending ? "基础分" : "得分" }}</th>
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
              >{{ p.name }} · 剩 {{ p.left }} 张 · 弃 {{ p.discarded }} 张</span
            ><button :disabled="!run.choices.length" @click="undo">
              {{ run.bonus ? "撤回裁定" : "撤回一步" }}</button
            ><button @click="archive">归档到试玩</button
            ><button @click="report">导出推演记录</button>
          </div>
          <Routes
            :s="s"
            :c="c"
            :run="run"
            :scores="game.scores"
            @resume="resume"
          />
          <details v-if="game.log.length > 1">
            <summary>
              近期记录 · {{ game.log.length }} 条，导出可查看全部
            </summary>
            <p
              v-for="(v, i) in game.log.slice(-30).reverse()"
              :key="i"
              class="log"
            >
              {{ v }}
            </p>
          </details>
        </template>
      </template>
      <div class="end" v-if="tab < 2">
        <button class="primary" @click="tab = 2">进入推演 →</button>
      </div>
    </template>
  </div>
</template>
<style scoped>
.seedBar>small {flex:1 1 245px}
.seq .actionEdit .bar:first-child input {min-width:0;flex:1 1 125px}
.seq .actionEdit .bar:first-child {row-gap:6px}
.seq .actionEdit .bar:first-child span {min-width:105px}
.copyDialog {
  width: min(580px, 94vw);
  max-height: 90dvh;
  overflow: auto;
  border: 0;
  border-radius: 14px;
  padding: 20px;
  color: var(--ink);
}
.copyDialog::backdrop { background: #102d2b66; }
.copyDialog .copyHeading { justify-content: space-between; }
.copyDialog button { min-height: 44px; overflow-wrap: anywhere; white-space: normal; }
.copyText {
  max-height: 42dvh;
  overflow: auto;
  padding: 14px;
  background: #f2f6f0;
  border-radius: 10px;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
.seq .seg {
  position: sticky;
  top: 0;
  z-index: 2;
  box-shadow: 0 0 0 3px #f4f7f6;
}
@media (any-pointer: coarse) {
  .seq .seg button {
    min-height: 44px !important;
  }
}
.turnStats,
.movePicker {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
  margin: 10px 0;
}
.turnStats span {
  font-size: 12px;
  background: #245551;
  color: #cbe9df;
  border-radius: 6px;
  padding: 4px 9px;
}
.turnStats b {
  color: white;
  font-variant-numeric: tabular-nums;
  margin-left: 4px;
}
.movePicker button {
  overflow-wrap: anywhere;
}
.movePicker button[aria-pressed="true"] {
  background: #126752;
  color: white;
}
.movePicker button:last-child {
  margin-left: auto;
}
.private {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}
.hand {
  display: grid;
  width: 100%;
  gap: 8px;
  grid-template-columns: repeat(auto-fit, minmax(120px, 1fr));
}
.hand article {
  padding: 12px;
  background: #fbf2d9;
  color: #304943;
  border-top: 4px solid #e2ae4c;
  border-radius: 8px;
  font-size: 12px;
  overflow-wrap: anywhere;
}
.hand b {
  font-size: 15px;
}
.review {
  display: grid;
  gap: 5px;
  margin: 14px 0;
}
.ruling {
  padding: 10px 13px;
  color: #125447;
  background: #e7f5ef;
  border-left: 3px solid #248572;
  border-radius: 5px;
  margin: 10px 0;
  overflow-wrap: anywhere;
}
.seq h3 {
  margin: 10px 0;
}
.seq summary {
  cursor: pointer;
  color: #44665e;
  padding: 8px 0;
}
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
.mechanismSummary {
  display:flex;flex-wrap:wrap;align-items:center;gap:6px 18px;
  flex-basis:100%;background:#e6f2ed;border-radius:10px;padding:11px 13px;
}
.context .mechanismSummary span{flex:0 1 auto;min-width:0;max-width:100%}
.context {
  margin: 0 0 8px;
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
