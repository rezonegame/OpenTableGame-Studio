<script setup lang="ts">
import type { IdeaSeed } from "./ideaLab";
import {editorContext} from "./editorContext";
import { ref, computed, watch, onBeforeUnmount } from "vue";
import {exercise} from "./practice";
import Practice from "./Practice.vue";
import { parsePack } from "./resources";
import { output } from "./io";
import Resources from "./Resources.vue";
import { methods, insert } from "./methods";
import type { Draft, Method, Piece } from "./model";
const props = defineProps<{ d: Draft }>();
const emit = defineEmits<{ prototype:[seed:IdeaSeed]; go:[tool:number];collect:[text:string]; board: [p: Piece]; issue: [p: Piece] }>();
const browsing = ref(false),
  mode = ref(editorContext(props.d).methodMode ?? (props.d.exercises?.length && !props.d.methodDraft ? 1 : 0)),
  name = ref(""),
  prompts = ref<string[]>([]),
  notice = ref("");
onBeforeUnmount(()=>editorContext(props.d).methodMode=mode.value);
function take(m: Method) {
  const d = props.d;
  const old = d.methodDraft;
  if (
    old &&
    ![...methods, ...(d.methods ?? []), m].some(
      (x) => JSON.stringify(x) === JSON.stringify(old),
    )
  ) {
    d.methods ??= [];
    d.methods.push({
      name: old.name || "未命名方法",
      prompts: [...old.prompts],
    });
  }
  browsing.value = false;
  edit(m);
}
function edit(m: Method) {
  name.value = m.name;
  prompts.value = [...m.prompts];
  notice.value = "";
  mode.value = 0;
}
watch(
  () => props.d,
  (d) => {
    const previousMode = mode.value;
    edit(d.methodDraft ?? methods[0]);
    mode.value = previousMode;
  },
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
async function exportMethods() {
  try {
    const list = [...(props.d.methods ?? []), draft.value].filter(
      (m, i, a) =>
        m.name.trim() &&
        m.prompts.every((v) => v.trim()) &&
        a.findIndex((x) => JSON.stringify(x) === JSON.stringify(m)) === i,
    );
    if (!list.length) throw Error("请填写方法名称和步骤");
    const p = parsePack(
      JSON.stringify({
        format: "otgs.resources/1",
        id: "methods-" + props.d.id,
        title: props.d.title.slice(0, 72) + " · 个人方法",
        version: Date.now(),
        entries: list.map((m, i) => ({
          ...m,
          id: "method-" + i,
          kind: "方法",
          tags: ["个人方法"],
        })),
      }),
    );
    if (await output("个人方法", "json", JSON.stringify(p, null, 2)))
      notice.value = "已导出 " + list.length + " 条，可在设计资源库中导入";
  } catch (e) {
    notice.value = String(e);
  }
}
function newExercise(){
  const d=props.d;
  const rows=(d.exercises ??= []);
  const i=rows.findIndex(x=>x.name===draft.value.name && JSON.stringify(x.prompts)===JSON.stringify(draft.value.prompts) && x.answers.some(a=>!a.trim()));
  if(i<0)rows.unshift(exercise(draft.value));
  const index=Math.max(i,0);
  editorContext(d).practice={index,step:Math.max(0,rows[index].answers.findIndex(a=>!a.trim()))};
}
function create() {
  const items = insert(props.d, draft.value);
  emit("board", items[0]);
}
</script>
<template>
  <Resources v-if="browsing" :d="d" @prototype="seed=>{browsing=false;emit('prototype',seed)}" @go="tool=>{browsing=false;emit('go',tool)}" @collect="text=>emit('collect',text)" @use="take" @close="browsing = false" />
  <div class="actions">
    <button data-studio="头脑风暴" :aria-pressed="!mode" @click="mode = 0">头脑风暴</button
    ><button data-studio="引导练习" :aria-pressed="mode===1" @click="mode = 1">引导练习</button
    ><button data-studio="机制资料库" @click="browsing = true">机制资料库</button
    >
  </div>
  <Practice
    v-if="mode === 1"
    :m="draft" @prototype="seed=>emit('prototype',seed)"
    :d="d"
    @go="emit('go',$event)" @board="(p) => emit('issue', p)"
  />
  <template v-if="!mode">
    <div class="actions">
      <button v-for="m in methods" :key="m.name" :aria-pressed="name===m.name" @click="take(m)">
        {{ m.name }}
      </button>
    </div>
    <div v-if="d.methods?.length" class="actions">
      <small>我的方法</small
      ><button v-for="(m, i) in d.methods" :key="i" @click="take(m)">
        {{ m.name }}
      </button>
    </div>
    <article>
      <label>方法名称<input v-model="name" /></label>
      <div class="workStrip">
        <b>从问题开始</b>
        <small>逐步填写答案，选择一条带去试算。也可以直接把下方步骤铺到画板，最后一步列为待验证问题。</small>
        <div class="actions"><button class="primary" :disabled="!draft.name || !draft.prompts.length" @click="mode=1;newExercise()">用此方法练习</button>
          <button data-studio="创意原型" :disabled="!draft.prompts.length"
            @click="emit('prototype',{source:'设计方法 · '+draft.name,text:draft.prompts[0]})">带问题做原型</button>
        </div>
      </div>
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
        <button data-studio="导出方法包" @click="exportMethods">导出方法包</button>
        <button :disabled="!draft.name || !draft.prompts.length" @click="save">
          保存方法副本
        </button>
        <button
          class="primary"
          :disabled="!draft.name || !draft.prompts.length"
          data-studio="生成画板便签" @click="create"
        >
          生成画板便签
        </button>
      </div>
      <small>{{ notice }}</small>
    </article></template
  >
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
