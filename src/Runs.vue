<script setup lang="ts">
import {ref,watch} from "vue";
const expanded=ref("");
const limit=ref(40);
import { adopt, outdated, label, complete, partial, canRecount, recount, type Run } from "./production";
import type { Draft } from "./model";
const props = defineProps<{ d: Draft }>();
const counting=ref(false),error=ref("");
const actual=ref(new Map<string,number>());
function maxCount(r:Run,row:Run["rows"][number]){
  return !r.done?row.printed:row.received===0?0:(row.stock??row).n;
}
function begin(r:Run){
  actual.value=new Map(r.rows.map(row=>[row.id,maxCount(r,row)]));
  counting.value=true;error.value="";
}
watch([expanded,()=>props.d],()=>{counting.value=false;error.value=""});
function submit(r:Run){
  try{
    if(r.done)recount(props.d,r,actual.value);
    else complete(props.d,r,actual.value);
    counting.value=false;
  }catch(e){error.value=e instanceof Error?e.message:String(e)}
}
function finish(r: Run) {
  if (
    confirm(
      (outdated(props.d, r)
        ? "已有较新批次的配件只登记历史，其余按本批次确认。"
        : "按此批次更新对应配件的制作基准？") + label(r),
    )
  )
    complete(props.d, r);
}
function useRun(r: Run) {
  const changes = r.rows.filter(v=>v.received!==0).map(v=>({...v,...v.stock})).filter(
    (v) =>
      props.d[r.kind]?.[v.id]?.key !== v.key ||
      props.d[r.kind]?.[v.id]?.n !== v.n,
  );
  if (
    confirm(
      "将覆盖 " +
        changes.length +
        " 种配件的当前制作基准，按当时已备齐总量登记。请核实库存。\n" +
        changes.map((v) => v.title + " × " + v.n).join("\n"),
    )
  )
    adopt(props.d, r);
}
</script>
<template>
  <details class="studioBox" id="kitRuns" tabindex="-1" v-if="d.runs?.length">
    <summary>
      打样批次 · {{ d.runs.length }}　待确认
      {{ d.runs.filter((r) => !r.archive && !r.done).length }}
    </summary>
    <p>
      快捷确认使用同类最近待确认批次。请将未制作的旧批次标为作废。导出记录保留当时的印件内容和数量。
    </p>
    <details v-for="r in d.runs" :key="r.id" :open="expanded===r.id"
      @toggle="($event.target as HTMLDetailsElement).open ? (expanded=r.id,limit=40) : expanded===r.id && (expanded='')">
      <summary>
        {{ r.archive ? "归档" : r.done ? partial(r)?"部分实收":"已制作" : "待确认" }}　{{ label(r) }}
      </summary>
      <template v-if="expanded===r.id">
      <p>{{ r.config }}</p>
      <small v-if="outdated(d, r)"
        >重叠配件已有较新批次，补录只登记其历史</small
      >
      <button v-if="r.done && !r.archive && !counting" @click="useRun(r)">
        设为当前制作基准
      </button>
      <button v-if="!counting&&canRecount(d,r)" @click="begin(r)">登记缺件</button>
      <p v-if="counting">{{r.done?"填入当前剩余数量，差额会列入补打。":"填入本批实际收到的数量。未改动的项目按全数收到处理。"}} 同款有多种印面时，按 PDF 顺序从前往后计数。</p>
      <template v-for="v in r.rows.slice(0,limit)" :key="v.id">
        <label v-if="counting" class="countRow">
          <span>{{v.title}} · {{r.done?"现存":"实收"}} / {{maxCount(r,v)}}</span>
          <input type="number" min="0" :max="maxCount(r,v)" step="1" :value="actual.get(v.id)"
            @input="actual.set(v.id,($event.target as HTMLInputElement).valueAsNumber);error=''"/>
        </label>
        <p v-else>{{v.title}} × {{v.printed}}<span v-if="v.received!==undefined"> · 实收 {{v.received}}</span><span v-if="v.stock"> · 登记库存 {{v.stock.n}}</span></p>
      </template>
      <button v-if="limit<r.rows.length" @click="limit+=40">显示更多 · {{limit}} / {{r.rows.length}}</button>
      <template v-if="counting">
        <p v-if="error" role="alert">{{error}}</p>
        <div class="actions">
          <button @click="counting=false">取消登记</button>
          <button class="primary" @click="submit(r)">{{r.done?"保存现存数量":"确认实收数量"}}</button>
        </div>
      </template>
      <div class="actions" v-else-if="!r.done && !r.archive">
        <button @click="finish(r)">确认这一批</button
        ><button @click="begin(r)">部分确认</button><button @click="r.archive = true">作废</button>
      </div>
      </template>
    </details>
  </details>
</template>
<style scoped>
.countRow{display:grid;grid-template-columns:minmax(0,1fr) minmax(86px,25%);gap:8px;align-items:center;margin:8px 0;overflow-wrap:anywhere}
.countRow input{width:100%;min-width:0;min-height:44px}
p[role=alert]{color:#8a370f}
</style>
