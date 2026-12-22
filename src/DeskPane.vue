<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from "vue";
import type { Draft, Piece } from "./model";
import type { useCardRows } from "./cardRows";
import { toolGlyph, toolTone } from "./catalog";
import { initialLayout, layoutFile, pairings, panes, readLayout, sizeFor, type Layout } from "./desk";
import { trackPointer } from "./gesture";
import { output } from "./io";
import { editorContext } from "./editorContext";
import Glyph from "./Glyph.vue";
import Companion from "./Companion.vue";

const props = defineProps<{ d:Draft; rows:ReturnType<typeof useCardRows>["value"];
  layout:Layout; mainId:string; selected:string; pinned:string; compact:boolean }>();
const emit = defineEmits<{ configure:[patch:Partial<Layout>]; pin:[id:string]; select:[id:string];
  go:[tool:number]; edit:[p:Piece]; close:[]; locate:[id:string] }>();
const settings = ref<HTMLDialogElement>(), file = ref<HTMLInputElement>(), scroll = ref<HTMLElement>();
const message = ref("");
const pane = computed(() => panes.find(p => p.id === props.layout.pane)!);
const cardId = computed(() => props.rows.find(r => r.p.id === props.selected)?.p.id ?? props.rows[0]?.p.id);
const bottom = computed(() => props.layout.dock === "bottom");
const size = computed(() => bottom.value ? props.layout.height : props.layout.width);
const docks = [["left","靠左"],["right","靠右"],["bottom","底部"]] as const;
// Only keep positions, never a live DOM element or a second copy of the text.
function remember(p:Layout["pane"]) {
  const root=scroll.value;
  if(!root) return;
  const field=root.querySelector("textarea");
  const ctx=editorContext(props.d);
  const offsets=ctx.offsets ??= {};
  offsets[p]={ top:root.scrollTop, caret:field ? [field.selectionStart,field.selectionEnd,field.scrollTop] : undefined };
}
function restore(p:Layout["pane"]) {
  if(p!==props.layout.pane || !scroll.value) return;
  const pos=editorContext(props.d).offsets?.[p];
  const field=scroll.value.querySelector("textarea");
  if(field && pos?.caret) {
    field.setSelectionRange(pos.caret[0],pos.caret[1]);
    field.scrollTop=pos.caret[2];
  }
  scroll.value.scrollTop=pos?.top ?? 0;
}
watch(() => props.layout.pane, (id,old) => {
  remember(old);
  nextTick(() => restore(id));
});
onMounted(() => restore(props.layout.pane));
onBeforeUnmount(()=>remember(props.layout.pane));

function changeSize(value:number) {
  const n = sizeFor(value,bottom.value);
  emit("configure", bottom.value ? {height:n} : {width:n});
}
function resize(e:PointerEvent) {
  const dock = props.layout.dock;
  const parent = (e.currentTarget as HTMLElement).parentElement!;
  const start = bottom.value ? parent.clientHeight : parent.clientWidth;
  const varName = bottom.value ? "--desk-h" : "--desk-w";
  const workspace = parent.parentElement!;
  const before = workspace.style.getPropertyValue(varName);
  let value = size.value;
  trackPointer(e,m => {
    const delta = dock === "bottom" ? e.clientY - m.clientY : (dock === "right" ? -1 : 1) * (m.clientX - e.clientX);
    value = sizeFor(start+delta, dock === "bottom");
    workspace.style.setProperty(varName,value+"px");
  },() => workspace.style.setProperty(varName,before),() => {
    workspace.style.setProperty(varName,before);
    changeSize(value);
  });
}
function arrows(e:KeyboardEvent) {
  const direction = props.layout.dock === "left" ? 1 : -1;
  const keys = bottom.value ? ["ArrowUp","ArrowDown"] : ["ArrowLeft","ArrowRight"];
  if (e.key==="Enter" || e.key==="Home") {
    e.preventDefault();
    changeSize(bottom.value?288:348);
    return;
  }
  if (!keys.includes(e.key)) return;
  e.preventDefault();
  e.stopPropagation();
  changeSize(size.value + (e.key === keys[0] ? -1 : 1)*direction*16);
}
async function importLayout(input:HTMLInputElement) {
  const f = input.files?.[0];
  input.value = "";
  if (!f) return;
  try {
    const l = f.size <= 4096 && readLayout(await f.text());
    if (!l) throw Error();
    emit("configure",{...l,enabled:true});
    message.value = "已应用布局。作品内容未改动。";
  } catch { message.value = "无法识别此布局。请选择从分屏布局导出的 JSON 文件。" }
}
async function saveLayout() {
  try {
    if (await output("Studio.layout","json",layoutFile(props.layout))) message.value = "布局已导出";
  } catch { message.value = "导出失败，请检查保存位置。" }
}
function reset() {
  emit("configure",{...initialLayout(props.d.tool),enabled:true});
  emit("pin","");
  settings.value?.close();
}
</script>

<template>
  <section class="deskPane" aria-label="专业副视图">
    <div v-if="!compact" class="deskGrip" tabindex="0" role="separator" aria-label="调整副视图大小"
      :aria-orientation="bottom?'horizontal':'vertical'" :aria-valuenow="size"
      :aria-valuemin="bottom?204:292" :aria-valuemax="bottom?540:600"
      title="拖动或用方向键调整大小，双击恢复" @pointerdown.prevent="resize" @keydown="arrows"
      @dblclick="changeSize(bottom?288:348)"></div>
    <div class="deskBar" :class="{withLocator: pane.id==='card' && cardId && [1,8].includes(d.tool)}">
      <Glyph :i="toolGlyph(pane.tool)" :data-tone="toolTone(pane.tool)"/>
      <select aria-label="副视图" :value="layout.pane" @change="emit('configure',{pane:($event.target as HTMLSelectElement).value as Layout['pane']})">
        <option v-for="p in panes" :key="p.id" :value="p.id">{{p.title}}</option>
      </select>
      <button v-if="pane.id==='card' && cardId && [1,8].includes(d.tool)" class="deskLocate"
        :aria-label="d.tool===8?'定位到主表':'定位到卡牌'"
        :title="d.tool===8?'在主表定位这张牌，保留原筛选':'在主视图定位这张牌，保留原筛选'"
        @click="emit('locate',cardId!)">定位</button>
      <button v-if="pane.id==='card' && cardId" :aria-pressed="!!pinned" aria-label="固定卡牌"
        :title="pinned?'解除固定，跟随主视图':'固定此卡，与主视图对照'" @click="emit('pin',pinned?'':cardId!)">{{pinned?'已固定':'固定'}}</button>
      <button aria-label="分屏布局" title="选择搭配、停靠和布局文件" @click="message='';settings?.showModal()">布局</button>
      <button aria-label="关闭分屏" title="关闭分屏 · F9" @click="emit('close')">×</button>
    </div>
    <div class="deskScroll" ref="scroll">
      <Companion :d="d" :rows="rows" :pinned="pinned" :main-id="mainId" :selected="selected" :pane="layout.pane"
        @select="emit('select',$event)" @go="emit('go',$event)" @edit="emit('edit',$event)" />
    </div>
    <dialog class="deskSettings" aria-label="分屏布局" ref="settings">
      <div class="deskHeading"><strong>分屏布局</strong><button @click="settings?.close()">完成</button></div>
      <p>{{compact?'窄屏可在主、副视图间切换。':'拖动分隔线调整大小，按 F6 切换编辑位置。'}}两个视图共同编辑这份作品，共用撤销和保存。</p>
      <h3>常用搭配</h3>
      <button v-for="pair in pairings" :key="pair.tool" class="pairing"
        :aria-pressed="d.tool===pair.tool && layout.pane===pair.pane"
        @click="settings?.close();emit('configure',{pane:pair.pane});emit('go',pair.tool)">
        <Glyph :i="toolGlyph(pair.tool)" :data-tone="toolTone(pair.tool)"/>{{pair.title}}
        <span>＋</span>{{panes.find(p=>p.id===pair.pane)?.title}}
      </button>
      <h3>{{compact?'宽屏时副视图停靠在':'副视图位置'}}</h3>
      <div class="dockChoices">
        <button v-for="[side,label] in docks" :key="side" :aria-pressed="layout.dock===side"
          @click="emit('configure',{dock:side})">{{label}}</button>
      </div>
      <p>布局文件仅含副视图类型、位置、大小和开关。可在另一台设备导入。</p>
      <div class="dockChoices">
        <button @click="file?.click()">导入布局</button>
        <button @click="saveLayout">导出布局</button>
        <button @click="reset">重置布局</button>
      </div>
      <input hidden type="file" accept=".json" ref="file" @change="importLayout($event.target as HTMLInputElement)" />
      <p v-if="message" role="status">{{message}}</p>
    </dialog>
  </section>
</template>
