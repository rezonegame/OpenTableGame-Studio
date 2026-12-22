<script setup lang="ts">
import { computed } from "vue";
import type { Draft } from "./model";
import {
  selectProfile,
  bankLeft,
  cardCount,
  currentSetup,
  initial,
} from "./setup";
import OpeningHand from "./OpeningHand.vue";
import Qty from "./Qty.vue";
const props = defineProps<{ doc: Draft }>();
const emit = defineEmits<{ compare:[]; list: []; go:[tool:number] }>();
const set = computed(() => props.doc.setup!);
const c = computed(() => currentSetup(props.doc)!);
const cards = computed(() => props.doc.items.filter((i) => i.kind === "card"));
function duplicate() {
  const copy = JSON.parse(JSON.stringify(c.value));
  copy.name += " · 副本";
  copy.tables = 0;
  if (props.doc.table)
    copy.layout = JSON.parse(JSON.stringify(props.doc.table));
  selectProfile(props.doc, set.value.profiles.push(copy) - 1);
}
function remove() {
  if (!confirm("移除当前开局方案？不影响已记录的试玩。")) return;
  const s = set.value;
  const old = s.selected;
  selectProfile(props.doc, old === 0 ? 1 : 0);
  s.profiles.splice(old, 1);
  s.selected = 0;
}
</script>
<template>
  <template v-if="doc.setup">
    <div class="tabs profileTabs">
      <button
        v-for="(p, i) in set.profiles"
        :key="i"
        :aria-pressed="i === set.selected"
        @click="selectProfile(doc, i)"
      >
        {{ p.name || "未命名方案" }}</button
      ><button data-copy data-studio="复制方案" title="复制方案 · Ctrl / ⌘ D" @click="duplicate">＋ 复制方案</button>
      <button data-studio="对照开局方案" class="compareLink" @click="emit('compare')">对照开局方案</button>
    </div>
    <section class="paper">
      <div class="line">
        <h3>开局分配</h3>
        <button class="danger" v-if="set.profiles.length > 1" @click="remove">
          移除方案
        </button>
      </div>
      <label
        >方案名称<input v-model="c.name" placeholder="如 3 人合作模式"
      /></label>
      <div class="fields">
        <Qty v-model="c.players" :min="1" :max="99">玩家人数</Qty>
        <Qty v-model="c.coins" :min="1">每人起始金币</Qty>
        <Qty v-model="c.bank">{{ c.fixed ? "固定总量" : "另备公共金币" }}</Qty>
      </div>
      <label class="check"
        ><input type="checkbox" v-model="c.fixed" />从固定总量中发放</label
      >
      <div class="summary" :class="{ warn: bankLeft(c) < 0 }">
        <span
          >发给玩家 <b>{{ c.players * c.coins }}</b></span
        >
        <span v-if="bankLeft(c) >= 0"
          >公共区 <b>{{ bankLeft(c) }}</b></span
        >
        <span v-else
          >开局还差 <b>{{ -bankLeft(c) }}</b> 枚</span
        >
        <span
          >总量
          <b>{{ c.fixed ? c.bank : c.coins * c.players + c.bank }}</b></span
        >
      </div>
    </section>
    <OpeningHand :d="doc" @cards="emit('go',1)" />
    <section class="paper">
      <h3>本局用牌 · {{cards.reduce((n,p)=>n+cardCount(p,c),0)}} 张</h3>
      <p>默认沿用卡牌设计中的数量。设成 0 可从本局移除，其他方案不变。</p>
      <div v-for="p in cards" :key="p.id" class="cardline">
        <b>{{ p.title }}</b>
        <button v-if="c.cards[p.id] === undefined" @click="c.cards[p.id] = p.n">
          跟随默认 · {{ cardCount(p, c) }} 张
        </button>
        <template v-else
          ><Qty v-model="c.cards[p.id]" :max="99">本局张数</Qty
          ><button @click="delete c.cards[p.id]">恢复默认</button></template
        >
      </div>
      <p v-if="!cards.length">添加卡牌后，可在这里分别设置各方案的用量。</p>
    </section>
    <button data-studio="准备配件与打印" class="primary" @click="emit('list')">准备配件与打印 →</button>
  </template>
  <button data-studio="建立开局方案" v-else class="primary" @click="doc.setup = initial(doc.coins)">
    建立开局方案
  </button>
</template>
