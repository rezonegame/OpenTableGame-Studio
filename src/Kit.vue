<script setup lang="ts">
import { confirmLatest } from "./production";
import { computed, onMounted } from "vue";
import type { Draft } from "./model";
import { selectProfile } from "./setup";
import { modes, problem, tokenPlan, supply, requirement } from "./setup";
import Qty from "./Qty.vue";
const props = defineProps<{ doc: Draft; busy: boolean }>();
const emit = defineEmits<{ config: []; print: [only: boolean] }>();
import Inventory from "./Inventory.vue";
import { inventory, readStock } from "./stock";
import type { Supply } from "./setup";
onMounted(readStock);
function choose(s: Supply, id: string) {
  const source = inventory.value.find((r) => r.id === id);
  if (source) {
    s.stockId = source.id;
    s.own = source.count;
  } else delete s.stockId;
}
const set = computed(() => props.doc.setup!);
const rows = computed(() => tokenPlan(props.doc));
const total = computed(() => rows.value.reduce((sum, r) => sum + r.print, 0));
const pending = computed(() =>
  rows.value.reduce((sum, r) => sum + r.pending, 0),
);
function confirmTokens() {
  if (confirmLatest(props.doc, "tokenMade")) return;
  if (!confirm("确认本清单内的纸质标记已全部制齐？")) return;
  props.doc.tokenMade = Object.fromEntries(
    rows.value.map((r) => [r.s.id, { key: r.key, n: r.print }]),
  );
}
function remove(i: number) {
  if (confirm("从所有方案移除此标记？")) set.value.supplies.splice(i, 1);
}
</script>
<template>
  <section v-if="doc.setup">
    <div class="tabs">
      <button
        v-for="(name, id) in modes"
        :key="id"
        :aria-pressed="set.mode === id"
        @click="set.mode = id"
      >
        {{ name }}
      </button>
    </div>
    <div class="paper">
      <div class="line">
        <h3>备件范围</h3>
        <button @click="emit('config')">编辑方案</button>
      </div>
      <div class="tabs" v-if="set.mode === 'single'">
        <button
          v-for="(p, i) in set.profiles"
          :key="i"
          :aria-pressed="i === set.selected"
          @click="selectProfile(doc, i)"
        >
          {{ p.name || "未命名方案" }}
        </button>
      </div>
      <p v-if="set.mode === 'box'">
        为所有方案备一盒。每种配件取所需最大数量，专属卡牌分别保留。
      </p>
      <div v-if="set.mode === 'multi'" class="fields">
        <Qty
          v-for="(p, i) in set.profiles"
          :key="i"
          v-model="p.tables"
          :max="99"
          >{{ p.name }} · 桌数</Qty
        >
      </div>
      <p v-if="problem(set)" class="warn" role="alert">{{ problem(set) }}</p>
      <div class="summary">
        <span v-for="r in rows" :key="r.s.id"
          >{{ r.s.name }} <b>{{ r.need }}</b> 枚</span
        >
      </div>
    </div>
    <div class="line">
      <h3 id="kitTokens" tabindex="-1">标记与替代件</h3>
      <Inventory />
      <button data-studio="新增标记" @click="set.supplies.push(supply())">＋ 标记</button>
    </div>
    <div
      v-for="({ s, need, gap, available, pending: missing }, i) in rows"
      :key="s.id"
      class="paper"
    >
      <div class="line">
        <b v-if="i === 0">金币</b>
        <template v-else
          ><input
            class="tokenName"
            v-model="s.name"
            aria-label="标记名称"
          /><button @click="remove(i)" class="danger">移除</button></template
        >
        <strong :class="{ warn: gap && !s.print }">{{
          gap
            ? (s.print ? "待补打 " + missing : "缺 " + gap) + " 枚"
            : "实物已足够"
        }}</strong>
      </div>
      <div class="fields" v-if="i">
        <Qty v-model="s.per">每位玩家</Qty
        ><Qty v-model="s.extra">另备公共数量</Qty>
      </div>
      <p v-if="set.mode === 'multi'">
        {{
          set.profiles
            .filter((p) => p.tables)
            .map(
              (p) =>
                p.name + "每桌 " + requirement(s, p) + " × " + p.tables + " 桌",
            )
            .join(" + ")
        }}
      </p>
      <label v-if="inventory.length || s.stockId"
        >自备来源
        <select
          :value="s.stockId || ''"
          @change="choose(s, ($event.target as HTMLSelectElement).value)"
        >
          <option value="">手动填写</option>
          <option
            v-if="s.stockId && !inventory.some((r) => r.id === s.stockId)"
            :value="s.stockId"
          >
            原记录不可用，已保留数量
          </option>
          <option
            v-for="r in inventory"
            :key="r.id"
            :value="r.id"
            :disabled="
              set.supplies.some(
                (other) => other !== s && other.stockId === r.id,
              )
            "
          >
            {{ r.name }} · {{ r.count }}
          </option>
        </select></label
      >
      <p
        v-if="
          s.stockId &&
          inventory.some((r) => r.id === s.stockId && r.count !== s.own)
        "
      >
        清单数与库中数量不同，保留当前值。<button @click="choose(s, s.stockId)">
          取用库中数量
        </button>
      </p>
      <div class="fields">
        <Qty v-model="s.own">自备</Qty><Qty v-model="s.borrow">借用</Qty
        ><Qty v-model="s.other">替代</Qty>
      </div>
      <label class="check"
        ><input type="checkbox" v-model="s.print" />缺口用纸质标记补足</label
      >
      <small
        >需求 {{ need }} · 实物 {{ available }} · 纸质
        {{ s.print ? gap : 0 }} 枚</small
      >
    </div>
    <div v-if="total > 0">
      <p>直径 18 mm · A4 每页最多 108 枚 · 打印比例 100%</p>
      <div class="actions">
        <button data-studio="导出全部标记 PDF"
          class="primary"
          :disabled="busy || !!problem(set)"
          @click="emit('print', false)"
        >
          全部标记 PDF
        </button>
        <button
          :disabled="busy || !pending || !!problem(set)"
          @click="emit('print', true)"
        >
          仅补打 {{ pending }} 枚
        </button>
        <button :disabled="busy || !pending || !!problem(set)" @click="confirmTokens">
          确认标记已制齐
        </button>
      </div>
    </div>

  </section>
  <div v-else class="paper line">
    <span>按人数配齐金币、标记和专属卡</span
    ><button @click="emit('config')">开局配置 →</button>
  </div>
</template>

<style scoped>
select {
  display: block;
  margin-top: 6px;
  max-width: 100%;
  border-radius: 8px;
  border: 1px solid #dce3dd;
  padding: 9px;
  background: white;
  color: #213d35;
}
</style>
