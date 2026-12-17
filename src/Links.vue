<script setup lang="ts">
import { computed, ref } from "vue";
import type { Draft } from "./model";
import { dependencies } from "./design";
const props = defineProps<{ d: Draft; docs: Draft[] }>();
const others = computed(() =>
  props.docs.filter(
    (v) => v.id !== props.d.id && v.project?.id === props.d.project?.id,
  ),
);
const available = computed(() =>
  others.value.flatMap((v) =>
    [{ name: "价格", value: v.price }, ...(v.variables ?? [])]
      .filter((z) => !v.bindings?.some((b) => b.name === z.name))
      .map((z) => ({ ...z, source: v.id, title: v.title })),
  ),
);
const choice = ref(0);
function bind(i: number) {
  const val = available.value[i],
    d = props.d;
  if (!val) return;
  const { name, source, value } = val;
  const local = d.variables?.find((x) => x.name === name);
  if (name !== "价格" && !local && (d.variables?.length ?? 0) >= 100)
    return alert("变量已满");
  if (!confirm("将 " + name + " 改为 " + value + "，下次打开时跟随来源？"))
    return;
  if (name === "价格") d.price = value;
  else if (local) local.value = value;
  else (d.variables ??= []).push({ name, value });
  d.bindings = [
    ...(d.bindings ?? []).filter((b) => b.name !== name),
    { name, source, last: value },
  ];
}
</script>
<template>
  <details class="studioBox">
    <summary>{{ d.project?.name }} · 项目绑定</summary>
    <p>
      文档依赖 {{ dependencies(d).length }} 项，{{
        others.filter((v) => dependencies(v).includes(d.id)).length
      }}
      份文档引用此稿。修改本地值后暂停跟随，重新绑定可恢复。
    </p>
    <select aria-label="项目变量来源" v-model="choice">
      <option v-for="(v, i) in available" :value="i" :key="i">
        {{ v.title }} · {{ v.name }} = {{ v.value }}
      </option>
    </select>
    <button :disabled="!available[choice]" @click="bind(choice)">
      绑定项目变量
    </button>
    <p v-for="(b, i) in d.bindings" :key="b.name">
      {{ b.name }} ·
      {{
        !available.some((v) => v.source === b.source && v.name === b.name)
          ? "来源缺失，保留原值"
          : (b.name === "价格"
                ? d.price
                : d.variables?.find((v) => v.name === b.name)?.value) !== b.last
            ? "局部覆盖"
            : "打开时同步"
      }}
      <button @click="d.bindings!.splice(i, 1)">解绑</button>
    </p>
  </details>
</template>
