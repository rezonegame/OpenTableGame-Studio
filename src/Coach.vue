<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from "vue";
import type { Draft, Piece } from "./model";
import { guides, paths } from "./guide";
const props = defineProps<{
  d: Draft;
  current?: Piece;
  section:number;
  lesson: number;
  compact: boolean;
  suggestion:{key:string;title:string;reason:string};
}>();
const emit = defineEmits<{
  help: [];
  knowledge: [];
  dismiss: [];
  complete: [];
  go: [tool: number];
  focus: [target: string];
  compare: [];
  convert: [];
}>();
const bar = ref<HTMLElement>();
let resize: ResizeObserver;
onMounted(() => {
  resize = new ResizeObserver(() => {
    if (bar.value)
      document.documentElement.style.setProperty(
        "--coach",
        bar.value.offsetHeight + "px",
      );
  });
  resize.observe(bar.value!);
});
onUnmounted(() => {
  resize?.disconnect();
  document.documentElement.style.removeProperty("--coach");
});
type Tip = { n: number; text: string; label: string; run: () => void };
function go(n: number, text: string, label: string, tool: number): Tip {
  return { n, text, label, run: () => emit("go", tool) };
}
function show(n: number, text: string, label: string, target: string): Tip {
  return { n, text, label, run: () => emit("focus", target) };
}
function end(n: number, text: string): Tip {
  return { n, text, label: "完成练习", run: () => emit("complete") };
}
const tip = computed<Tip>(() => {
  const d = props.d,
    t = d.tool;
  if(props.lesson===3){
    const a=d.atlas;
    if(d.runs?.some(r=>r.kind==="tileMade"))
      return end(3,"打开 PDF，按 100% 打印。让 R1 C1 与 R1 C2 的 6 mm 重叠区对齐，粘成一张版图。");
    if(!a || a.tiles.length<2)return {n:0,text:"练习材料已更改。可从操作指南重新开始，当前作品会保留。",label:"打开指南",run:()=>emit("help")};
    if(!a.square.includes(a.tiles[0].id)){
      if(t!==7)return go(0,"先回到方形版图。","回到版图",7);
      return show(0,"选「港口」，点一个空格。浅黄色格子是玩家的出发点。","找到首格","port");
    }
    if(!a.square.includes(a.tiles[1].id)||a.square.some(id=>!id)){
      if(t!==7)return go(1,"回版图补齐海面。","回到版图",7);
      return show(1,"选「海面」，再点「填充空格」。若已经铺满，点击任一多余的港口改成海面。","找到海面","sea");
    }
    if(t!==4)return go(2,"到制作清单展开「查看拼接」，核对行列和重叠位置。","去制作清单",4);
    return show(3,"展开「查看拼接」，按从左到右的次序核对，再点「板块与版图 PDF」。","找到版图 PDF","atlas-pdf");
  }
  if (props.lesson === 0) {
    const first = d.items[0];
    const p = d.items.find(item => item.kind === "card" && item.sourceId === first?.id) ?? first;
    if (!p)
      return go(0, "练习对象已移除。回画板加一张便签即可继续。", "去画板", 0);
    if (p.kind === "note") {
      if (t !== 0) return go(0, "先回画板写下第一张牌的效果。", "回画板", 0);
      if (!p.title.trim() || p.title === "新想法" || !p.text.trim())
        return show(
          0,
          "点便签标题改成「伐木」，在内容里写「获得 2 木材」。",
          "定位便签",
          "note",
        );
      return {
        n: 1,
        text: "点「转为卡牌」，核对预览后确认。原便签会留在画板上。",
        label: "转为卡牌",
        run: () => emit("convert"),
      };
    }
    if (d.runs?.some((r) => r.kind === "made"))
      return end(
        3,
        "纸样已导出。实际打印时选 100%，拿到成品后再确认制作完成。",
      );
    if (p.n !== 3) {
      if (t !== 1)
        return go(2, "回卡牌设计修改第一张牌的制作数量。", "去卡牌设计", 1);
      return show(
        2,
        "把「制作数量」改为 3，点输入框外确认。同一张牌只需设计一次。",
        "修改张数",
        "copies",
      );
    }
    if (t !== 4)
      return go(
        3,
        "现在要印 3 张相同的牌，去制作清单查看排版。",
        "去制作清单",
        4,
      );
    return show(
      3,
      "点「全部 PDF · 仅卡牌」保存纸样。导出只生成文件，不会直接打印。",
      "找到全部 PDF",
      "pdf",
    );
  }
  if (props.lesson === 1) {
    if (d.plays.length)
      return end(
        3,
        "记录已保存在这份练习文档里。下次可以改变一个行动，再比较结果。",
      );
    if (d.sequence?.run?.choices.length) {
      if (t !== 5)
        return go(
          3,
          "已经走完一步。想想这个决定改变了哪种资源，把发现记下来。",
          "去写试玩笔记",
          5,
        );
      return show(
        3,
        "写下变化，例如「入夜消耗了灯油」，再点「记录本轮」。",
        "写笔记",
        "play",
      );
    }
    if (t === 2)
      return go(
        0,
        "六夜里要守住灯火。先读规则，再看每一夜如何拆成阶段。",
        "看阶段",
        11,
      );
    if (t !== 11) return go(1, "到机制编排试走一轮。", "去机制编排", 11);
    if (!d.sequence?.run)
      return show(
        1,
        "点「回合推演」，再点「开始推演」。你将替玩家选择行动。",
        "打开回合推演",
        "simulation",
      );
    return show(
      2,
      "第一步是全桌共同的入夜阶段。点「消耗灯油」，观察灯火数量。",
      "定位行动",
      "move",
    );
  }
  if (props.lesson === 2) {
    if (d.plays.some((p) => p.configuration === "多方案对照")) {
      if (t !== 5)
        return go(
          2,
          "两种人数的结果已保存。去试玩记录查看哪种方案更容易失败。",
          "看记录",
          5,
        );
      return end(
        2,
        "把结果当作真人试玩的问题，例如「四个人一起守灯会更容易吗？」",
      );
    }
    if (t !== 6)
      return go(0, "到开局配置看看两种人数的初始资源。", "看开局", 6);
    return {
      n: 0,
      text: "比较双人和四人开局。点「对照试算」，看完结果后点「存入试玩记录」。",
      label: "对照开局",
      run: () => emit("compare"),
    };
  }
  let text: string = guides[t][1];
  if (t === 0 && props.current?.kind === "note" && props.current.text.trim())
    text =
      "想把这条想法变成一张牌？点「转为卡牌」，核对后确认。原便签会保留。";
  if (t === 1 && props.current?.kind === "card")
    text =
      "选中卡牌后，点" +
      (props.compact ? "「属性」" : "右侧") +
      "的「视觉排版」改卡面。相同的牌只需调整制作数量。";
  if (t === 11 && d.sequence)
    text = props.section===2 ? "轮到谁就由谁选择行动。按钮不可用时，先看缺少的牌或资源。"
      : props.section===4 ? "先跑一组，看看换座后谁更常赢。点「看决策」可逐步核对每个玩家的选择。"
      : props.section===3 ? "先用少量对局找出卡住的阶段，调整规则后沿用同一种子复测。"
      : props.section===1 && d.sequence.resources.length ? "起始手牌是每人发几张，上限是最多持有几张。全桌共享的资源可设置共同失败条件。"
      : !d.sequence.resources.length ? "先添加资源，例如每人持有的金币或全桌共用的水位。"
      : !d.sequence.phases.some(p=>p.moves.length||p.bid) ? "在「阶段与行动」添加一个行动，设定要支付和获得的资源。"
      : "选阶段，设定每次行动的支付与收益。点「回合推演」亲自试一轮。";
  if (
    t === 4 &&
    !d.items.some((p) => p.kind === "card") &&
    !d.atlas?.tiles.length
  )
    return go(
      0,
      "准备印卡牌？先添加一张卡，回来就能看到它的数量和尺寸。",
      "去做卡牌",
      1,
    );
  return { n: 0, text, label: "看步骤", run: () => emit("help") };
});
</script>
<template>
  <div ref="bar" class="coach" :class="{ lesson: lesson >= 0 }">
    <b v-if="lesson >= 0"
      >{{ tip.n + 1 }} / {{ paths[lesson].steps.length }}　{{
        paths[lesson].steps[tip.n]
      }}</b
    >
    <span v-else class="marker" aria-hidden="true">✦</span>
    <span class="hintText" aria-live="polite">{{ tip.text }}</span>
    <button v-if="lesson<0 && !compact" class="knowledgeTip" :title="suggestion.reason" @click="emit('knowledge')">相关知识 · {{suggestion.title}}</button>
    <button :class="{ primary: lesson >= 0 }" @click="tip.run()">
      {{ tip.label }} →
    </button>
    <button
      :aria-label="lesson >= 0 ? '退出练习' : '隐藏随手提示'"
      :title="
        lesson >= 0 ? '退出练习，保留草稿' : '隐藏提示，可在操作指南中重新开启'
      "
      @click="emit('dismiss')"
    >
      ×
    </button>
  </div>
</template>
<style scoped>
.coach {
  display: flex;
  align-items: center;
  gap: 10px;
  background: #fff8e9;
  color: #63471e;
  padding: 5px 16px;
  border-bottom: 1px solid #e8dfce;
  font-size: 13px;
}
.coach.lesson {
  background: #e5f3ed;
  color: #184e41;
  border-color: #c7e3d8;
}
.hintText {
  flex: 1;
  line-height: 1.45;
}
.marker {
  font-size: 18px;
  color: #99641d;
}
.coach button {
  font-size: 13px;
  min-height: 30px;
  padding: 3px 9px;
  flex: none;
}
.coach button:not(.primary) {
  color: inherit;
  background: transparent;
  border-color: transparent;
}
.coach .knowledgeTip:not(.primary) {color:#185c50;font-weight:600;border-left:1px solid #e4d8bf;border-radius:0}
.coach button:hover {
  text-decoration: underline;
}
@media (max-width: 680px) {
  .coach {
    padding: 5px 7px;
    gap: 3px 6px;
    flex-wrap: wrap;
    font-size: 12px;
  }
  .coach b {
    width: 100%;
  }
  .coach button {
    min-height: 34px;
    padding: 3px 5px;
  }
  .marker {
    display: none;
  }
}
</style>
