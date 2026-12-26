<script setup lang="ts">
import { computed, ref, onMounted } from "vue";
import { tools } from "./model";
import { guides, glossary, paths } from "./guide";
const props = defineProps<{ tool?: number; muted: boolean; enabled:boolean }>();
const emit = defineEmits<{
  assist:[];
  close: [];
  go: [tool: number, anchor?: string];
  start: [lesson: number];
  toggle: [];
}>();
const modal = ref<HTMLDialogElement>(),
  query = ref(""),
  index = ref(props.tool ?? 0);
const shortcuts: [string,number,string,string,RegExp][] = [
 ["从灵感做创意原型",9,"idea","写下核心选择，调整卡牌、规则和起手配置。确认后创建一份可试玩的新作品。",/创意|灵感|原型|无声之桥/],
 ["打开相关知识",9,"knowledge","结合正在做的事，查看本地条目、设计情境与练习。",/知识|资料|方法|设计工具/],
 ["配件资产与版图复用",7,"parts","打开配件资产，收集单个标记、多款配件或一张版图。先核对配件与摆放，再确认是否带入版图。",/配件资产|复用|标记|版图|套用|板块/],
 ["行为资产与机制复用",11,"behavior","在机制编排里保存行动或阶段。跨作品使用前，先核对资源、牌堆和行动依赖。",/行为|机制资产|复用|阶段|资源映射/],
 ["自动试玩与平衡分析",11,"arena","为每个玩家分配策略。轮换座位检验先手优势，或只改一个数值，比较两组结果。",/平衡|策略|模拟|自动|玩家决策|先手|对照/],
 ["游戏家族",1,"family","锁定基础游戏，新建扩展或衍生作品。在组合预演里核对冲突。用资产更新改一份稿，用版本演进另存整个系列。制作交付可单独印扩展或替换旧版。",/游戏家族|系列|扩展包|基础游戏|组合|特典|冲突|版本演进|资产更新|制作交付|交付包|改版/],
 ["策略资产",11,"strategy","把玩家的行动偏好和权重收入个人库。在另一款游戏中映射同类资源、行动，再应用到指定玩家。",/策略|资产|玩家决策/],
 ["行动试验台",11,"experiment","先在机制编排里设计行动。用独立开局比较不同资源值，查明差一点时哪项条件会卡住。",/行动验证|单独验证|实验|试验|门槛/],
 ["局内回放",11,"play","在回合推演中选一个已走过的步骤，比较前后结果。回看不消耗手牌或资源。",/回放|历史步骤|复盘|局内/],
 ["整组复用与分层套用",8,"sets","把一副牌存进个人库。复制或引用整组，也可只用版式、公式或制作规格。",/整组|复用|套用|图层|牌组|制作规格|资产/],
 ["跨游戏复用卡牌",1,"assets","先在原稿存入个人库，再在另一稿中复制或引用。来源更新后，在「本稿引用」勾选要接收的修改。",/资产|复用|个人库|卡牌引用|更新引用|跨游戏/],
 ["发起手牌与设置手牌上限",11,"hand","选手牌来源，再填每人起手张数和上限。",/手牌|起手|发.*牌|手里|开局.*抽/],
 ["弃牌洗回与抽牌触发",11,"discard","先使用一个牌堆，再选择哪些弃牌可以洗回。",/弃牌|回收|洗牌|洗回|重洗|抽.*触发|触发/],
 ["行动中抽牌、补牌或出牌",11,"moves","选一个阶段，在行动中指定牌堆或要打出的牌。",/摸牌|补牌|抽牌|出牌|打出|行动|阶段/],
 ["共同失败条件",11,"loss","先添加共享资源，再设置失败界限。",/失败|全员|输掉|共享资源/],
 ["轮换起始玩家与总轮数",11,"rotate","让每轮的第一位玩家顺次变化。",/轮换|先手|首家|起始玩家|轮数|换.*玩家/],
 ["回合推演",11,"play","选择随机编号，逐步执行玩家行动。",/推演|模拟|试玩一局/],
 ["核对印件与导出 PDF",4,"","确认卡牌、标记和版图各自的输出范围。",/打印|补打|制作清单|pdf|印件/i],
 ["起手抽到目标牌的概率",3,"odds","选择牌堆中的目标牌，带入实际数量。",/概率|几率|抽中/],
];
const hits=computed(()=>query.value.trim()?shortcuts.filter(x=>x[4].test(query.value.trim()) || x[0].includes(query.value.trim())):[]);
const showKeys=computed(()=>(!query.value.trim() && props.tool!==undefined) || /快捷|键盘|操作|命令|属性|撤销|侧栏|分屏|专业|副视图|会话|布局|固定卡牌|定位|校样|翻页|资产|复用|F9/i.test(query.value));
const showPrint=computed(()=>/试印|分批|批次|1200|1,200|补页|补打|拼接|双面|校准|纸样|资料库|清单/.test(query.value));
const showBindings=computed(()=>/张数|公式|绑定|变量|批量|例外/.test(query.value));
const showConflict=computed(()=>/冲突|合并|外部|恢复|保存失败|窗口|隔离|导入中断/.test(query.value));
const showTransfer=computed(()=>/转化|转换|采纳|修改预览|行动草案|改牌|变更|写入/.test(query.value));
const showAI=computed(()=>props.enabled&&/ai|模型|密钥|助手|接入|润色|复盘/i.test(query.value));
const topic = computed(() => guides[index.value]);
const matches = (text: string) =>
  text.toLowerCase().includes(query.value.trim().toLowerCase());
const topics = computed(() =>
  tools
    .map((name, i) => ({ name, i }))
    .filter((t) => matches(t.name + guides[t.i].join(""))),
);
const terms = computed(() =>
  glossary
    .filter(([term, text]) => matches(term + text))
    .sort(
      (a, b) => Number(b[2] === index.value) - Number(a[2] === index.value),
    ),
);
onMounted(() => modal.value?.showModal());
function choose(i: number) {
  index.value = i;
  query.value = "";
  modal.value?.querySelector(".guideBody")?.scrollTo(0, 0);
}
</script>
<template>
  <dialog
    class="manual"
    aria-label="操作指南"
    ref="modal"
    @cancel.prevent="emit('close')"
  >
    <div class="bar">
      <h2>操作指南</h2>
      <button @click="emit('toggle')">
        {{ muted ? "显示随手提示" : "隐藏随手提示" }}</button
      ><button @click="emit('close')">关闭</button>
    </div>
    <input
      type="search"
      v-model="query"
      aria-label="搜索操作和术语"
      placeholder="想做什么？试试「抽牌」「打印」「随机种子」"
    />
    <div class="guideBody">
      <article class="topic" v-if="showConflict">
        <h3>项目导入中断怎么办？</h3>
        <p>先导出原稿和待恢复记录。检查磁盘空间与存储权限后重新检查。如果冲突仍在，确认文件已保存再隔离记录。用「打开文件」选完整记录，可恢复为独立副本，原稿不变。</p>
      </article>
      <article class="topic" v-if="showKeys">
        <b>各组件通用操作</b>
        <p>点标签栏「本页操作」或按 Ctrl / ⌘ + /，查找当前可用操作。Ctrl / ⌘ K 可搜索全部组件和草稿。</p>
        <p>按 F9 或点「专业分屏」，在批量表中点一行看卡面。「固定」保留一张对照牌，「布局」可换搭配、改停靠或单独导出布局。两个视图一起保存、撤销。按 F6 在两侧的输入位置之间切换。窄屏点「主视图」「副视图」切换。</p>
        <p>想在另一款游戏复用卡牌，可从「卡牌设计」打开「卡牌资产」，把当前牌存进个人库。在另一稿中选「复制」或「引用」。原牌有改动时先发布新版，再去使用它的文档勾选要接收的字段。</p>
        <p>配件和版图在「配件资产」中按层复用。要借用别的游戏的行动，请打开「行为资产」核对资源和牌堆，写入后在本地独立编辑。</p>
        <p>在卡牌校样输入卡名、牌堆或 #序号，回车选本页第一张。点「定位」跳到主表或画廊，筛选挡住目标时，可点「返回原筛选」。固定卡牌后点其他行，能同时对照两张牌。</p>
        <p>打开多份作品后可在启动台恢复上次会话。关闭标签会清除这份作品的临时撤销记录，保留草稿和已保存的版本。</p>
        <p>F4 收放属性，F8 切换专注。宽屏拖动属性栏左边缘，双击恢复默认宽度。键盘聚焦分隔条后用左右键调整，Enter 复位。</p>
        <p>选中画板对象、卡牌、板块、摆件或开局方案，离开输入框后按 Ctrl / ⌘ D 复制。试玩笔记中按 Ctrl / ⌘ Enter 记录本轮。</p>
        <p>Alt + ← / → 返回或前进。Ctrl / ⌘ Z 撤销，Shift + Ctrl / ⌘ Z 重做。输入框内优先编辑文字，按 Esc 收起面板。</p>
      </article>
      <article class="topic" v-if="showPrint"><b>从试样到正式制作</b>
        <p>大牌库可在「分批导出卡牌」中逐份导出。在打样批次中按实际制作结果逐批确认。选「按待制作分批」时，确认后剩余牌会重新分组。</p>
        <p>在制作清单打开「试印与校准」，先导出 100 mm 校准方框，再试印首张卡纸或一个配件。补打版图页码可填 1,3-4。试样和补页不记入批次。</p>
        <p>在启动台的设计资源库点「纸样」，把需要的步骤加入本次清单，再展开清单创建独立检查文档或导出 Markdown。</p>
        <button @click="emit('start',3)">跟着拼一张版图</button>
      </article>
      <article class="topic" v-if="showBindings"><b>让卡牌数量随设计变化</b>
        <p>卡牌属性中展开「绑定制作张数」，填入 人数*2 或自定义变量。直接改数量只影响该卡，用「恢复张数跟随」重新计算。开局方案单独指定的数量优先。</p>
        <p>在共享变量旁点「试改」看影响。批量设计中选中卡牌后可批量绑定，默认保护已有公式和例外。</p>
      </article>
      <article class="topic" v-if="showConflict"><b>两个窗口改了同一份草稿</b>
        <p>点「保存失败」后对照两份修改。合并会另存一份，双方都改过的字段保留本窗口内容。原稿仍在草稿库。缺少共同版本时，可仅另存本地稿。空间不足请导出救援副本。</p>
      </article>
      <article class="topic" v-if="showTransfer"><b>转化与预览</b>
        <p>选中画板对象或卡牌，点「转化与预览」。也可从试玩记录、规则选段、阶段行动和试算报告开始。取消时不改原稿。</p>
        <p>选「新增行动」后指定阶段、资源和变化。支付填负数，获得填正数。可在写入前试算两版，写入后可一次撤销。</p>
        <button @click="emit('go',0)">{{tool===undefined?'新建画板':'前往构思画板'}}</button>
      </article>
      <article class="topic" v-if="showAI"><b>设计助手 · 先选任务，再确认材料</b>
      <p>在设置中选择平台，测试文字回复。用组件里的建议问题开始，确认请求预览后发送。选中回复后可编辑、批准写入和撤销。</p>
      <button @click="emit('assist')">{{tool===undefined?'设置':'设计助手'}}</button></article>
      <article class="topic" v-for="[title,i,anchor,hint] in hits" :key="title">
        <small>{{tools[i]}} · 直接操作</small><p>{{hint}}</p>
        <button class="primary" @click="emit('go',i,anchor)">{{tool===undefined&&!['assets','sets','idea','knowledge','parts','behavior','strategy','family'].includes(anchor)?'新建文档 · ':''}}{{title}} ↗</button>
      </article>
      <template v-if="!query.trim()">
        <article class="topic">
          <small>{{ tools[index] }}</small>
          <h3>{{ topic[0] }}</h3>
          <ol>
            <li v-for="line in topic.slice(1)" :key="line">{{ line }}</li>
          </ol>
          <button class="primary" @click="emit('go', index)">
            {{
              tool === undefined
                ? "新建文档 · "
                : tool === index
                  ? "回到"
                  : "前往"
            }}{{ tools[index] }} ↗
          </button>
        </article>
        <h3>跟着做一遍</h3>
        <p>练习会新建独立草稿，内容可以继续使用。</p>
        <div class="paths">
          <button
            v-for="(route, i) in paths"
            :key="route.name"
            @click="emit('start', i)"
          >
            <b>{{ route.name }} ↗</b><small>{{ route.detail }}</small>
          </button>
        </div>
      </template>
      <h3 v-if="topics.length">{{ query.trim() ? "相关操作" : "所有组件" }}</h3>
      <div class="topics">
        <button v-for="v in topics" :key="v.i" @click="choose(v.i)">
          {{ v.name }}
        </button>
      </div>
      <h3 v-if="terms.length">这些词是什么意思？</h3>
      <details
        v-for="[term, text, i] in terms"
        :key="term"
        :open="!!query.trim()"
      >
        <summary>{{ term }}</summary>
        <p>{{ text }}</p>
        <button v-if="i >= 0" @click="choose(i)">
          查看{{ tools[i] }}步骤 ↗
        </button>
      </details>
      <p v-if="!showPrint && !showBindings && !showConflict && !showKeys && !showTransfer && !showAI && !hits.length && !topics.length && !terms.length">
        没找到这个说法。试试「卡牌」「金币」「开局」或「备份」。
      </p>
    </div>
  </dialog>
</template>
<style scoped>
.manual[open] {
  display: flex;
  flex-direction: column;
  width: min(670px, 95vw);
  height: min(760px, 90dvh);
  padding: clamp(12px, 3vw, 23px);
  border: 0;
  border-radius: 18px;
  color: var(--ink);
  gap: 12px;
}
.manual::backdrop {
  background: #142f2ba6;
}
.bar,
.topics {
  display: flex;
  gap: 6px;
  align-items: center;
  flex-wrap: wrap;
}
.bar h2 {
  margin: 0 auto 0 0;
  font-size: 19px;
}
.manual button {
  font-size: 13px;
  padding: 7px 10px;
}
.manual input {
  width: 100%;
  min-height: 42px;
  flex: none;
  margin: 0;
  background: #fafbf9;
}
.guideBody {
  overflow: auto;
  overscroll-behavior: contain;
  padding-right: 4px;
}
.topic + .topic {margin-top:8px}
.topic {
  background: #edf5ef;
  border: 1px solid #d6e7da;
  border-radius: 14px;
  padding: 16px;
}
.topic h3 {
  margin-top: 3px;
}
h3 {
  font-size: 16px;
  margin: 18px 0 8px;
}
ol {
  margin: 10px 0 14px;
  padding-left: 20px;
}
li {
  margin: 5px 0;
}
li::marker {
  font-weight: 700;
  color: #167159;
}
.paths {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(155px, 100%), 1fr));
  gap: 6px;
}
.paths button {
  text-align: left;
}
.paths small {
  display: block;
  color: #526d61;
}
details {
  border-top: 1px solid var(--line);
  padding: 10px 2px;
}
summary {
  cursor: pointer;
  font-weight: 600;
}
p {
  color: #496259;
  font-size: 14px;
  margin: 5px 0 10px;
}
</style>
