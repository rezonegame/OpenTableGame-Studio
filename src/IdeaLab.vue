<script setup lang="ts">
import { ref, computed, nextTick, onMounted } from "vue";
import { ideaPlan, buildIdea, inspectPlan, nextMix, dilemma, speech, type IdeaSeed } from "./ideaLab";
import { openingChance, simulate } from "./engine";
import { rules } from "./design";
import type { Draft } from "./model";
import Glyph from "./Glyph.vue";
import FacePreview from "./FacePreview.vue";

const props=defineProps<{seed?:IdeaSeed}>();
const emit=defineEmits<{close:[];create:[draft:Draft]}>();
const plan=ref(ideaPlan(props.seed));
const initial=JSON.stringify(plan.value);
const steps=["构思","配牌","试发"];
const step=ref(0), turn=ref<number>();
const dialog=ref<HTMLDialogElement>(), content=ref<HTMLElement>();
const discard=ref(false), done=ref(false);
const problem=computed(()=>inspectPlan(plan.value));
const total=computed(()=>plan.value.deck.reduce((n,c)=>n+Number(c.n),0));
const needed=computed(()=>plan.value.players*plan.value.hand);
const preview=computed(()=>{
  if(step.value!==2 || problem.value)return;
  try {return buildIdea(plan.value,props.seed?.source)}
  catch (e) {return {error:String(e)}}
});
const result=computed(()=>preview.value && "draft" in preview.value?preview.value:undefined);
const after=computed(()=>{
  const data=result.value;
  if(!data || turn.value===undefined)return;
  return simulate(data.scenario,plan.value.seed,[turn.value]);
});
const probability=computed(()=>{
  const p=plan.value;
  const best=Math.max(...p.deck.map(c=>c.points));
  const copies=p.deck.reduce((n,c)=>n+(c.points===best?c.n:0),0);
  const chance=openingChance(total.value,copies,p.hand);
  return chance===undefined?"":(chance*100).toFixed(1)+"%";
});
function navigate(i:number){
  step.value=i;
  turn.value=undefined;
  nextTick(()=>{
    content.value?.scrollTo({top:0});
    content.value?.querySelector<HTMLElement>("h3")?.focus({preventScroll:true});
  });
}
function askClose(){
  if(discard.value || JSON.stringify(plan.value)===initial) dialog.value?.close();
  else discard.value=true;
}
function confirmDraft(){
  if(!result.value || done.value)return;
  done.value=true;
  emit("create",result.value.draft);
}
function addCard(){
  plan.value.deck.push({name:"",n:2,change:0,points:1});
  nextTick(()=>content.value?.querySelectorAll<HTMLInputElement>(".cardName")[plan.value.deck.length-1]?.focus());
}
function tryCard(i:number){
  turn.value=i;
  nextTick(()=>content.value?.querySelector('[role="status"]')?.scrollIntoView({block:"nearest"}));
}
function nextDeal(){
  turn.value=undefined;
  plan.value.seed=plan.value.seed%999999+1;
}
onMounted(()=>dialog.value?.showModal());
</script>
<template>
  <dialog ref="dialog" class="ideas140" aria-label="创意原型" @close="!done && emit('close')" @cancel.prevent="discard?discard=false:askClose()">
    <div class="ideaHead">
      <Glyph :i="9" data-tone="idea" />
      <h2>创意原型</h2>
      <small>{{seed?.source || '示例 · 无声之桥'}}</small>
      <button class="close" aria-label="关闭创意原型" @click="askClose">×</button>
    </div>
    <div v-if="discard" class="discard">
      <h3>放弃这次修改？</h3>
      <p>原型还没有建稿。关闭后，这里的修改不会保留。</p>
      <div class="ideaRow">
        <button class="primary" @click="discard=false">继续编辑</button>
        <button @click="dialog?.close()">放弃修改</button>
      </div>
    </div>
    <template v-else>
      <div class="stepper">
        <button v-for="(name,i) in steps" :key="name" @click="navigate(i)" :aria-pressed="step===i"
          :disabled="i===2 && !!problem">{{i+1}}　{{name}}</button>
      </div>
      <div class="ideaContent" ref="content">
        <div v-if="step===0" class="splitIdea">
          <div>
            <h3 tabindex="-1">玩家要做什么决定？</h3>
            <p>从一个想法出发，做一局能出牌、能计分的游戏。名字和示例都可以改。</p>
            <label>作品名称<input aria-label="原型名称" v-model="plan.title" placeholder="例如 无声之桥"/></label>
            <label>灵感<textarea aria-label="原型灵感" v-model="plan.inspiration" placeholder="写下情境、代价或两个都值得做的选择" rows="3"></textarea></label>
            <label>首局想观察什么？<textarea aria-label="首局观察" v-model="plan.question" :placeholder="dilemma(plan)" rows="2"></textarea></label>
            <small>灵感和观察问题会保留在新稿的画板上。</small>
          </div>
          <div class="panel">
            <div class="ideaRow"><b>试一种组合</b>
              <button @click="Object.assign(plan,nextMix(plan))">换个组合</button></div>
            <label>谁承担代价？
              <select aria-label="承担代价" v-model="plan.shared">
                <option :value="true">共用储备 · 耗尽一起输</option>
                <option :value="false">各自储备 · 个人规划</option>
              </select>
            </label>
            <label>怎样沟通？
              <select aria-label="沟通方式" v-model="plan.talk">
                <option :value="0">全程沉默</option><option :value="1">每轮一句</option><option :value="2">自由协商</option>
              </select>
            </label>
            <label>谁先行动？
              <select aria-label="起始顺序" v-model="plan.rotate">
                <option :value="true">每轮换一人先手</option><option :value="false">固定先手</option>
              </select>
            </label>
            <p class="tip">{{dilemma(plan)}}</p>
            <small>组合只调整这三条规则，你写的文字和卡牌都会保留。</small>
          </div>
        </div>
        <div v-else-if="step===1">
          <h3 tabindex="-1">每轮打一张牌，或休整</h3>
          <p>每张牌改变得分和{{plan.shared?"全桌":"个人"}}储备。出牌后补一张。休整时留住手牌，储备加 1。</p>
          <div class="settings">
            <label>玩家人数<input type="number" min="2" max="8" v-model.number="plan.players"/></label>
            <label>每人起手<input type="number" min="1" max="10" v-model.number="plan.hand"/></label>
            <label>试玩轮数<input type="number" min="1" max="30" v-model.number="plan.rounds"/></label>
            <label>起始储备<input type="number" min="1" max="99" v-model.number="plan.reserve"/></label>
          </div>
          <div class="cards">
            <div class="cardRow headings"><b>卡名</b><b>张数</b><b>得分</b><b>储备变化</b></div>
            <div class="cardRow" v-for="(c,i) in plan.deck" :key="i">
              <input class="cardName" v-model="c.name" :aria-label="'卡名 '+(i+1)" placeholder="输入卡名"/>
              <input type="number" min="1" max="99" v-model.number="c.n" :aria-label="'张数 '+(i+1)"/>
              <input type="number" min="0" max="99" v-model.number="c.points" :aria-label="'得分 '+(i+1)"/>
              <input type="number" min="-99" max="99" v-model.number="c.change" :aria-label="'储备变化 '+(i+1)"/>
              <button :aria-label="'移除卡牌 '+(i+1)" :disabled="plan.deck.length<=2" @click="plan.deck.splice(i,1)">×</button>
            </div>
            <div class="ideaRow"><button @click="addCard" :disabled="plan.deck.length>=31">＋ 添加牌种</button><span>{{plan.deck.length}} 款 · 共 {{total}} 张</span></div>
          </div>
          <small>储备填写负数表示消耗，正数表示补充。试发时也可以选择休整。</small>
        </div>
        <div v-else-if="result" class="splitIdea deal">
          <div>
            <div class="ideaRow">
              <h3 tabindex="-1">{{plan.title}}</h3>
              <button @click="nextDeal">重新发牌</button>
            </div>
            <p>{{plan.players}} 人 · {{plan.rounds}} 轮 · 发牌编号 {{plan.seed}}<br/>{{speech[plan.talk]}}<br/>{{plan.shared?"储备耗尽全员失败，否则":"管理个人储备，"}}末轮得分最高者胜。</p>
            <div class="testHands">
              <div v-for="(hand,i) in result.game.hands" :key="i">
                <strong>玩家 {{i+1}}</strong>
                <span>{{hand.map(id=>result!.cards.find(c=>c.id===id)?.title).join("、")}}</span>
              </div>
            </div>
            <small>单人起手至少 1 张最高分牌的概率为 {{probability}}。</small>
            <details>
              <summary>查看完整规则</summary>
              <div class="ruleText">{{rules(result.draft).replace(/^#+ /gm,'')}}</div>
            </details>
          </div>
          <div class="panel">
            <b>玩家 1 先行动</b>
            <p>点一张牌看结果。可反复比较，建稿时从出牌前开始。</p>
            <div class="faces">
              <template v-for="(card,i) in result.cards" :key="card.id">
                <div v-if="result.game.hands[0].includes(card.id)">
                  <button class="face" :disabled="!!result.game.blocked[i]" :aria-pressed="turn===i"
                    :aria-label="'试打 '+card.title" @click="tryCard(i)">
                    <FacePreview :d="result.draft" :p="card" />
                  </button>
                  <small v-if="result.game.blocked[i]">{{result.game.blocked[i]}}</small>
                  <small v-else>{{card.title}} × {{result.game.hands[0].filter(id=>id===card.id).length}}</small>
                </div>
              </template>
            </div>
            <button :aria-pressed="turn===result.cards.length" @click="tryCard(result.cards.length)">休整 · 储备 +1</button>
            <div v-if="after" class="tip" role="status">
              <b>{{after.verdict || '玩家 1 得分 '+after.scores[0]}}</b>
              <div>{{plan.shared?'全桌':'个人'}}储备 {{plan.reserve}} → {{after.slots[0][0]}}</div>
            </div>
            <small>建稿后可在桌面手动移牌。去「机制编排」从同一手牌开始推演和计分。</small>
          </div>
        </div>
        <p v-else-if="preview && 'error' in preview" role="alert">{{preview.error}}</p>
      </div>
      <div class="ideaFoot">
        <small v-if="step===0 && plan.title.trim()">确认后新建独立作品</small>
        <small v-else-if="problem" class="issue" role="alert">{{problem}}</small>
        <small v-else role="status">起手 {{plan.players}} 人 × {{plan.hand}} 张 · 发完剩 {{total-needed}} 张</small>
        <div class="ideaRow">
          <button v-if="step" @click="navigate(step-1)">上一步</button>
          <button v-if="step<2" class="primary" @click="navigate(step+1)" :disabled="!plan.title.trim() || step===1&&!!problem">{{step?'试发手牌':'设计牌组'}}</button>
          <button v-else class="primary" :disabled="!result || done" @click="confirmDraft">创建独立原型</button>
        </div>
      </div>
    </template>
  </dialog>
</template>
<style scoped>
#app .ideas140 {
  width:min(824px,96vw);max-width:none;max-height:92dvh;
  padding:0;border:0;border-radius:16px;overflow:hidden;
  background:white;color:var(--ink);line-height:1.55;
}
#app .ideas140[open]{display:flex;flex-direction:column}
.ideas140::backdrop{background:rgb(10 33 34 / 35%)}
.ideaHead,.ideaRow,.stepper,.ideaFoot{display:flex;align-items:center;gap:10px}
.ideaHead,.stepper,.ideaFoot{flex:none;padding:12px 22px}
.ideaHead h2{font-size:19px;white-space:nowrap;margin:0}
.ideaHead small{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ideaHead .glyph{flex:none;width:32px;height:32px;padding:6px;border-radius:9px}
#app .ideas140 .close{margin-left:auto;font-size:19px;border:0;line-height:1;padding:4px;min-width:44px}
.stepper{padding-block:0;border-bottom:1px solid var(--line);border-top:1px solid var(--line)}
#app .stepper button{background:white;color:var(--muted);border:0;border-radius:0;font-weight:600}
#app .stepper button[aria-pressed=true]{box-shadow:inset 0 -3px var(--green);color:var(--green)}
.ideaContent,.discard{min-height:0;overflow:auto;overscroll-behavior:contain;padding:22px}
.splitIdea{display:grid;grid-template-columns:minmax(0,1.15fr) minmax(0,1fr);gap:24px}
.ideaContent h3{font-size:18px;line-height:1.4;outline:none;margin:0}
.ideaContent p{margin:6px 0 12px;color:#364f4b}
#app .ideas140 small{font-size:13px;display:block;color:var(--muted)}
#app .ideas140 :is(p,b,strong,small,h3,span,summary){overflow-wrap:anywhere}
#app .ideas140 label{display:grid;gap:4px;font-size:13px;margin:10px 0;color:#364f4b}
#app .ideas140 :is(input,textarea,select){margin:0;padding:9px;font-size:15px;width:100%;min-width:0;min-height:44px;max-width:none;line-height:1.4}
#app .ideas140 textarea{resize:vertical;min-height:72px;height:auto}
#app .ideas140 button{min-height:44px}
#app .ideas140 button:focus-visible{outline:2px solid #a75e14;outline-offset:-2px}
.panel{background:#f1f6f4;border-radius:12px;padding:16px;min-width:0}
.panel b{font-size:16px}
.ideaRow,.ideaFoot{justify-content:space-between;flex-wrap:wrap}
.ideaHead button,.ideaRow button{flex:none}
.ideaFoot{border-top:1px solid var(--line)}
.ideaFoot .ideaRow{margin-left:auto}
#app .ideas140 .issue{color:#863d14}
#app .ideas140 .tip{border-left:3px solid var(--green);padding:4px 12px;margin:14px 0;color:#174739;font-weight:600}
.settings,.cardRow{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px}
.cardRow{grid-template-columns:minmax(0,1fr) repeat(3,minmax(76px,.35fr)) 44px;gap:6px;align-items:center;margin-bottom:7px}
.cards{padding:14px 0;border-top:1px solid var(--line);margin-top:7px}
.headings{font-size:13px;color:var(--muted)}
#app .ideas140 .cardRow button{font-size:16px;padding:4px}
.testHands{margin:12px 0}
.testHands>div{display:grid;grid-template-columns:60px minmax(0,1fr);padding:10px 0;border-top:1px solid var(--line)}
.ideaContent summary{cursor:pointer;min-height:44px;color:var(--green);padding:10px 0}
.ruleText{white-space:pre-wrap;overflow-wrap:anywhere;line-height:1.65}
.faces{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(85px,100%),1fr));gap:10px;margin-bottom:12px}
#app .ideas140 .face{position:relative;display:block;border:1px solid var(--line);padding:0;width:100%;aspect-ratio:63/88;overflow:hidden;border-radius:6px;max-width:142px;margin:0 auto 4px}
#app .ideas140 .face:hover:not(:disabled){outline:2px solid #88b9a8}
#app .ideas140 .face[aria-pressed=true]{outline:3px solid var(--green)}
.faces small{text-align:center}
.panel>button{margin-bottom:8px}
#app .ideas140 .panel>button[aria-pressed=true]{color:#104738;background:#dcefe7;border-color:var(--green)}
.deal .ideaRow h3{flex:1}
@media(max-width:700px){
  #app .ideas140{height:100dvh;max-height:100dvh;width:100vw;border-radius:0}
  .ideaHead,.ideaFoot,.stepper{padding-inline:14px}
  .ideaHead,.ideaFoot{padding-block:6px}
  .ideaFoot{gap:5px;padding-bottom:max(6px, env(safe-area-inset-bottom))}
  .ideaContent,.discard{padding:16px 14px}
  .splitIdea{grid-template-columns:1fr;gap:14px}
  .stepper{justify-content:space-between;gap:4px}
  #app .stepper button{flex:1;padding-inline:4px}
  .panel{padding:14px}
  .settings{grid-template-columns:repeat(2,minmax(0,1fr));row-gap:0}
  #app .ideas140 .settings label{margin:5px 0}
  .faces{grid-template-columns:repeat(auto-fit,minmax(min(76px,100%),1fr));gap:8px}
}
@media(max-width:480px){
  .cardRow{grid-template-columns:minmax(0,1fr) 44px 44px 55px 44px;gap:4px}
  #app .ideas140 .cardRow input{padding-inline:3px;font-size:14px}
  #app .ideas140 .cardRow input[type=number]{appearance:textfield}
  #app .ideas140 .cardRow input[type=number]::-webkit-inner-spin-button{display:none}
  .headings{font-size:12px}
}
</style>
