<script setup lang="ts">
import { damaged, browserWrite } from "./io";
import { versions as recoverable } from "./versions";
import { confirmLatest, snapshot, pendingRun } from "./production";
import Runs from "./Runs.vue";
async function recover(id: string) {
  try {
    for (const v of await recoverable(id)) {
      let d: Draft;
      try {
        d = imported(v.data);
      } catch {
        continue;
      }
      if (confirm("以新副本恢复 " + d.title + " · " + fmt(v.at) + "？")) {
        d.title += " · 恢复";
        open(d);
        return;
      }
    }
    notice.value = "没有选中可恢复版本，原文件已保留";
  } catch (e) {
    err(e);
  }
}
import { ruleIssue, synchronize } from "./design";
const Links = defineAsyncComponent(() => import("./Links.vue"));
const Tabletop = defineAsyncComponent(() => import("./Tabletop.vue"));
const folded = ref(localStorage.getItem("otgs.rail") === "1"),
  hideProps = ref(false),
  queryDraft = ref("");
watch(folded, (v) => localStorage.setItem("otgs.rail", v ? "1" : "0"));
const Play = defineAsyncComponent(() => import("./Play.vue"));
const Rules = defineAsyncComponent(() => import("./Rules.vue"));
const Analysis = defineAsyncComponent(() => import("./Analysis.vue"));
const Assistant = defineAsyncComponent(() => import("./Assistant.vue"));
const shelf = ref(false),
  Shelf = defineAsyncComponent(() => import("./ObjectShelf.vue"));
function jump(id: string) {
  shelf.value = false;
  const d = doc.value!,
    p = d.items.find((v) => v.id === id);
  if (p) p.kind === "card" ? selectCard(p) : locate(p);
  else if (d.atlas?.tiles.some((t) => t.id === id)) editTile(id);
  else go(4);
}
const assistantOpen = ref(false);
const Preflight = defineAsyncComponent(() => import("./Preflight.vue"));
const Extensions = defineAsyncComponent(() => import("./Extensions.vue"));
import Variables from "./Variables.vue";
import { amountOf, render } from "./variables";
import { printable } from "./stage";
const dropTarget = ref(-1);
const initialShape = ref<"card" | "square">("card");
function transfer(ids: string[], target: number) {
  const notes = printable(doc.value!).filter((p) => ids.includes(p.id));
  if (!notes.length) {
    notice.value = "请拖动允许输出的便签。";
    return;
  }
  initialShape.value = target === 7 ? "square" : "card";
  picked.value = notes.map((p) => p.id);
  prototyping.value = true;
}

import {
  nextTick,
  ref,
  watch,
  computed,
  defineAsyncComponent,
  onMounted,
} from "vue";
import {
  roles,
  tools,
  create,
  manifest,
  imported,
  piece,
  resolved,
  type Draft,
  type Piece,
} from "./model";
import { desktop, drafts, save, output } from "./io";
import type { Target } from "./layout";
import { clearImages } from "./draw";
const LayoutEditor = defineAsyncComponent(() => import("./LayoutEditor.vue"));
const FacePreview = defineAsyncComponent(() => import("./FacePreview.vue"));
const editing = ref<Target>();
const side = ref<"front" | "shared" | "back">("front");
const PrintOptions = defineAsyncComponent(() => import("./PrintOptions.vue"));

import Layers from "./Layers.vue";
import Inventory from "./Inventory.vue";
import Updates from "./Updates.vue";
import { invoke } from "@tauri-apps/api/core";
import icon from "../icon.svg";
import StudioMenu from "./StudioMenu.vue";
import Glyph from "./Glyph.vue";
import Harbor from "./Harbor.vue";
import { preferences } from "./workspace";
import { checkpoint, flushVersions } from "./versions";
import { flushWrites } from "./io";
import "./style.css";
if (desktop)
  import("@tauri-apps/api/window").then(({ getCurrentWindow }) => {
    const win = getCurrentWindow();
    win.onCloseRequested(async (event) => {
      event.preventDefault();
      try {
        if (doc.value) {
          journal();
          await save(doc.value);
        }
        await flushWrites();
        await flushVersions();
        await win.destroy();
      } catch (e) {
        err(e);
      }
    });
  });
import { currentSetup, initial, problem, describe, startCoins } from "./setup";
import { prune, connected } from "./network";
import { forest, bridge, workshop } from "./flow";
import { blank, tile, type Shape } from "./atlas";
const Batch = defineAsyncComponent(() => import("./Batch.vue"));
const Projects = defineAsyncComponent(() => import("./Projects.vue"));
const projects = ref(false);
function incorporate(group: Draft[]) {
  const ids = new Set(group.map((d) => d.id));
  docs.value = [...group, ...docs.value.filter((d) => !ids.has(d.id))];
  tabs.value = tabs.value.map((t) => group.find((d) => d.id === t.id) ?? t);
  for (const id of ids) sessions.delete(id);
}
const Atlas = defineAsyncComponent(() => import("./Atlas.vue")),
  AtlasKit = defineAsyncComponent(() => import("./AtlasKit.vue"));
const tileId = ref("");
function editTile(id: string) {
  tileId.value = id;
  go(7);
}
function promote(batch: Piece[], shape: Shape) {
  const d = doc.value!;
  const tiles = batch.map((p) => tile(shape, p));
  d.atlas ??= blank();
  d.atlas.tiles.push(...tiles);
  editTile(tiles[0].id);
}
const Resources = defineAsyncComponent(() => import("./Resources.vue"));
const resourcesOpen = ref(false);
function fromResource(m: import("./model").Method) {
  const d = create(9);
  d.title = m.name + " · 构思";
  d.methodDraft = m;
  resourcesOpen.value = false;
  open(d);
}
const Methods = defineAsyncComponent(() => import("./Methods.vue"));
const FlowLab = defineAsyncComponent(() => import("./FlowLab.vue"));
const Prototype = defineAsyncComponent(() => import("./Prototype.vue"));
const picked = ref<string[]>([]);
const prototyping = ref(false),
  focusBoard = ref(false);
function reveal(p: Piece) {
  const s = doc.value?.stage;
  if (s) s.hidden = s.hidden.filter((n) => n !== (p.layer || ""));
}
function locate(p?: Piece) {
  if (p) reveal(p);
  if (p) selected.value = p.id;
  focusBoard.value = !!p;
  go(0);
}
function generate(batch: Piece[]) {
  doc.value!.items.push(...batch);
  selected.value = batch[0].id;
  go(1);
}
function setRole(e: Event) {
  const p = current.value!,
    role = (e.target as HTMLSelectElement).value as keyof typeof roles;
  if (p.flow?.role === "pool" && role !== "pool") {
    const d = doc.value!;
    if (
      d.routes?.some((r) => r.from === p.id || r.to === p.id) &&
      !confirm("更改库存角色会移除关联转移规则，保留连线。继续吗？")
    ) {
      (e.target as HTMLSelectElement).value = "pool";
      return;
    }
    prune(d, p.id);
  }
  if (role) p.flow = { role, amount: role === "pool" ? 0 : null };
  else delete p.flow;
}
function setAmount(e: Event) {
  const el = e.target as HTMLInputElement,
    n = el.valueAsNumber;
  if (current.value!.flow!.binding) current.value!.flow!.override = true;
  current.value!.flow!.amount =
    Number.isInteger(n) && n >= 0 && n <= 9999 ? n : null;
  el.value = String(current.value!.flow!.amount ?? "");
}
const Config = defineAsyncComponent(() => import("./Config.vue"));
const Kit = defineAsyncComponent(() => import("./Kit.vue"));
const Board = defineAsyncComponent(() => import("./Board.vue"));
const docs = ref<Draft[]>([]),
  doc = ref<Draft>(),
  selected = ref(""),
  notice = ref(""),
  status = ref("正在读取"),
  input = ref<HTMLInputElement>(),
  busy = ref(false);
const desc = [
  "便签、连线与构思",
  "卡面、效果与数量",
  "编写规则与引用价格",
  "资源收支与起手概率",
  "A4 拼版与增量补打",
  "记录本轮问题与反馈",
  "人数、资源与用牌方案",
  "地形编辑、网格与拼版",
  "表格、CSV 与个人资料库",
  "头脑风暴与机制资料",
  "尺寸、摆放与开局图",
];
const current = computed(() =>
  doc.value?.items.find((p) => p.id === selected.value),
);
const source = computed(() =>
  current.value?.sourceId
    ? doc.value?.items.find((p) => p.id === current.value!.sourceId)
    : undefined,
);
const cards = computed(() => (doc.value ? manifest(doc.value) : []));
const pending = computed(() => cards.value.reduce((s, x) => s + x.n, 0));
const deck = ref(10),
  target = ref(2),
  draw = ref(2);
const chance = computed(() => {
  if (target.value > deck.value || draw.value > deck.value)
    return "请输入有效数量";
  let miss = 1;
  for (let i = 0; i < draw.value; i++)
    miss *= Math.max(0, deck.value - target.value - i) / (deck.value - i);
  return ((1 - miss) * 100).toFixed(2) + "%";
});
let undo: string[] = [],
  redo: string[] = [];
let before = "",
  timer = 0,
  revision = 0;
const fmt = (n: number) =>
  new Date(n).toLocaleString("zh-CN", { hour12: false });
function err(e: unknown) {
  notice.value = String(e);
}
onMounted(async () => {
  try {
    docs.value = await drafts();
    status.value = "本地草稿";
    if (desktop) await invoke("update_ready");
  } catch (e) {
    status.value = "读取异常";
    err(e);
  }
});
function persist(d: Draft) {
  clearTimeout(timer);
  const v = ++revision;
  status.value = "正在保存";
  save(d)
    .then(() => {
      if (v === revision) status.value = "已自动保存";
    })
    .catch((e) => {
      status.value = "保存失败，请导出 JSON";
      err(e);
    });
}
function journal() {
  const d = doc.value;
  if (!d) return;
  const s = JSON.stringify(d);
  if (s !== before) {
    const now = Date.now();
    if (now - (last.get(d.id) ?? 0) >= 120000) {
      last.set(d.id, now);
      checkpoint(d.id, before).catch((e) => {
        last.delete(d.id);
        err("无法保存历史版本 · " + String(e));
      });
    }
    undo.push(before);
    while (
      undo.length > 1 &&
      (undo.length > 60 || undo.reduce((s, x) => s + x.length, 0) > 12000000)
    )
      undo.shift();
    redo.length = 0;
    before = s;
  }
}
watch(
  doc,
  (value, previous) => {
    if (!doc.value || (value !== previous && JSON.stringify(value) === before))
      return;
    status.value = "待保存";
    clearTimeout(timer);
    timer = window.setTimeout(() => {
      if (doc.value) {
        journal();
        persist(doc.value);
      }
    }, 320);
  },
  { deep: true },
);
function history(back: boolean) {
  journal();
  const entry = (back ? undo : redo).pop();
  if (!entry) return;
  (back ? redo : undo).push(before);
  before = entry;
  doc.value = JSON.parse(entry);
  persist(doc.value!);
}
const mac = navigator.platform.includes("Mac");
const menu = ref<InstanceType<typeof StudioMenu>>();
const prefs = ref(preferences(localStorage.getItem("otgs.space")));
watch(
  prefs,
  (v) => {
    try {
      localStorage.setItem("otgs.space", JSON.stringify(v));
    } catch (e) {
      err(e);
    }
  },
  { deep: true },
);
const focus = ref(false);
const tabs = ref<Draft[]>([]);
const sessions = new Map<
  string,
  { undo: string[]; redo: string[]; selection: string }
>();
const last = new Map<string, number>();
function remember() {
  const d = doc.value;
  if (!d) return;
  journal();
  persist(d);
  docs.value = [d, ...docs.value.filter((x) => x.id !== d.id)];
  tabs.value = tabs.value.map((x) => (x.id === d.id ? d : x));
  sessions.set(d.id, { undo, redo, selection: selected.value });
}
function open(d: Draft) {
  inspect.value = -1;
  if (doc.value?.id === d.id) return;
  remember();
  const sync = synchronize(d, docs.value);
  const session = sessions.get(d.id);
  undo = session?.undo ?? [];
  redo = session?.redo ?? [];
  if (d.tool === 7) d.atlas ??= blank();
  tileId.value = "";
  focusBoard.value = false;
  doc.value = d;
  d.date = Date.now();
  if (!tabs.value.some((x) => x.id === d.id)) tabs.value.push(d);
  nextTick(() =>
    document
      .querySelector(".tabStrip .selected")
      ?.scrollIntoView({ block: "nearest", inline: "nearest" }),
  );
  before = JSON.stringify(d);
  selected.value =
    session?.selection ??
    ((d.tool === 1 ? d.items.find((p) => p.kind === "card") : d.items[0])?.id ||
      "");
  notice.value = sync.length ? "更新关联 · " + sync.join("、") : "";
  persist(d);
  clearImages();
}
function closeTab(id: string) {
  const i = tabs.value.findIndex((t) => t.id === id);
  if (doc.value?.id === id) {
    const other = tabs.value[i + 1] ?? tabs.value[i - 1];
    if (other) open(other);
    else home();
  }
  tabs.value = tabs.value.filter((t) => t.id !== id);
  sessions.delete(id);
}
function home() {
  if (!doc.value) return;
  remember();
  doc.value = undefined;
  focus.value = false;
  clearImages();
  notice.value = "";
}
function restore(d: Draft) {
  if (d.id !== doc.value?.id) return;
  d.date = Date.now();
  doc.value = d;
  selected.value = d.items[0]?.id ?? "";
  before = JSON.stringify(d);
  undo = [];
  redo = [];
  persist(d);
  notice.value = "已恢复，原内容保存在版本历史中";
}
function immediate() {
  if (!doc.value) return;
  journal();
  persist(doc.value);
}
function command(n: number) {
  if (doc.value) go(n);
  else open(create(n));
}
function toggle() {
  focus.value = !focus.value;
}
window.addEventListener("keydown", (e) => {
  if (e.isComposing || document.querySelector("dialog[open]")) return;
  const mod = e.ctrlKey || e.metaKey,
    k = e.key.toLowerCase();
  if (mod && k === "k") {
    e.preventDefault();
    menu.value?.show();
    return;
  }
  if (!doc.value) return;
  if (e.key === "F8" || (e.key === "Escape" && focus.value)) {
    e.preventDefault();
    toggle();
    return;
  }
  if (!mod) return;
  if (k === "s") {
    e.preventDefault();
    immediate();
    return;
  }
  if (k === "o") {
    e.preventDefault();
    home();
    return;
  }
  if (
    e.target instanceof HTMLElement &&
    e.target.closest("input,textarea,select,[contenteditable]")
  )
    return;
  if (k === "z" || k === "y") {
    e.preventDefault();
    history(k === "z" && !e.shiftKey);
  }
});
window.addEventListener("pagehide", () => {
  if (doc.value && !desktop)
    browserWrite(doc.value.id, JSON.stringify(doc.value));
});
const inspect = ref(-1);
const positions = new Map<string, number[]>();
function resizePanel(e: PointerEvent) {
  const el = e.currentTarget as HTMLElement;
  el.setPointerCapture(e.pointerId);
  el.onpointermove = (v) => {
    if (el.hasPointerCapture(v.pointerId))
      document.documentElement.style.setProperty(
        "--inspector",
        Math.max(210, Math.min(460, window.innerWidth - v.clientX)) + "px",
      );
  };
  el.onlostpointercapture = () => {
    el.onpointermove = null;
    try {
      localStorage.setItem(
        "studio.panel",
        document.documentElement.style.getPropertyValue("--inspector"),
      );
    } catch {}
  };
}
try {
  const w = localStorage.getItem("studio.panel");
  if (w && /^\d+px$/.test(w))
    document.documentElement.style.setProperty("--inspector", w);
} catch {}
function go(i: number) {
  const id = doc.value!.id;
  if (doc.value!.tool !== i) {
    positions.set(
      id + ":" + doc.value!.tool,
      ["main", "aside"].map((k) => document.querySelector(k)?.scrollTop ?? 0),
    );
    nextTick(() => {
      if (doc.value?.id === id && doc.value.tool === i)
        ["main", "aside"].forEach((k, n) => {
          const el = document.querySelector(k);
          if (el) el.scrollTop = positions.get(id + ":" + i)?.[n] ?? 0;
        });
    });
  }
  inspect.value = -1;
  const d = doc.value!;
  if (i === 6 && !d.setup) d.setup = initial(d.coins);
  if (i === 7) d.atlas ??= blank();
  d.tool = i;
  notice.value = "";
  if (i === 1 && current.value?.kind !== "card")
    selected.value = cards.value[0]?.p.id || "";
}
function add(x = 90, y = 80) {
  const d = doc.value!,
    c = d.tool === 1,
    p = piece(
      c ? "新卡牌" : "新想法",
      c ? "card" : "note",
      x + 12 * (d.items.length % 6),
      y + 12 * (d.items.length % 6),
    );
  reveal(p);
  d.items.push(p);
  selected.value = p.id;
}
function remove() {
  if (!confirm("从这份草稿移除当前对象和相关连线？")) return;
  const d = doc.value!;
  if (d.playIssue === selected.value) delete d.playIssue;
  prune(d, selected.value);
  d.items = d.items.filter((p) => p.id !== selected.value);
  d.links = d.links.filter((pair) => !pair.includes(selected.value));
  selected.value = "";
}
function connect(a: string, b: string) {
  const ls = doc.value!.links,
    i = ls.findIndex((pair) => pair.includes(a) && pair.includes(b));
  if (i >= 0) {
    const routes = doc.value!.routes,
      idx =
        routes?.findIndex((r) => connected(r.from, r.to) === connected(a, b)) ??
        -1;
    if (routes && idx >= 0) {
      if (!confirm("取消连线会一并移除这条转移规则。继续吗？")) return;
      routes.splice(idx, 1);
    }
    ls.splice(i, 1);
  } else ls.push([a, b]);
}
function num(e: Event, max = 9999) {
  const el = e.target as HTMLInputElement;
  const n = Math.max(1, Math.min(max, Math.round(+el.value || 1)));
  el.value = String(n);
  return n;
}
async function load(e: Event) {
  const el = e.target as HTMLInputElement,
    file = el.files?.[0];
  if (!file) return;
  try {
    open(imported(await file.text()));
  } catch (e) {
    err(e);
  } finally {
    el.value = "";
  }
}
async function exportDoc(
  ext: string,
  only = false,
  tokens = false,
  batch?: Piece[],
  shape = "card",
) {
  busy.value = true;
  notice.value = "";
  try {
    const original = doc.value!;
    if (ext === "md" && ruleIssue(original)) throw Error(ruleIssue(original));
    const d = JSON.parse(JSON.stringify(original)) as Draft;
    delete d.project;
    if (ext === "json" && d.media) {
      const used = new Set(
        [
          ...d.items,
          { layout: d.back },
          ...d.items.map((p) => ({ layout: p.back })),
          ...(d.atlas?.tiles ?? []),
          ...(d.templates ?? []),
        ].flatMap(
          (t) =>
            t.layout?.layers
              .filter((l) => l.kind === "image")
              .map((l) => l.text) ?? [],
        ),
      );
      for (const id of d.assets ?? []) used.add(id);
      for (const key of Object.keys(d.media))
        if (!used.has(key)) delete d.media[key];
    }
    if (batch) {
      delete d.press;
      d.items = batch.map((p) => ({ ...p, text: render(d, p.text, p.price) }));
      d.title += "-快速原型";
      delete d.setup;
      d.made = {};
    }
    const run =
      ext === "pdf" && !batch
        ? snapshot(
            d,
            tokens ? "tokenMade" : shape === "atlas" ? "tileMade" : "made",
            only,
          )
        : undefined;
    const bytes =
      ext === "pdf"
        ? shape === "atlas"
          ? await (await import("./print")).atlasPdf(d, only)
          : shape !== "card"
            ? await (await import("./print")).tiles(d, shape)
            : tokens
              ? await (await import("./print")).tokens(d, only)
              : await (await import("./print")).sheet(d, only)
        : ext === "md"
          ? resolved(d)
          : JSON.stringify(
              d,
              (key, value) => (key === "stockId" ? undefined : value),
              2,
            );
    if (
      await output(
        d.title +
          (shape === "atlas" ? "-板块与版图" : "") +
          (tokens ? "-标记" : "") +
          (only ? "-补打" : ""),
        ext,
        bytes,
      )
    ) {
      if (run && run.rows.length) {
        const live =
          doc.value?.id === original.id
            ? doc.value
            : (docs.value.find((v) => v.id === original.id) ?? original);
        (live.runs ??= []).unshift(run);
        if (doc.value !== live) await save(live);
      }
      notice.value = "已提交导出 · " + ext.toUpperCase();
    }
  } catch (e) {
    err(e);
  } finally {
    busy.value = false;
  }
}
function made() {
  const d = doc.value!;
  if (confirmLatest(d, "made")) return;
  if (!confirm("确认已制齐当前清单中的所有卡牌？后续补打将与当前版本比较。"))
    return;
  d.made = Object.fromEntries(
    cards.value.map(({ p, key, total }) => [p.id, { key, n: total }]),
  );
}
const issues = computed(() => doc.value?.items.filter((p) => p.issue) ?? []);
const linkedIssue = (id?: string) =>
  id ? doc.value?.items.find((p) => p.id === id) : undefined;
function issueStatus(e: Event) {
  const next = (e.target as HTMLSelectElement).value as Piece["issue"];
  if (next) current.value!.issue = next;
  else {
    delete current.value!.issue;
    if (doc.value!.playIssue === selected.value) delete doc.value!.playIssue;
  }
}
function play() {
  const d = doc.value!;
  if (d.playDraft?.trim()) {
    const issue = linkedIssue(d.playIssue);
    const current = d.sessions?.[0],
      session = current && !current.end ? current : undefined;
    const note =
      (session
        ? session.title +
          " · 第 " +
          session.events.filter((e) => e.name === "新回合").length +
          " 回合 · "
        : "") + d.playDraft.trim();
    session?.events.push({ at: Date.now(), name: note });
    d.plays.unshift({
      issueId: issue?.id,
      issueTitle: issue?.title,
      date: Date.now(),
      text: note,
      price: session?.price ?? d.price,
      configuration:
        session?.config ?? (d.setup ? describe(d.setup) : undefined),
    });
    d.playDraft = "";
  }
}
function duplicateCard(p: Piece) {
  const c = JSON.parse(JSON.stringify(p)) as Piece;
  c.id = crypto.randomUUID();
  c.title += " · 副本";
  c.x += 30;
  c.y += 30;
  delete c.sourceId;
  delete c.reference;
  doc.value!.items.push(c);
  selected.value = c.id;
}
function selectCard(p: Piece) {
  selected.value = p.id;
  go(1);
}
</script>
<template>
  <header :class="{ editing: doc }">
    <button class="brand" @click="home" aria-label="OpenTableGame Studio">
      <img :src="icon" alt="" /><span>OpenTableGame <b>Studio</b></span>
    </button>
    <template v-if="doc">
      <input class="name" aria-label="文档名" v-model="doc.title" />
      <div class="historyTools">
        <button title="撤销 · Ctrl / ⌘ Z" @click="history(true)">撤销</button
        ><button title="重做 · Ctrl / ⌘ Shift Z" @click="history(false)">
          重做
        </button>
      </div>
    </template>
    <span class="status">{{ desktop ? "本机" : "浏览器" }} · {{ status }}</span>
    <button
      class="quick"
      @click="menu?.show()"
      aria-label="命令面板"
      title="命令面板 · Ctrl / ⌘ K"
    >
      <Glyph :i="10" /><span>命令</span><kbd>{{ mac ? "⌘" : "Ctrl" }} K</kbd>
    </button>
    <button
      @click="menu?.show('工作空间')"
      aria-label="工作空间"
      title="工作空间"
    >
      <Glyph :i="11" /><span>工作空间</span>
    </button>
    <template v-if="doc">
      <button
        title="版本历史"
        aria-label="版本历史"
        @click="menu?.show('版本历史')"
      >
        <Glyph :i="12" />
      </button>
      <button
        title="跨文档引用"
        aria-label="跨文档引用"
        @click="menu?.show('跨文档引用')"
      >
        <Glyph :i="13" />
      </button>
      <button
        :aria-pressed="focus"
        title="专注模式 · F8"
        aria-label="专注模式"
        @click="toggle"
      >
        <Glyph :i="14" />
      </button>
      <button class="primary" @click="exportDoc('json')">导出 JSON</button>
    </template>
    <Updates v-if="desktop" :home="!doc" />
  </header>
  <Resources
    v-if="resourcesOpen"
    @close="resourcesOpen = false"
    @use="fromResource"
  />
  <StudioMenu
    ref="menu"
    :prefs="prefs"
    :docs="docs"
    :d="doc"
    @open="open"
    @go="command"
    @restore="restore"
    @home="home"
    @locate="locate"
    @focus="toggle"
    @save="immediate"
  />
  <Assistant
    v-if="doc && assistantOpen"
    :d="doc"
    :p="current"
    @close="assistantOpen = false"
  />
  <Shelf
    v-if="doc && shelf"
    :d="doc"
    @close="shelf = false"
    @jump="jump"
    @rules="
      shelf = false;
      go(2);
    "
  />
  <div v-if="doc" class="docTabs">
    <button
      title="收放导航"
      aria-label="收放导航"
      :aria-pressed="folded"
      @click="folded = !folded"
    >
      ☰
    </button>
    <div class="tabStrip">
      <div v-for="d in tabs" :key="d.id" :class="{ selected: d.id === doc.id }">
        <button :title="d.title" @click="open(d)">
          <Glyph :i="d.tool" /><span>{{
            (d.id === doc.id ? doc.title : d.title) || "未命名"
          }}</span></button
        ><button :aria-label="'关闭标签 ' + d.title" @click="closeTab(d.id)">
          ×
        </button>
      </div>
    </div>
    <button
      @click="home"
      aria-label="新建或打开文档"
      title="新建或打开文档 · Ctrl / ⌘ O"
    >
      ＋
    </button>
    <button @click="shelf = true">设计对象</button
    ><button @click="assistantOpen = true">设计助手</button
    ><button
      aria-label="显示属性"
      :aria-pressed="!hideProps"
      @click="hideProps = !hideProps"
    >
      {{ hideProps ? "展开属性" : "收起属性" }}
    </button>
    <small v-if="!prefs.active.includes(doc.tool)"
      >临时打开 · {{ tools[doc.tool] }}</small
    >
  </div>
  <div class="notice" role="alert" v-if="notice">
    {{ notice }} <button @click="notice = ''">关闭</button>
  </div>
  <section v-if="!doc" class="launch" :class="{ dense: prefs.compact }">
    <div class="intro">
      <div>
        <small>创作启动台</small>
        <h1>今天想设计什么？</h1>
        <div class="actions">
          <button class="primary" @click="input?.click()">导入 JSON</button
          ><button @click="resourcesOpen = true">设计资源库</button
          ><Inventory /><input
            ref="input"
            type="file"
            accept=".json"
            hidden
            @change="load"
          />
        </div>
      </div>
      <button class="sample" @click="open(create(0, true))">
        <Harbor /><span>示例 · 交易游戏</span><strong>雾港集市</strong
        ><em>打开可编辑副本　↗</em>
      </button>
    </div>
    <div class="line sectionTitle">
      <h2>新建文档</h2>
      <button @click="menu?.show('工作空间')">
        自定义组件　{{ prefs.active.length }} / {{ tools.length }}
      </button>
    </div>
    <div class="tiles">
      <button
        v-for="(t, i) in tools"
        v-show="prefs.active.includes(i)"
        :key="t"
        @click="open(create(i))"
      >
        <i><Glyph :i="i" /></i><b>{{ t }}</b
        ><span>{{ desc[i] }}</span>
      </button>
    </div>
    <div class="line sectionTitle">
      <h2>最近草稿</h2>
      <button @click="projects = true">项目与素材</button>
      <Projects
        v-if="projects"
        :docs="docs"
        @close="projects = false"
        @save="incorporate"
        @open="
          (d) => {
            projects = false;
            open(d);
          }
        "
      />
      <button @click="open(workshop())">示例 · 陶器工坊</button
      ><button @click="open(bridge())">示例 · 河谷造桥</button
      ><button @click="open(forest(true))">示例 · 林场建房</button>
    </div>
    <p class="hint" v-if="!desktop">
      草稿保存在此浏览器中，清除站点数据会删除本地内容。请定期导出 JSON 备份。
    </p>
    <article v-if="damaged.length">
      <strong>已隔离 {{ damaged.length }} 份无法读取的草稿，原件未改动</strong>
      <p v-for="id in damaged" :key="id">
        {{ id }} <button @click="recover(id)">从历史恢复副本</button>
      </p>
    </article>
    <p v-if="!docs.length" class="empty">
      打开组件开始创作，草稿会自动保存在这里。
    </p>
    <input
      v-if="docs.length > 3"
      type="search"
      aria-label="查找本地文档"
      v-model="queryDraft"
      placeholder="按标题或项目查找草稿"
    />
    <button
      class="row"
      v-for="d in docs.filter((v) =>
        (v.title + ' ' + (v.project?.name ?? ''))
          .toLowerCase()
          .includes(queryDraft.trim().toLowerCase()),
      )"
      :key="d.id"
      @click="open(d)"
    >
      <Glyph :i="d.tool" /><b>{{ d.title || "未命名" }}</b
      ><span
        >{{ d.project ? d.project.name + " · " : "" }}{{ tools[d.tool] }}</span
      ><small>{{ fmt(d.date) }}</small>
    </button>
  </section>
  <div
    v-else
    class="workspace"
    :key="doc.id"
    :class="{ focused: focus, dense: prefs.compact, folded, hideProps }"
  >
    <nav>
      <button class="back" aria-label="← 启动台" title="启动台" @click="home">
        ← <span>启动台</span>
      </button>
      <button
        v-for="(t, i) in tools"
        :key="t"
        v-show="prefs.active.includes(i) || doc.tool === i"
        :data-transfer="i === 1 || i === 7 ? i : undefined"
        :class="{ on: doc.tool === i, dropReady: dropTarget === i }"
        :title="t"
        :aria-label="t"
        :aria-current="doc.tool === i ? 'page' : undefined"
        @click="go(i)"
      >
        <Glyph :i="i === 10 ? 11 : i" /><span>{{ t }}</span>
      </button>
    </nav>
    <Board
      v-if="doc.tool === 0"
      :d="doc"
      :selected="current"
      :focus="focusBoard"
      @focused="focusBoard = false"
      @inspect="
        (i) => {
          go(3);
          inspect = i;
        }
      "
      @hover="dropTarget = $event"
      @transfer="transfer"
      @prototype="
        (ids) => {
          initialShape = 'card';
          picked = ids;
          prototyping = true;
        }
      "
      @select="(p) => (selected = p.id)"
      @connect="connect"
      @add="add"
    />
    <main v-else>
      <div class="line">
        <h2>{{ tools[doc.tool] }}</h2>
        <button v-if="doc.tool === 1" class="primary" @click="add()">
          ＋ 新卡牌</button
        ><button v-if="doc.tool === 2" @click="exportDoc('md')">
          导出 Markdown
        </button>
      </div>
      <Tabletop v-if="doc.tool === 10" :d="doc" @rules="go(2)" /><template
        v-if="doc.tool === 1"
        ><p v-if="!cards.length">新建卡牌，或在画板中选择便签转为卡牌。</p>
        <div class="actions" v-if="current?.kind === 'card'">
          <button @click="duplicateCard(current)">复制当前卡牌</button
          ><button @click="go(8)">批量调整</button
          ><button @click="go(4)">检查与制作</button>
        </div>
        <div class="deck">
          <button
            class="playing"
            :style="
              p.layout
                ? {
                    aspectRatio: p.layout.width + '/' + p.layout.height,
                    padding: '0',
                    overflow: 'hidden',
                    alignSelf: 'start',
                    display: 'block',
                    position: 'relative',
                  }
                : {}
            "
            :aria-label="p.layout ? p.title + ' × ' + p.n : undefined"
            v-for="{ p } in cards"
            :key="p.id"
            :class="{ active: current === p }"
            @click="selected = p.id"
          >
            <FacePreview v-if="p.layout" :d="doc" :p="p" /><template v-else
              ><i></i><b>{{ p.title }}</b
              ><span>{{ resolved(doc, p) }}</span></template
            ><small
              :style="
                p.layout
                  ? {
                      position: 'absolute',
                      bottom: '2px',
                      right: '2px',
                      background: '#fff9',
                      padding: '0 4px',
                    }
                  : {}
              "
              >× {{ p.n }}</small
            >
          </button>
        </div></template
      >
      <template v-if="doc.tool === 2">
        <textarea
          aria-label="规则正文"
          class="rules"
          v-model="doc.rules"
          placeholder="用 Markdown 编写规则。输入 {价格} 引用共享价格。"
        ></textarea>
        <Rules :d="doc" />
        <h3>替换变量后</h3>
        <article>{{ resolved(doc) }}</article></template
      >
      <template v-if="doc.tool === 3"
        ><Analysis :d="doc" /><Extensions :d="doc" /><FlowLab
          :inspect="inspect"
          :d="doc"
          @edit="locate"
        />
        <article>
          <h3>最多能交易几次？</h3>
          <label
            >起始金币<input
              type="number"
              :value="startCoins(doc)"
              @change="(currentSetup(doc) ?? doc).coins = num($event)"
          /></label>
          <p>每次支付 {{ doc.price }} 枚，无额外收入和借贷。</p>
          <strong>{{ Math.floor(startCoins(doc) / doc.price) }} 次</strong> ·
          剩余 {{ startCoins(doc) % doc.price }} 枚
        </article>
        <article>
          <h3>起手至少抽到 1 张目标牌</h3>
          <div class="line">
            <label
              >牌库总数<input
                type="number"
                :value="deck"
                @change="deck = num($event)" /></label
            ><label
              >目标牌<input
                type="number"
                :value="target"
                @change="target = num($event)" /></label
            ><label
              >抽取张数<input
                type="number"
                :value="draw"
                @change="draw = num($event)"
            /></label>
          </div>
          <p>随机洗牌，不放回抽取 · 临时计算</p>
          <strong>{{ chance }}</strong>
        </article></template
      >
      <Methods
        @issue="locate"
        v-if="doc.tool === 9"
        :d="doc"
        @board="
          (p) => {
            selected = p.id;
            go(0);
          }
        "
        @lab="go(3)"
      />
      <Batch
        v-if="doc.tool === 8"
        :d="doc"
        @kit="go(4)"
        @edit="(t) => (editing = t)"
      />
      <Atlas
        @layout="(t) => (editing = t)"
        v-if="doc.tool === 7 && doc.atlas"
        :d="doc"
        :initial="tileId"
        @kit="go(4)"
        @source="(id) => locate(doc!.items.find((p) => p.id === id))"
      />
      <Config v-if="doc.tool === 6" :doc="doc" @list="go(4)" />
      <template v-if="doc.tool === 4">
        <Kit
          :doc="doc"
          :busy="busy"
          @config="go(6)"
          @print="(only) => exportDoc('pdf', only, true)"
        />
        <AtlasKit
          v-if="doc.atlas?.tiles.length"
          :d="doc"
          :busy="busy"
          @edit="editTile"
          @print="(only) => exportDoc('pdf', only, false, undefined, 'atlas')"
        />
        <Preflight :d="doc" @edit="selectCard" @tile="editTile" /><Runs
          :d="doc"
        />
        <h3>卡牌</h3>
        <PrintOptions :d="doc" :rows="cards" />
        <p>默认 63 × 88 mm　·　按尺寸分批拼版　·　打印比例 100%</p>
        <button
          class="row"
          v-for="{ p, n, total } in cards"
          :key="p.id"
          @click="selectCard(p)"
        >
          <b
            >{{ p.title
            }}<small v-if="p.layout">
              · {{ p.layout.width }} × {{ p.layout.height }} mm</small
            ></b
          ><span>共 {{ total }} 张</span
          ><small>{{
            !total ? "本次不用" : n ? "待制作 " + n + " 张" : "已备齐"
          }}</small>
        </button>
        <p v-if="!cards.length">请先在卡牌设计中添加卡牌。</p>
        <div
          v-else-if="
            cards.some((c) => c.total) && !(doc.setup && problem(doc.setup))
          "
          class="actions"
        >
          <button class="primary" :disabled="busy" @click="exportDoc('pdf')">
            全部 PDF</button
          ><button :disabled="busy || !pending" @click="exportDoc('pdf', true)">
            仅补打 {{ pending }} 张</button
          ><button
            :disabled="busy || (!pending && !pendingRun(doc, 'made'))"
            @click="made"
          >
            确认全部制作完成
          </button>
        </div>
        <p>
          快捷确认按最近待确认的卡牌批次登记。没有待确认批次时可手动登记当前清单。
        </p></template
      >
      <template v-if="doc.tool === 5"
        ><Play :d="doc" />
        <p v-if="doc.setup">{{ describe(doc.setup) }}</p>
        <label v-if="issues.length"
          >关联试玩问题<select
            class="issuePick"
            :value="doc.playIssue ?? ''"
            @change="doc.playIssue = ($event.target as HTMLSelectElement).value"
          >
            <option value="">常规记录</option>
            <option v-for="p in issues" :key="p.id" :value="p.id">
              {{ p.area || "画板" }} · {{ p.title }} · {{ p.issue }}
            </option>
          </select></label
        >
        <textarea
          aria-label="试玩笔记"
          v-model="doc.playDraft"
          placeholder="哪一步卡住了？下次准备试什么？"
        ></textarea
        ><button
          @click="play"
          class="primary"
          :disabled="!doc.playDraft?.trim()"
        >
          记录本轮
        </button>
        <article v-for="v in doc.plays" :key="v.date">
          <small
            >{{ fmt(v.date) }}　·　当时共享价格 {{ v.price }}
            {{ v.configuration }}</small
          >
          <p>{{ v.text }}</p>
          <button
            v-if="linkedIssue(v.issueId)"
            @click="locate(linkedIssue(v.issueId))"
          >
            定位问题 · {{ v.issueTitle || "未命名" }} ↗</button
          ><small v-else-if="v.issueId"
            >原问题已移除 · {{ v.issueTitle }}</small
          >
        </article></template
      >
    </main>
    <LayoutEditor
      v-if="editing"
      :d="doc"
      :target="editing"
      :side="side"
      @close="
        editing = undefined;
        side = 'front';
      "
    />
    <Prototype
      v-if="prototyping"
      :picked="picked"
      :initial-shape="initialShape"
      :d="doc"
      :selected="selected"
      @close="prototyping = false"
      @generate="generate"
      @promote="promote"
      @print="(batch, shape) => exportDoc('pdf', false, false, batch, shape)"
    />
    <aside>
      <div
        class="resizePanel"
        title="拖动调整属性栏宽度"
        @pointerdown.prevent="resizePanel"
      ></div>
      <div id="tableInspector"></div>
      <template v-if="doc.tool === 9 || doc.tool === 5"
        ><h3>画板问题 · {{ issues.length }}</h3>
        <button v-for="p in issues" :key="p.id" @click="locate(p)">
          {{ p.issue }} · {{ p.area || p.title }} ↗
        </button>
        <p v-if="!issues.length">
          从设计方法生成便签，或选中画板对象设置试玩状态。
        </p>
        <hr
      /></template>
      <div class="inspectorName">
        <Glyph :i="doc.tool" />{{ tools[doc.tool] }} · 属性
      </div>
      <div id="batchLibrary"></div>
      <div id="tileInspector"></div>
      <Layers
        v-if="!doc.tool"
        :d="doc"
        :current="current"
        @clear="selected = ''"
      />
      <template v-if="current && doc.tool < 2"
        ><h3>{{ current.kind === "note" ? "便签" : "卡牌" }}属性</h3>
        <button
          v-if="current.kind === 'card'"
          class="primary"
          @click="editing = current"
        >
          视觉排版
        </button>
        <template v-if="current.kind === 'card'"
          ><button
            @click="
              side = 'shared';
              editing = current;
            "
          >
            共用牌背
          </button>
          <button
            @click="
              side = 'back';
              editing = current;
            "
          >
            单卡牌背
          </button>
          <p v-if="current.back || doc.back">
            {{ current.back ? "已单独设置牌背" : "跟随共用牌背" }} ·
            {{
              doc.press && doc.press.flip !== "single"
                ? "双面输出"
                : "制作清单中可开启双面"
            }}
          </p></template
        >
        <button v-if="current.reference" @click="menu?.show('跨文档引用')">
          管理引用 ↗</button
        ><button v-if="source" @click="locate(source)">
          定位来源 · {{ source.title || "未命名" }}</button
        ><small v-else-if="current.sourceId">来源已移除，保留当前卡面</small>
        <label>名称<input v-model="current.title" /></label
        ><label
          >内容<textarea
            v-model="current.text"
            placeholder="描述效果或想法"
          ></textarea>
        </label>
        <template v-if="!doc.tool"
          ><label
            >试玩状态<select :value="current.issue || ''" @change="issueStatus">
              <option value="">普通对象</option>
              <option>待验证</option>
              <option>需调整</option>
              <option>已解决</option>
            </select></label
          >
          <button
            v-if="current.issue"
            @click="
              doc.playIssue = current.id;
              go(5);
            "
          >
            记录关联试玩
          </button>
          <p
            v-for="v in doc.plays.filter((v) => v.issueId === selected)"
            :key="v.date"
          >
            {{ fmt(v.date) }} · {{ v.text }}
          </p></template
        >
        <button @click="current.text += '{价格}'">＋ 引用价格</button>
        <button
          class="primary"
          v-if="current.kind === 'note'"
          @click="
            current.kind = 'card';
            go(1);
          "
        >
          转为卡牌
        </button>
        <template v-else
          ><label
            >制作数量<input
              type="number"
              :value="current.n"
              @change="current.n = num($event, 99)"
          /></label>
          <label v-if="current.text.includes('{价格}')"
            >卡牌价格 · {{ current.price === null ? "跟随共享" : "仅此卡"
            }}<input
              type="number"
              :value="current.price ?? doc.price"
              @change="current.price = num($event)"
          /></label>
          <button v-if="current.price !== null" @click="current.price = null">
            恢复共享价格
          </button></template
        >
        <template v-if="!doc.tool">
          <label
            >机制角色<select
              :value="current.flow?.role ?? ''"
              @change="setRole"
            >
              <option value="">自由构思</option>
              <option v-for="(t, k) in roles" :key="k" :value="k">
                {{ t }}
              </option>
            </select></label
          >
          <label v-if="current.flow"
            >{{ roles[current.flow.role] }}数量<input
              type="number"
              min="0"
              max="9999"
              placeholder="0 到 9999 的整数"
              :value="amountOf(doc, current)"
              @change="setAmount"
          /></label>
          <p v-if="current.flow?.binding">
            {{ current.flow.binding }} ·
            {{ current.flow.override ? "局部覆盖" : "跟随公式" }}
          </p>
          <p v-if="current.flow?.role === 'pool'">
            连接两个库存后，可在设计实验室设置转移方向、门槛与概率。
          </p>
          <button v-if="current.flow" @click="go(3)">
            分析资源收支 ↗
          </button></template
        >
        <button class="danger" @click="remove">移除对象</button>
        <hr
      /></template>
      <div v-if="doc.setup">
        <h3>当前开局</h3>
        <p>
          {{ currentSetup(doc)?.name }} ·
          {{ currentSetup(doc)?.players }} 人<br />每人
          {{ startCoins(doc) }} 枚金币
        </p>
        <button v-if="doc.tool !== 6" @click="go(6)">编辑开局方案</button>
        <p v-if="doc.tool === 2">
          规则中可输入 {人数}、{起始金币}，随当前开局变化。
        </p>
        <hr />
      </div>
      <Links v-if="doc.project" :d="doc" :docs="docs" />
      <h3>共享变量</h3>
      <label
        >交易价格 · 金币<input
          type="number"
          :value="doc.price"
          @change="doc.price = num($event)"
      /></label>
      <p>修改后更新文档内引用 {价格} 的规则和卡牌，保留单卡特价。</p>
      <Variables
        :key="doc.tool + '-' + selected"
        :d="doc"
        :p="doc.tool < 2 ? current : undefined"
      />
      <p v-if="!doc.tool">
        拖动便签到左侧卡牌或版图入口，可预览并制作配件。 Shift
        加点选可多选、整体拖动或分组。拖动空白平移，滚轮缩放。双击空白添加便签。选中对象后点连线，再选另一个对象。
      </p>
    </aside>
  </div>
</template>
