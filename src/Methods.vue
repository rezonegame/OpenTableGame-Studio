<script setup lang="ts">
import { ref, computed, watch } from "vue";
import { methods, references, insert } from "./methods";
import type { Draft, Method, Piece } from "./model";
const props = defineProps<{ d: Draft }>();
const emit = defineEmits<{ board: [p: Piece]; lab: [] }>();
const query = ref(""),
  mode = ref(0),
  name = ref(""),
  prompts = ref<string[]>([]),
  notice = ref("");
const results = computed(() =>
  references.filter((r) => r.join(" ").includes(query.value.trim())),
);
function edit(m: Method) {
  name.value = m.name;
  prompts.value = [...m.prompts];
  notice.value = "";
  mode.value = 0;
}
watch(
  () => props.d,
  (d) => edit(d.methodDraft ?? methods[0]),
  { immediate: true },
);
watch(
  [name, prompts],
  () => {
    props.d.methodDraft = { name: name.value, prompts: [...prompts.value] };
  },
  { deep: true },
);
const draft = computed(() => ({
  name: name.value.trim(),
  prompts: prompts.value.map((p) => p.trim()).filter(Boolean),
}));
function save() {
  props.d.methods ??= [];
  props.d.methods.push(draft.value);
  notice.value = "已存入当前文档";
}
function create() {
  const items = insert(props.d, draft.value);
  emit("board", items[0]);
}
</script>
<template>
  <div class="actions">
    <button :class="{ primary: !mode }" @click="mode = 0">头脑风暴</button
    ><button :class="{ primary: mode }" @click="mode = 1">机制资料库</button
    ><button @click="emit('lab')">设计实验室 ↗</button>
  </div>
  <template v-if="!mode">
    <div class="actions">
      <button v-for="m in methods" :key="m.name" @click="edit(m)">
        {{ m.name }}
      </button>
    </div>
    <div v-if="d.methods?.length" class="actions">
      <small>我的方法</small
      ><button v-for="(m, i) in d.methods" :key="i" @click="edit(m)">
        {{ m.name }}
      </button>
    </div>
    <article>
      <label>方法名称<input v-model="name" /></label>
      <p>每一步都会成为可编辑便签，最后一步会列入待验证问题。</p>
      <div v-for="(_, i) in prompts" :key="i" class="line">
        <b>{{ i + 1 }}</b
        ><textarea
          :aria-label="'步骤 ' + (i + 1)"
          v-model="prompts[i]"
        ></textarea
        ><button :disabled="prompts.length === 1" @click="prompts.splice(i, 1)">
          移除
        </button>
      </div>
      <div class="actions">
        <button :disabled="prompts.length >= 12" @click="prompts.push('')">
          ＋ 步骤
        </button>
        <button :disabled="!draft.name || !draft.prompts.length" @click="save">
          保存方法副本
        </button>
        <button
          class="primary"
          :disabled="!draft.name || !draft.prompts.length"
          @click="create"
        >
          生成画板便签
        </button>
      </div>
      <small>{{ notice }}</small>
    </article></template
  >
  <template v-else>
    <input
      type="search"
      v-model="query"
      placeholder="搜索机制、变体或试玩问题"
    />
    <p>
      本地条目 · {{ results.length }} /
      {{ references.length }}　选择一种机制，试着只改一条规则。
    </p>
    <article v-for="[title, what, variant, test] in results" :key="title">
      <h3>{{ title }}</h3>
      <p>{{ what }}</p>
      <p><b>可试变体　</b>{{ variant }}</p>
      <p><b>试玩观察　</b>{{ test }}</p>
      <button @click="edit({ name: title, prompts: [what, variant, test] })">
        用作构思模板
      </button>
    </article>
  </template>
</template>
<style scoped>
textarea {
  min-height: 58px;
  height: 60px;
}
.line button {
  flex: none;
}
input {
  width: 100%;
}
article {
  white-space: normal;
}
article h3 {
  margin-top: 0;
}
</style>
