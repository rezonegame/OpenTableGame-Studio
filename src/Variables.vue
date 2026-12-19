<script setup lang="ts">
import { computed, ref } from "vue";
import type { Draft, Piece } from "./model";
import {
  render, countResult, refreshCounts,
  validName,
  validVariables,
  evaluate,
  validFlow,
  amountOf,
  type Variable,
} from "./variables";
import { manifest } from "./model";
const props = defineProps<{ d: Draft; p?: Piece }>();
const name = ref(""),
  value = ref(1),
  error = ref(""),
  formula = ref(props.p?.flow?.binding ?? ""),
  msg = ref("");
const target = computed(() => (props.d.tool === 7 ? undefined : props.p));
function add() {
  const key = name.value.trim();
  const v = { name: key, value: value.value };
  if (!validName(key) || !validVariables([...(props.d.variables ?? []), v])) {
    error.value =
      "请用不重复的名称和 0 至 9999 的整数，最多 100 项。名称以文字开头，避开内置字段。";
    return;
  }
  (props.d.variables ??= []).push(v);
  error.value = "";
  name.value = "";
  value.value = 1;
}
const dialog=ref<HTMLDialogElement>();
const pending=ref<{name:string;value:number}>();
const impact=computed(()=>{
  const change=pending.value;
  if(!change)return;
  const d=props.d;
  const next={...d,variables:d.variables?.map(x=>x.name===change.name ? change : x),
    items:d.items.map(p=>({...p}))};
  refreshCounts(next);
  const rows:string[]=[];
  let blocked=false;
  const totals=(data:Draft)=>manifest(data).reduce((a,r)=>({total:a.total+r.total,left:a.left+r.n}),{total:0,left:0});
  if(render(d,d.rules)!==render(next,d.rules))rows.push("规则书 · 正文数值更新");
  for(const [i,p] of d.items.entries()){
    const link=p.countLink;
    if(link && link.formula.split(/[\s*×+-]/)[0]===change.name){
      const invalid=countResult(next,link.formula)===undefined;
      if(!link.override && invalid)blocked=true;
      rows.push(p.title+" · "+(link.override?"保留单卡例外 "+p.n+" 张":invalid?"结果超出 1 至 99":p.n+" → "+next.items[i].n+" 张"));
    }
    if(render(d,p.text,p.price)!==render(next,p.text,p.price))rows.push(p.title+" · 正文数值更新");
    if(p.flow?.binding && amountOf(d,p)!==amountOf(next,p))
      rows.push(p.title+" · 机制数量 "+amountOf(d,p)+" → "+(amountOf(next,p)??"无效"));
  }
  return {rows,blocked,before:totals(d),after:totals(next)};
});
function preview(v:Variable,n=v.value){
  pending.value={name:v.name,value:n};
  dialog.value?.showModal();
}
function applyValue(){
  const x=pending.value;
  if(!x || !validVariables([x]) || impact.value?.blocked)return;
  const v=props.d.variables?.find(v=>v.name===x.name);
  if(v)v.value=x.value;
  dialog.value?.close();
}
function change(e: Event, v: Variable) {
  const el = e.target as HTMLInputElement;
  if (el.value && validVariables([{ name: v.name, value: el.valueAsNumber }])) {
    if(props.d.items.some(p=>p.countLink?.formula.split(/[\s*×+-]/)[0]===v.name))preview(v,el.valueAsNumber);
    else v.value=el.valueAsNumber;
  }
  el.value = String(v.value);
}
function remove(v: Variable) {
  const d = props.d;
  if (
    d.bindings?.some(b=>b.name===v.name) ||
    d.items.some(p=>p.countLink?.formula.split(/[\s*×+-]/)[0]===v.name) ||
    d.items.some((p) => p.flow?.binding?.split(/[ *×+\-]/)[0] === v.name) ||
    [
      d.rules,
      ...[
        ...d.items,
        { layout: d.back },
        ...d.items.map((p) => ({ layout: p.back })),
        ...(d.atlas?.tiles ?? []),
        ...(d.templates ?? []),
      ].flatMap((t) => [
        ...("text" in t ? [t.text] : []),
        ...(t.layout?.layers.map((l) => l.text) ?? []),
      ]),
    ].some(
      (s) =>
        typeof s === "string" &&
        new RegExp("\\{\\s*" + v.name + "(?=[\\s*×+}\\-])", "u").test(s),
    )
  ) {
    error.value = "还有内容或机制引用此名称，请先解除引用。";
    return;
  }
  d.variables = d.variables?.filter((x) => x !== v);
  error.value = "";
}
function insert(key: string) {
  const token = "{" + key + "}";
  if (props.d.tool === 2) props.d.rules += token;
  else if (target.value) target.value.text += token;
}
function bind() {
  const f = target.value?.flow;
  if (!f) return;
  const binding = formula.value.trim();
  const n = evaluate(props.d, binding);
  if (
    !validFlow({ ...f, binding }, props.d) ||
    n == null ||
    n < 0 ||
    n > 9999
  ) {
    msg.value = "检查名称和公式，结果应为 0 到 9999。";
    return;
  }
  f.binding = binding;
  delete f.override;
  msg.value = "";
}
function unlink() {
  const p = target.value!;
  p.flow!.amount = amountOf(props.d, p);
  delete p.flow!.binding;
  delete p.flow!.override;
}
</script>
<template>
  <div class="vars">
    <div class="entry" v-for="v in d.variables" :key="v.name">
      <label
        >{{ v.name
        }}<input
          type="number"
          min="0"
          max="9999"
          :value="v.value"
          @change="change($event, v)"
      /></label>
      <button
        v-if="target || d.tool === 2"
        @click="insert(v.name)"
        :aria-label="'插入' + v.name"
      >
        插入
      </button>
      <button :aria-label="'预览变量 '+v.name" @click="preview(v)">试改</button>
      <button :aria-label="'移除变量 ' + v.name" @click="remove(v)">×</button>
    </div>
    <dialog ref="dialog" aria-label="变量影响预览" @close="pending=undefined">
      <template v-if="pending && impact">
        <h3>试改 · {{pending.name}}</h3>
        <label>预览新值<input type="number" min="0" max="9999" v-model.number="pending.value" /></label>
        <template v-if="validVariables([pending])">
          <p>卡牌总数 {{impact.before.total}} → {{impact.after.total}} 张 · 待制作 {{impact.before.left}} → {{impact.after.left}} 张</p>
          <p>本稿的正文、机制与张数变化 · {{impact.rows.length}} 项</p>
          <div class="diff"><p v-for="(line,i) of impact.rows.slice(0,100)" :key="i">{{line}}</p>
          <small v-if="impact.rows.length>100">仅列前 100 项，合计包含全部卡牌。</small></div>
        </template>
        <p role="alert" v-else>请输入 0 至 9999 的整数。</p>
        <button @click="dialog?.close()">取消试改</button>
        <button class="primary" :disabled="impact.blocked || !validVariables([pending])" @click="applyValue">确认修改变量</button>
      </template>
    </dialog>
    <details>
      <summary>新增数值变量</summary>
      <p>把常用数字取个名字。例如新建「产量」，数值填 2。在卡牌内容写「获得 {产量} 木材」，改一次产量就能更新多张牌。</p>
      <form @submit.prevent="add">
        <div class="entry">
          <label
            >变量名称<input
              placeholder="如 产量"
              maxlength="20"
              required
              v-model="name"
          /></label>
          <label
            >数值<input
              type="number"
              min="0"
              max="9999"
              required
              v-model.number="value"
          /></label>
        </div>
        <button type="submit">添加变量</button>
      </form>
    </details>
    <p v-if="error" role="alert">{{ error }}</p>
    <small>正文可写 {产量*2+1}。支持单个变量乘整数、加减常数。</small>
    <details v-if="target?.flow && d.tool === 0" :open="!!target.flow.binding">
      <summary>绑定机制数量</summary>
      <form @submit.prevent="bind">
        <label
          >数量公式<input
            v-model="formula"
            placeholder="如 产量*2+1"
            maxlength="64"
        /></label>
        <button type="submit">应用公式</button>
      </form>
      <p v-if="msg" role="alert">{{ msg }}</p>
      <template v-if="target.flow.binding">
        <p>
          {{ target.flow.binding }} →
          {{ evaluate(d, target.flow.binding) ?? "未定义" }}
          {{ target.flow.override ? " · 已局部覆盖" : "" }}
        </p>
        <button
          v-if="target.flow.override"
          @click="delete target.flow.override"
        >
          恢复公式
        </button>
        <button @click="unlink">解除绑定</button>
      </template>
    </details>
  </div>
</template>
<style scoped>
dialog{width:min(460px,94vw);max-height:86dvh;overflow:auto;border:1px solid #bdd3cd;border-radius:14px;color:inherit}
dialog::backdrop{background:#102e2955}
.diff{max-height:32dvh;overflow:auto;margin-bottom:12px;overflow-wrap:anywhere}
.entry {
  display: flex;
  gap: 6px;
  align-items: end;
  margin-bottom: 8px;
}
.entry label {
  min-width: 0;
  flex: 1;
  overflow-wrap: anywhere;
}
.entry input {
  margin: 4px 0 0;
}
.entry button {
  flex: none;
}
summary {
  cursor: pointer;
  font-weight: 600;
  color: #126652;
  padding: 9px 0;
}
small {
  display: block;
  line-height: 1.6;
  margin: 6px 0;
  color: #526b63;
}
[role="alert"] {
  color: #983f25;
}
</style>
