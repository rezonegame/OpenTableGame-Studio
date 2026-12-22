<script setup lang="ts">
import { reconcile } from "./reconcile";
import { localStorage, previewVersion } from "./storage";
import { useWorkspace } from "./useWorkspace";
import { isTool, toolTone, toolGlyph, toolById } from "./catalog";
import { trialDraft } from "./handoff";
import Launchpad from "./Launchpad.vue";
import WorkspaceRail from "./WorkspaceRail.vue";
const writtenIndex=ref<number>();
const methodRevision=ref(0);
const freshNote=ref(false);
const inventoryPanel=ref<InstanceType<typeof Inventory>>();
import { mergeBase, readLatest, saveGroup, damaged, browserWrite, pendingGroups, type PendingGroup } from "./io";

import CardLots from "./CardLots.vue";
import { confirmLatest, snapshot, pendingRun, restrictRun, type CardLot } from "./production";
import KitCards from "./KitCards.vue";
import Runs from "./Runs.vue";
const Recovery=defineAsyncComponent(()=>import("./Recovery.vue"));
const recoveryId=ref("");
const importFile=ref<File>();
import { ruleIssue } from "./design";
import { useDocumentSession, type Failure } from "./useDocumentSession";
const Links = defineAsyncComponent(() => import("./Links.vue"));
const Tabletop = defineAsyncComponent(() => import("./Tabletop.vue"));
function preference(key:string){
  try{return localStorage.getItem(key)}catch{return null}
}
const folded = ref(preference("otgs.rail") === "1"), hideProps = ref(false);
watch(folded, (v) => {try{localStorage.setItem("otgs.rail",v?"1":"0")}catch{}});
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
import { beacons } from "./beacons";
import { openingChance, pileName, stacks } from "./engine";
const SequencePanel = defineAsyncComponent(() => import("./Sequence.vue")),
  Review = defineAsyncComponent(() => import("./Review.vue"));
const review = ref(false),
  cardQuery = ref(""),
  cardGroup = ref(""),
  cardScale = ref(164),
  cardRows = ref(false),
  pendingOnly = ref(false);
const ruleMode = ref(0),
  ruleInput = ref<HTMLTextAreaElement>();
import type {Mode} from "./aiWorkspace";
const AssistantHint=defineAsyncComponent(()=>import("./AssistantHint.vue"));
const assistantOpen=ref(false), assistantSettings=ref(false), assistantStarter=ref(false), assistantReport=ref("");
const enabled=ref(false), assistance=ref<Mode>("情境辅助");
try{
 enabled.value=localStorage.getItem("otgs.ai.enabled")==="1";
 if(enabled.value) assistance.value=JSON.parse(localStorage.getItem("otgs.ai.config")||"{}").mode??"情境辅助";
}catch{}
const showHints=computed(()=>enabled.value&&assistance.value!=="静默辅助"&&!focus.value);
function showAssistant(settings=false,starter=false,report=""){
 if(!settings&&!enabled.value)return;
 assistantSettings.value=settings||!doc.value;
 assistantStarter.value=starter;
 assistantReport.value=report;
 assistantOpen.value=true;
}
import type {Source,Preview,Destination} from "./transfer";
const Transfer=defineAsyncComponent(()=>import("./Transfer.vue"));
const conversion=ref<Source>();
function fromObject(p?:Piece){
 if(!p)return;
 conversion.value={label:"来自"+(p.kind==="note"?"便签":"卡牌")+" · "+p.title,title:p.title,text:p.text||p.title,
   object:p,to:p.kind==="note"?"新增卡牌":"追加规则"};
}
function fromText(label:string,text:string,to:Destination,origin?:Draft["plays"][number]){
 conversion.value={label,text,to,feedback:origin,issueId:origin?.issueId,issueTitle:origin?.issueTitle};
}
function commitTransfer(plan:Preview){
 const d=doc.value;
 if(!d||!conversion.value)return;
 journal();
 Object.assign(d,plan.patch);
 conversion.value=undefined;
 assistantOpen.value=false;
 compareOpen.value=false;
 if(plan.to==="新增行动")editMove(plan.stage,plan.action);
 else if(plan.to==="新增板块")editTile(plan.id);
 else if(plan.to==="追加规则"){
   ruleMode.value=0;
   go(2);
   nextTick(()=>{
    const box=ruleInput.value;
    if(box){box.focus();box.setSelectionRange(box.value.length,box.value.length);box.scrollTop=box.scrollHeight;}
   });
 }else{
   const p=d.items.find(v=>v.id===plan.id)!;
   if(p.kind==="card"){clearFilters();selectCard(p);}
   else locate(p);
 }
 journal();
}
function prepareSequence(){
 conversion.value=undefined;
 assistantOpen.value=false;
 compareOpen.value=false;
 go(11);
}
const Preflight = defineAsyncComponent(() => import("./Preflight.vue"));
const Extensions = defineAsyncComponent(() => import("./Extensions.vue"));
import { editCount, countResult } from "./variables";
import CountBinding from "./CountBinding.vue";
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
  toRaw, shallowReactive, shallowRef,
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
  validateDraft,
  imported,
  piece,
  resolved,
  type Draft,
  type Piece,
} from "./model";
import { useCardRows } from "./cardRows";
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
import PortableUpdates from "./PortableUpdates.vue";
import { invoke } from "@tauri-apps/api/core";
import icon from "../icon.svg";
import StudioMenu from "./StudioMenu.vue";
import Glyph from "./Glyph.vue";
import Harbor from "./Harbor.vue";
import { checkpoint, flushVersions } from "./versions";
import { flushWrites } from "./io";
import "./style.css";
import "./compact.css";
import "./onboarding.css";
import "./polish.css";
import "./studio.css";
import "./workspace110.css";
import "./studioTheme.css";
import "./desk.css";
import { useDesk } from "./useDesk";
import { editorContext, carryContext, releaseContext } from "./editorContext";
const DeskPane = defineAsyncComponent(() => import("./DeskPane.vue"));
import Coach from "./Coach.vue";
import { paths } from "./guide";
const Guide = defineAsyncComponent(()=>import("./Guide.vue"));
const ProfileAudit = defineAsyncComponent(()=>import("./ProfileAudit.vue"));
const guideOpen=ref(false), compareOpen=ref(false), lesson=ref(-1);
const muted=ref(preference("otgs.hideHints")==="1");
function setMuted(value:boolean){
  muted.value=value;
  try{localStorage.setItem("otgs.hideHints",value?"1":"0")}catch{}
}
function help(){
  drawer.value="";
  guideOpen.value=true;
}
const lessonState=ref(paths.map((_,i)=>{
  try{return localStorage.getItem("otgs.course."+i)??""}catch{return ""}
}));
const completedLessons=ref(paths.map((_,i)=>{
  try{return localStorage.getItem("otgs.completed."+i)==="1" || lessonState.value[i]==="done"}catch{return false}
}));
function trackLesson(i:number,value:string){
  lessonState.value[i]=value;
  try{localStorage.setItem("otgs.course."+i,value)}catch{}
}
function continueLesson(i:number){
  const prior=docs.value.find(d=>d.id===lessonState.value[i]);
  if(prior)open(prior);
  else learn(i);
}
function learn(i:number){
  guideOpen.value=false;
  const d=i===3 ? create(7) : i===0 ? create(0) : beacons();
  d.title="练习 · "+paths[i].name;
  d.tool=[0,2,6,7][i];
  if(i===3){
    const harbor=tile("square"),sea=tile("square");
    Object.assign(harbor,{title:"港口",color:"#ffe5b6",n:0});
    Object.assign(sea,{title:"海面",color:"#d1e6f4",n:0});
    d.atlas={...blank(),grids:{square:{cols:6,rows:4,size:40}},tiles:[harbor,sea]};
  }
  open(d);
  lesson.value=i;
  trackLesson(i,d.id);
  try{localStorage.setItem("otgs.lesson."+d.id,String(i))}catch{}
}
function dismissCoach(completed=false){
  if(lesson.value<0){setMuted(true);return}
  if(completed){
    completedLessons.value[lesson.value]=true;
    try{localStorage.setItem("otgs.completed."+lesson.value,"1")}catch{}
    trackLesson(lesson.value,"done");
  }
  else if(lessonState.value[lesson.value]===doc.value?.id)trackLesson(lesson.value,"");
  if(doc.value)try{localStorage.removeItem("otgs.lesson."+doc.value.id)}catch{}
  lesson.value=-1;
}
const sequenceTab=ref(0);
const destination=ref<{anchor:string}>();
function fromGuide(i:number,anchor?:string){
  guideOpen.value=false;
  if(anchor==="assets"){showLibrary();return}
  if(anchor==="parts"||anchor==="behavior"){showSpecialty(anchor);return}
  if(anchor==="experiment"){experiment();return}
  if(anchor==="sets"){showSets();return}
  if(anchor==="idea"){ideaFromSelection();return}
  if(anchor==="knowledge"){showResources(true);return}
  if(doc.value)go(i);
  else startTask(i);
  if(anchor)destination.value={anchor};
  if(anchor==="odds") nextTick(()=>document.getElementById("odds")?.focus());
}
function startTask(tool:number){
  if(!isTool(tool))return;
  open(create(tool));
  freshNote.value=tool===0;
  if(tool===2)nextTick(()=>ruleInput.value?.focus());
}
function convertFirst(){ fromObject(doc.value?.items[0]); }
function showDirectory(){drawer.value="";menu.value?.show()}
const AssetDesk = defineAsyncComponent(()=>import("./AssetDesk.vue"));
type Specialty="parts"|"behavior";
const assetDesk=ref<{id:string;file?:File;temp?:Draft;sets?:string[];category?:Specialty;focusId?:string;collect?:boolean}>();
const atlasEditor=ref<{locate(id:string):void}>();
const sequenceEditor=ref<{locateBehavior(id:string):void}>();
const ActionBench=defineAsyncComponent(()=>import("./ActionBench.vue"));
const testingAction=ref<{doc:string;stage:number;action:number}>();
function experiment(stage=0,action=0){
  if(doc.value?.sequence)testingAction.value={doc:doc.value.id,stage,action};
  else if(doc.value)go(11);
  else startTask(11);
}
const libraryRevision=ref(0);
function showLibrary(p?:Piece, file?:File){
  const temp=doc.value ? undefined : create(1);
  if(temp){temp.items=[];temp.title="从资产新建";}
  drawer.value="";
  journal();
  assetDesk.value={id:(p??current.value)?.id??"",file,temp};
}
function showSets(ids:string[]=[],file?:File){
  showLibrary(undefined,file);
  if(assetDesk.value)assetDesk.value.sets=ids;
}
function showSpecialty(category:Specialty,focusId?:string,file?:File,collect=false){
  showLibrary(undefined,file);
  const desk=assetDesk.value!;
  desk.category=category;
  desk.focusId=focusId;
  desk.collect=collect;
}
async function applySpecialty(category:Specialty,message:string,id?:string){
  const d=assetDesk.value?.temp??doc.value;
  if(!d)return;
  const parts=category==="parts";
  const tool=parts?7:11;
  if(assetDesk.value?.temp){
    if(d.title==="从资产新建")d.title=parts?d.atlas?.tiles[0]?.title||"新配件":d.sequence?.phases[0]?.name||"新机制";
    d.tool=tool;
    open(d);
  }else{
    journal();
    if(d.tool!==tool)go(tool);
  }
  closeLibrary();
  if(id){
    if(parts)tileId.value=id;
    else {
      const [stage,action]=id.split(":").map(Number);
      if(Number.isInteger(stage)&&Number.isInteger(action))targetMove.value={stage,action};
    }
    await nextTick();
    if(doc.value?.id===d.id){
      if(parts)atlasEditor.value?.locate(id);
      else sequenceEditor.value?.locateBehavior(id);
    }
  }
  notice.value=message;
}
function closeLibrary(){
  assetDesk.value=undefined;
  libraryRevision.value++;
}
async function assetDone(p:Piece,message:string){
  const temp=assetDesk.value?.temp;
  if(temp && !doc.value && temp.items.includes(p)) {
    if(temp.title==="从资产新建")temp.title=p.title || "未命名 · 卡牌";
    open(temp);
  } else journal();
  closeLibrary();
  if(!doc.value || !doc.value.items.includes(p))return;
  if(![1,8].includes(doc.value.tool)) go(1);
  await nextTick();
  await locateProof(p.id);
  notice.value=message;
}
async function pointTo(target:string){
  if(!doc.value)return;
  const first=doc.value.items[0];
  const p=target==="copies" ? doc.value.items.find(c=>c.kind==="card" && c.sourceId===first?.id) ?? first : first;
  if(target==="note"||target==="copies")selected.value=p.id;
  if(target==="copies"){
    if(compactUI.value)drawer.value="props";
    else { hideProps.value=false; inspecting.value=professional.value; }
  }
  if(target==="note"){
    focusBoard.value=true;
  }
  await nextTick();
  const el=target==="note" ? document.querySelector<HTMLElement>(".memo.active") :
    document.querySelector<HTMLElement>('[data-guide="'+target+'"]');
  if(!el){notice.value="请先打开对应的面板，或查看操作指南。";return}
  if(target==="simulation"){
    el.click();
    await nextTick();
    document.querySelector<HTMLElement>(".seedBar button")?.scrollIntoView({block:"center"});
    return;
  }
  if(target!=="note")el.scrollIntoView({block:"center",inline:"nearest"});
  el.focus({preventScroll:true});
  if(el instanceof HTMLInputElement)el.select();
  if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) el.animate([{outline:"3px solid #dc8523",outlineOffset:"3px"},{outline:"3px solid transparent",outlineOffset:"5px"}],{duration:1900});
}
function configureProfile(index:number){
  compareOpen.value=false;
  selectProfile(doc.value!,index);
  go(6);
  nextTick(()=>document.querySelector("main")?.scrollTo(0,0));
}

const screenQuery = window.matchMedia("(max-width: 900px)");
const compactUI = ref(screenQuery.matches);
const drawer = ref<"" | "nav" | "props">("");
const more = ref<HTMLDialogElement>();
screenQuery.addEventListener("change", e => {
  drawer.value = "";
  more.value?.close();
  compactUI.value = e.matches;
});
if (desktop)
  import("@tauri-apps/api/window").then(({ getCurrentWindow }) => {
    const win = getCurrentWindow();
    win.onCloseRequested(async (event) => {
      event.preventDefault();
      try {
        if (status.value === "待保存") immediate();
        try { await flushWrites(); }
        catch (e) { if (!failures.size) throw e; }
        await flushVersions();
        if (status.value === "待保存" || writing.size) return;
        if (unprotected.value) {
          showRescue();
          return;
        }
        await win.destroy();
      } catch (e) {
        err(e);
      }
    });
  });
import {
  selectProfile,
  currentSetup, openingHand,
  problem,
  describe,
  startCoins,
} from "./setup";
import { prune, connected } from "./network";
import { blank, tile, type Shape } from "./atlas";
const Batch = defineAsyncComponent(() => import("./Batch.vue"));
const Projects = defineAsyncComponent(() => import("./Projects.vue"));
const Backup = defineAsyncComponent(() => import("./Backup.vue"));
const backupOpen = ref(false);
const projects = ref(false);
function incorporate(group: Draft[]) {
  const ids = new Set(group.map((d) => d.id));
  for (const id of ids) clearSession(id);
  docs.value = [...group, ...docs.value.filter((d) => !ids.has(d.id))];
  tabs.value = tabs.value.map((t) => group.find((d) => d.id === t.id) ?? t);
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
const resourcesOpen = ref(false), knowledgeKey=ref("");
import { suggestKnowledge } from "./knowledge";
const suggestion=computed(()=>suggestKnowledge(doc.value));
function showResources(contextual=false){
  drawer.value="";
  knowledgeKey.value=contextual?suggestion.value.key:"";
  resourcesOpen.value=true;
}
function knowledgeGo(tool:number){
  resourcesOpen.value=false;
  if(doc.value)go(tool);
  else startTask(tool);
}
const IdeaLab=defineAsyncComponent(()=>import("./IdeaLab.vue"));
import type { IdeaSeed } from "./ideaLab";
const idea=ref<IdeaSeed>();
function startIdea(seed:IdeaSeed={}){
  resourcesOpen.value=false;
  prototyping.value=false;
  drawer.value="";
  idea.value=seed;
}
function ideaFromSelection(notes?:Piece[]){
  const chosen=notes ?? (current.value?.kind==="note" ? [current.value] : []);
  if(!chosen.length){startIdea();return}
  const first=chosen[0];
  startIdea({title:first.title==="新想法"?"":first.title,
    text:chosen.map(p=>p===first?p.text:[p.title,p.text].filter(Boolean).join(" · ")).filter(Boolean).join("\n"),
    source:"便签 · "+(doc.value?.title||"灵感画板")});
}
function acceptIdea(d:Draft){
  idea.value=undefined;
  open(d);
}
function fromChecklist(text:string){
  resourcesOpen.value=false;
  if(doc.value){fromText("设计检查清单",text,"追加规则");return;}
  const d=create(2);
  d.title="桌游设计检查清单";
  d.rules=text;
  open(d);
}
function fromResource(m: import("./model").Method) {
  resourcesOpen.value=false;
  if(doc.value){
    if(doc.value.methodDraft && !confirm("替换当前作品的方法练习？原有便签会保留，可撤销。"))return;
    journal();
    doc.value.methodDraft=m;
    methodRevision.value++;
    go(9);
    journal();
    return;
  }
  const d=create(9);
  d.title=m.name+" · 构思";
  d.methodDraft=m;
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
  focusBoard.value = !!p;
  go(0);
  if(p)selected.value=p.id;
}
function generate(batch: Piece[]) {
  doc.value!.items.push(...batch);
  go(1);
  selected.value = batch[0].id;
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
const {prefs,rail,spaceName,minimal:focus,recentId,damagedSpace,useDefault,applySpace,enter,pinCurrent,setMinimal}=useWorkspace(doc,err);
const recent=computed(()=>docs.value.find(d=>d.id===recentId.value) ?? docs.value[0]);
const current = computed(() =>
  doc.value?.items.find((p) => p.id === selected.value),
);
const source = computed(() =>
  current.value?.sourceId
    ? doc.value?.items.find((p) => p.id === current.value!.sourceId)
    : undefined,
);
const cards = useCardRows(doc);
const piles = computed(() =>
  doc.value
    ? stacks(doc.value)
    : new Map<string, { p: Piece; total: number }[]>(),
);
const cardStats = computed(() => {
  const p = current.value,
    d = doc.value;
  if (!d || d.tool !== 1 || p?.kind !== "card") return;
  const name = pileName(p),
    rows = piles.value.get(name) ?? [],
    total = rows.reduce((a, r) => a + r.total, 0),
    copies = rows.find((r) => r.p.id === p.id)?.total ?? 0;
  const h = openingHand(d);
  const draws = h?.pile === name ? h.start : undefined;
  const probability =
    draws === undefined ? undefined : openingChance(total, copies, draws);
  const references =
    d.sequence?.phases.flatMap((s, stage) => {
      const direct = s.moves.findIndex((m) => m.play === p.id);
      const action =
        direct < 0 ? s.moves.findIndex((m) => m.draw === name) : direct;
      return action < 0 ? [] : [{ name: s.name, stage, action }];
    }) ?? [];
  return { name, total, copies, draws, probability, references };
});
const gallery = computed(() => {
  const q = cardQuery.value.trim().toLowerCase();
  const group = cardGroup.value, only = pendingOnly.value;
  if (!group && !only && !q) return cards.value;
  return cards.value.filter((row) => {
    const { p } = row;
    return (!group || pileName(p) === group) &&
      (!q || (p.title + " " + p.text + " " + pileName(p)).toLowerCase().includes(q)) &&
      (!only || row.n > 0);
  });
});
const pageSize = 72;
const galleryPage = ref(0);
const pageCount = computed(() =>
  Math.max(1, Math.ceil(gallery.value.length / pageSize)),
);
const visibleCards = computed(() =>
  gallery.value.slice(
    galleryPage.value * pageSize,
    (galleryPage.value + 1) * pageSize,
  ),
);
watch([cardQuery, cardGroup, pendingOnly], () => {
  if (entering) return;
  previousGallery.value=undefined;
  if (doc.value?.tool !== 1) return;
  galleryPage.value = 0;
  if (
    !visibleCards.value.some((r) => r.p.id === selected.value) &&
    visibleCards.value.length
  )
    selected.value = visibleCards.value[0].p.id;
});
watch([selected, () => doc.value?.tool], () => {
  if (doc.value?.tool !== 1) return;
  const pos = gallery.value.findIndex((r) => r.p.id === selected.value);
  if (pos >= 0) galleryPage.value = Math.floor(pos / pageSize);
});
watch(() => doc.value?.tool === 1 ? pageCount.value : 1, (n) => {
  if (galleryPage.value >= n) galleryPage.value = n - 1;
});
function browseCards(step: number) {
  const index = gallery.value.findIndex((r) => r.p.id === selected.value),
    r = gallery.value[index + step];
  if (!r) return;
  selected.value = r.p.id;
  nextTick(() =>
    document
      .querySelector(".playing.active,.cardRows [aria-pressed=true]")
      ?.scrollIntoView({ block: "nearest" }),
  );
}
function changePage(step: number) {
  galleryPage.value += step;
  selected.value = visibleCards.value[0]?.p.id ?? "";
}
const galleryTotal = computed(() =>
  gallery.value.reduce((n, r) => n + r.total, 0),
);
function clearFilters() {
  cardGroup.value = "";
  cardQuery.value = "";
  pendingOnly.value = false;
}
function setPile() {
  const name = prompt(
    "将筛选出的 " +
      gallery.value.length +
      " 种卡牌归到同一牌堆。留空回到主牌堆。",
    cardGroup.value,
  );
  if (name === null) return;
  if (!name.trim() || !/[\]\n]/.test(name)) {
    for (const { p } of gallery.value) p.pile = name.trim();
    cardGroup.value = name.trim();
    cardQuery.value = "";
  } else notice.value = "牌堆名不能包含右方括号或换行";
}
import type { Chapter } from "./design";
import { cardRule } from "./handoff";
const ruleTargetsByDoc=shallowReactive(new WeakMap<Draft,Chapter>());
const chapter=computed(()=>{
  const d=doc.value;
  if(!d)return;
  const ch=ruleTargetsByDoc.get(d);
  return ch && d.chapters?.includes(ch) ? ch : undefined;
});
const chapterIndex=computed(()=>chapter.value ? doc.value!.chapters!.indexOf(chapter.value) : -1);
const ruleBody=computed(()=>chapter.value?.body ?? doc.value?.rules ?? "");
const chapterPositions=new WeakMap<Chapter,[number,number,number]>();
function focusChapter(ch?:Chapter){
  if(!doc.value)return;
  if(ch)ruleTargetsByDoc.set(doc.value,ch);
  else ruleTargetsByDoc.delete(doc.value);
}
function chapterBlur(ch:Chapter,e:FocusEvent){
  const box=e.target as HTMLTextAreaElement;
  chapterPositions.set(ch,[box.selectionStart,box.selectionEnd,box.scrollTop]);
}
function ruleBox(){
  return chapter.value ? document.querySelectorAll<HTMLTextAreaElement>('textarea[aria-label="章节正文"]')[chapterIndex.value] : ruleInput.value;
}
function restoreChapter(focus=false){
  const box=ruleBox(),ch=chapter.value;
  if(!box)return;
  if(ch){
    const [a,b,y]=chapterPositions.get(ch)??[ch.body.length,ch.body.length,0];
    box.setSelectionRange(a,b);
    box.scrollTop=y;
  }
  if(focus){
    box.focus({preventScroll:true});
    box.scrollIntoView({block:"center"});
  }
}
function jumpRule(index:number){
  focusChapter(doc.value?.chapters?.[index]);
  nextTick(()=>restoreChapter(true));
}
function insertRule(token:string){
  const d=doc.value,box=ruleBox(),ch=chapter.value;
  if(!d||!box||!token)return;
  const start=box.selectionStart,end=box.selectionEnd;
  const body=box.value.slice(0,start)+token+box.value.slice(end);
  if(ch)ch.body=body;
  else d.rules=body;
  nextTick(()=>{
    box.focus();
    box.setSelectionRange(start+token.length,start+token.length);
  });
}
function convertRule(){
  const box=ruleBox();
  const fragment=box?.value.slice(box.selectionStart,box.selectionEnd).trim();
  fromText("来自规则书 · "+(chapter.value?.name||"正文"),fragment||ruleBody.value,"新增便签");
}
const cardTotal = computed(()=>cards.value.reduce((s,x)=>s+x.total,0));
const pending = computed(() => cards.value.reduce((s, x) => s + x.n, 0));
const deck = ref(10),
  target = ref(2),
  draw = ref(2);
const oddsId=ref("");
const oddsCards=computed(()=>doc.value?.tool===3?[...stacks(doc.value)].flatMap(([name,rows])=>{
 const size=rows.reduce((s,r)=>s+r.total,0);
 return rows.map(({p,total})=>({id:p.id,title:p.title,name,n:total,size}));
}):[]);
const oddsSource=computed(()=>oddsId.value && oddsCards.value.find(v=>v.id===oddsId.value));
watch(oddsSource,v=>{
  if(!v){if(doc.value?.tool===3)oddsId.value="";return}
 deck.value=v.size;target.value=v.n;
 const hand=(doc.value && openingHand(doc.value));
 draw.value=hand?.pile===v.name ? hand.start : Math.min(2,v.size);
});
const chance = computed(() => {
  if (deck.value<1 || draw.value<1) return "请设置牌库总数和抽取张数";
  if (target.value > deck.value || draw.value > deck.value)
    return draw.value>deck.value ? "牌库只有 "+deck.value+" 张，请减少抽取张数或补充牌组" : "目标牌数超过了牌库总数";
  let miss = 1;
  for (let i = 0; i < draw.value; i++)
    miss *= Math.max(0, deck.value - target.value - i) / (deck.value - i);
  return ((1 - miss) * 100).toFixed(2) + "%";
});
function openOdds(){
  go(3);
  const pile=(doc.value && openingHand(doc.value))?.pile;
  const chosen=oddsCards.value.find(c=>c.id===selected.value && (!pile||c.name===pile))
    ?? (pile ? oddsCards.value.find(c=>c.name===pile) : oddsCards.value[0]);
  oddsId.value=chosen?.id??"";
  if(!chosen){
    deck.value=10;target.value=2;draw.value=2;
    notice.value=pile?"当前方案的牌堆不可用。下方仅为手动示例。":"还没有可用的牌组。下方仅为手动示例。";
  }
  nextTick(()=>document.getElementById("odds")?.focus());
}
function useOdds(){
  const d=doc.value;
  if(!d || !chance.value.endsWith("%"))return;
  journal();
  const name=oddsSource.value ? oddsSource.value.name+" · "+oddsSource.value.title : "手动计算";
  d.playDraft=trialDraft(d,"起手概率",name+" · "+deck.value+" 张中含 "+target.value+" 张，抽 "+draw.value+" 张至少命中一张 "+chance.value);
  go(5);journal();
}
const fmt = (n: number) =>
  new Date(n).toLocaleString("zh-CN", { hour12: false });
function err(e: unknown) {
  notice.value = String(e);
}
onMounted(async () => {
  try {
    const loaded = await drafts();
    scanned(loaded);
    if (!doc.value && !writing.size) status.value = "本地草稿";
    if (desktop && !previewVersion) await invoke("update_ready");
  } catch (e) {
    storageIssue.value=true;
    if (!doc.value && !writing.size) status.value = "读取异常";
    err(desktop || String(e).includes("中断的项目") ? e : "无法读取浏览器存储。请允许本地存储并重新打开 HTML。仍可编辑，请用「导出 JSON」保存作品。");
  }
});
const rescue = ref<HTMLDialogElement>();
const rescueMessage = ref("");
const storageIssue=ref(false);
const problems = shallowRef<PendingGroup[]>([]);
const unreadable = shallowRef<string[]>([]);
const PendingRepair = defineAsyncComponent(()=>import("./PendingRepair.vue"));
const copyPreview = shallowRef<Draft[]>([]);
const copyDialog = ref<HTMLDialogElement>();
const copyError = ref("");
function scanned(fresh:Draft[], isolated=false) {
  const known = new Set(docs.value.map(d=>d.id));
  const added=fresh.filter(d=>!known.has(d.id) && d.id!==doc.value?.id);
  docs.value=[...docs.value,...added];
  unreadable.value=[...damaged];
  problems.value=[...pendingGroups];
  if (isolated) notice.value="已隔离记录，原项目可能不完整。请核对草稿，或打开已导出的记录恢复副本。";
  else if (!problems.value.length && status.value!=="正在读取")
    notice.value="复查完成，已加载 "+added.length+" 份草稿。";
}
function backupAvailable() {
  if (!problems.value.length) return true;
  notice.value="请先在启动台检查待恢复项目，以免整库或项目包遗漏文档。单稿仍可编辑并导出。";
  return false;
}
async function confirmCopies() {
  if (!copyPreview.value.length || busy.value || !backupAvailable()) return;
  busy.value=true;
  try {
    await saveGroup(copyPreview.value);
    incorporate(copyPreview.value);
    notice.value="已新增 "+copyPreview.value.length+" 份恢复副本，原稿未改动。";
    copyDialog.value?.close();
  } catch (e) { copyError.value="恢复失败，请保留原始记录。"+String(e) }
  finally { busy.value=false }
}

const {
  tabs, undo, redo, pendingCounts, failures, writing, confirmCounts, journal,
  persist, flush, changeTool, stepHistory, activate, leave, forget, restoreDraft,
} = useDocumentSession({
  doc, docs, selected, status, storage: localStorage, save, checkpoint, report: err,
  saved: () => rescue.value?.close(),
  reason(e) {
    rescueMessage.value = "";
    const message = String(e);
    if (!desktop && (storageIssue.value || message.includes("SecurityError")))
      return "浏览器无法保存草稿，请导出救援副本并检查本地存储权限。";
    if (message.includes("外部更改")) return "原稿已在外部更改。本窗口的修改尚未保存。";
    if (message.includes("Quota")) return "存储空间不足，请导出副本再清理空间。";
    return message;
  },
});
const updateBlock=computed(()=>{
  if(problems.value.length) return "请先检查待恢复项目，再进行版本更新。";
  if(storageIssue.value || unreadable.value.length)return "草稿库读取异常，请先检查受影响的草稿并备份。";
  if(failures.size)return "有未保存的草稿，请先在「保存与恢复」处理，避免换版丢失内容。";
  if(writing.size || status.value==="待保存" || status.value==="正在读取")return "请等待草稿读取和保存完成。";
  return "";
});
const unprotected = computed(() => [...failures.values()].some(f => !f.exported));
const reviewing=ref(false);
const comparison=shallowRef<{failure: Failure; latest: Awaited<ReturnType<typeof readLatest>>; plan?: ReturnType<typeof reconcile>}>();
async function compareConflict(f:Failure){
  comparison.value=undefined;
  rescueMessage.value="";
  reviewing.value=true;
  try{
    const latest=await readLatest(f.d.id);
    const base=mergeBase(f.d.id);
    if(failures.get(f.d.id)===f)
      comparison.value={failure:f,latest,plan:base?reconcile(base,JSON.parse(f.data),latest.draft):undefined};
  }catch(e){rescueMessage.value="无法读取外部版本，请先导出救援副本。"+String(e)}
  finally{reviewing.value=false}
}
async function keepConflict(f:Failure,merge:boolean){
  const view=comparison.value;
  const id=f.d.id;
  if(view?.failure!==f || failures.get(id)!==f || writing.has(id))return;
  reviewing.value=true;
  rescueMessage.value="";
  try{
    const latest=await readLatest(id);
    if(latest.rev!==view.latest.rev){
      comparison.value=undefined;
      rescueMessage.value="原稿又有变化，请重新对照。";
      return;
    }
    const data=merge ? JSON.stringify(view.plan!.draft) : f.data;
    const copy=validateDraft(JSON.parse(data),true);
    copy.id=crypto.randomUUID();
    copy.date=Date.now();
    copy.title+=(merge?" · 合并副本":" · 本地副本");
    await saveGroup([copy]);
    docs.value.unshift(copy);
    if(failures.get(id)!==f || writing.has(id) || (doc.value?.id===id && status.value==="待保存")){
      rescueMessage.value="副本已写入，仍有其他更新，请重新检查。";
      return;
    }
    if(doc.value?.id===id)home();
    closeTab(id);
    docs.value=[latest.draft,...docs.value.filter(x=>x.id!==id)];
    latest.accept();
    failures.delete(id);
    comparison.value=undefined;
    rescue.value?.close();
    open(copy);
    notice.value="已打开副本，外部原稿保留在草稿库中。";
  }catch(e){rescueMessage.value="未能完成另存，请保留当前窗口并导出救援副本。"+String(e)}
  finally{reviewing.value=false}
}
function showRescue() {
  comparison.value=undefined;
  rescueMessage.value = "";
  if (status.value === "待保存") immediate();
  rescue.value?.showModal();
}
async function rescueCopy(f: Failure) {
  try {
    if (await output(f.d.title + "-救援", "json", f.data)) {
      if (failures.get(f.d.id) === f)
        failures.set(f.d.id, { ...f, exported: true });
      rescueMessage.value = desktop ? "此文档的救援副本已导出。" : "已请求下载，请确认 JSON 文件已保存再关闭。";
    }
  } catch (e) { rescueMessage.value = String(e); }
}
function retry(f: Failure) {
  if (failures.get(f.d.id) !== f || writing.has(f.d.id)) return;
  if (doc.value?.id === f.d.id) void flush(true);
  else void persist(f.d, f.data);
}
function history(back: boolean) {
  const sourceId=current.value?.sourceId;
  const old=doc.value;
  const restored=stepHistory(back,professional.value);
  if(!restored)return;
  if (old && doc.value) carryContext(old,doc.value);
  const j=journey.value;
  if(j) for(const stack of [j.past,j.future]){
    while(stack.at(-1)===restored.tool)stack.pop();
  }
  if(!restored.items.some(p=>p.id===selected.value && (restored.tool!==1 || p.kind==="card"))){
    const prior = restored.tool===0 && sourceId ? restored.items.find(p=>p.id===sourceId) : undefined;
    selected.value=prior?.id ?? restored.items.find(p=>restored.tool!==1 || p.kind==="card")?.id ?? "";
  }
}
const mac = navigator.platform.includes("Mac");
const menu = ref<InstanceType<typeof StudioMenu>>();
function open(d: Draft) {
  lesson.value=-1;
  try{
    const saved=localStorage.getItem("otgs.lesson."+d.id);
    if(saved && /^[0123]$/.test(saved)) lesson.value=Number(saved);
  }catch{}
  drawer.value = "";
  inspect.value = -1;
  if (doc.value?.id === d.id) return;
  freshNote.value=false;
  writtenIndex.value=undefined;
  oddsId.value="";
  deck.value=10;target.value=2;draw.value=2;
  destination.value=undefined;
  targetMove.value = undefined;
  rememberWorkspace();
  tileId.value = "";
  focusBoard.value = false;
  const sync = activate(d);
  loadWorkspace(doc.value!);
  enter(d);
  nextTick(() =>
    document
      .querySelector(".tabStrip .selected")
      ?.scrollIntoView({ block: "nearest", inline: "nearest" }),
  );
  notice.value = sync.length ? "更新关联 · " + sync.join("、") : "";
  clearImages();
}
function switchTab(e: KeyboardEvent) {
  if (e.altKey || e.ctrlKey || e.metaKey || e.isComposing) return;
  const keys = ["ArrowLeft", "ArrowRight", "Home", "End"];
  const key = keys.indexOf(e.key);
  if (key < 0) return;
  e.preventDefault();
  e.stopPropagation();
  const rows = tabs.value;
  const i = rows.findIndex(t => t.id === doc.value?.id);
  const index = [(i + rows.length - 1) % rows.length, (i + 1) % rows.length, 0, rows.length - 1][key];
  open(rows[index]);
  nextTick(() => document.querySelector<HTMLButtonElement>(".tabStrip button[aria-current]")?.focus());
}
function closeTab(id: string) {
  const i = tabs.value.findIndex((t) => t.id === id);
  if (doc.value?.id === id) {
    const other = tabs.value[i + 1] ?? tabs.value[i - 1];
    if (other) open(other);
    else home();
  }
  clearSession(id);
  tabs.value = tabs.value.filter((t) => t.id !== id);
}
function clearSession(id: string) {
  const closing=tabs.value.find(t=>t.id===id);
  if (closing) nextTick(()=>releaseContext(closing));
  forget(id);
  journeys.value.delete(id);
  for (let i=0;i<tools.length;i++) positions.delete(id+":"+i);
}
function home() {
  lesson.value=-1;
  drawer.value = "";
  if (!doc.value) return;
  rememberWorkspace();
  leave();
  focus.value = false;
  clearImages();
  notice.value = "";
}
function restore(d: Draft) {
  if (d.id !== doc.value?.id) return;
  clearSession(d.id);
  restoreDraft(d);
  loadWorkspace(doc.value!);
  notice.value = "已恢复，原内容保存在版本历史中";
}
function immediate() {
  void flush(status.value === "保存失败");
}
function command(n: number) {
  if (doc.value) go(n);
  else startTask(n);
}
function submitPlay(e:KeyboardEvent) {
  if (!e.isComposing && (e.ctrlKey || e.metaKey) && e.key==="Enter" && doc.value) {
    e.preventDefault();
    recordNote(doc.value);
  }
}
function showNavigation() {
  if (compactUI.value) toggleDrawer("nav");
  else if (focus.value) {
    setMinimal(false);
    folded.value = false;
    expanded.value = true;
  } else if (autoFold.value) expanded.value=!expanded.value;
  else folded.value = !folded.value;
}
function toggleDrawer(panel: "nav" | "props") {
  if (drawer.value === panel) return closeDrawer();
  drawer.value = panel;
  nextTick(() => {
    if (drawer.value !== panel) return;
    const first = document.querySelector<HTMLButtonElement>(
      panel === "nav" ? "#studio-rail [aria-current]" : "#studio-inspector .closeProps",
    );
    first?.focus({ preventScroll: true });
    first?.scrollIntoView({ block: "nearest" });
  });
}
function closeDrawer() {
  const trigger = drawer.value === "props" ? ".inspectorToggle" : ".railToggle";
  drawer.value = "";
  nextTick(() => document.querySelector<HTMLButtonElement>(trigger)?.focus({ preventScroll: true }));
}
function showProperties() {
  if (professional.value && !compactUI.value) {
    inspecting.value = !inspecting.value;
    return;
  }
  if(compactUI.value) {
    toggleDrawer("props");
  } else if(focus.value) {
    setMinimal(false);
    hideProps.value = false;
  } else hideProps.value = !hideProps.value;
}
async function revealControl(el:HTMLElement){
  if (!el.closest(".deskPane")) auxiliary.value=false;
  if(el.closest("aside")){
    if(compactUI.value)drawer.value="props";
    else{setMinimal(false);hideProps.value=false;inspecting.value=professional.value}
  }
  for(let parent=el.parentElement;parent;parent=parent.parentElement)
    if(parent instanceof HTMLDetailsElement)parent.open=true;
  await nextTick();
  if(!el.isConnected || !el.getClientRects().length){
    notice.value="当前布局中找不到这个控件，请重新打开本页操作。";
    return;
  }
  el.scrollIntoView({block:"center",inline:"nearest"});
  el.focus({preventScroll:true});
  el.classList.add("studioTarget");
  const done=()=>el.classList.remove("studioTarget");
  el.addEventListener("blur",done,{once:true});
  window.setTimeout(done,4500);
}
function localCommands() {
  drawer.value="";
  menu.value?.show("命令",true);
}
function toggle() {
  drawer.value="";
  setMinimal(!focus.value);
}
window.addEventListener("keydown", (e) => {
  if (e.isComposing || document.querySelector("dialog[open]")) return;
  if (e.key === "Escape" && drawer.value) {
    closeDrawer();
    return;
  }
  if (professional.value && e.key==="F6" && !e.ctrlKey && !e.altKey && !e.metaKey) {
    e.preventDefault();
    void switchSide();
    return;
  }
  if (doc.value && e.key==="F9" && !e.ctrlKey && !e.altKey && !e.metaKey && !e.shiftKey) {
    e.preventDefault();
    if (focus.value) deskButton();
    else split();
    return;
  }
  if (e.key==="Escape" && (showSide.value || proInspector.value)) {
    e.preventDefault();
    auxiliary.value=false;
    inspecting.value=false;
    return;
  }
  if (e.key==="F1") {e.preventDefault();help();return;}
  const mod = e.ctrlKey || e.metaKey,
    k = e.key.toLowerCase();
  if (doc.value && mod && k === "/") {
    e.preventDefault();
    localCommands();
    return;
  }
  if (doc.value && !mod && !e.altKey && !e.shiftKey && e.key==="F4") {
    e.preventDefault();
    showProperties();
    return;
  }
  if (mod && k === "k") {
    e.preventDefault();
    drawer.value="";
    menu.value?.show();
    return;
  }
  if (!doc.value) return;
  if (
    e.altKey &&
    !mod &&
    !e.shiftKey &&
    ["ArrowLeft", "ArrowRight"].includes(e.key) &&
    !(
      e.target instanceof HTMLElement &&
      e.target.closest("input,textarea,select,[contenteditable=true]")
    )
  ) {
    e.preventDefault();
    travel(e.key === "ArrowLeft" ? -1 : 1);
    return;
  }
  if (e.key==="F2" && doc.value.tool===1 && current.value?.kind==="card" &&
      !(e.target as HTMLElement)?.closest?.("input,textarea,select,[contenteditable=true]")) {
    e.preventDefault();
    quickEdit(current.value);
    return;
  }
  if (e.key === "F8" || (e.key === "Escape" && focus.value)) {
    e.preventDefault();
    toggle();
    return;
  }
  if (mod && e.shiftKey && k === "f") {
    e.preventDefault();
    review.value = true;
    return;
  }
  if (mod && e.shiftKey && k === "p") {
    e.preventDefault();
    shelf.value = true;
    return;
  }
  if (
    doc.value.tool === 1 &&
    ["ArrowRight", "ArrowLeft"].includes(e.key) &&
    !mod &&
    !e.altKey &&
    !e.shiftKey &&
    !(
      e.target instanceof HTMLElement &&
      e.target.closest("input,select,textarea,[contenteditable]")
    )
  ) {
    e.preventDefault();
    browseCards(e.key === "ArrowRight" ? 1 : -1);
    return;
  }
  if (!mod) return;
  if ((k==="s" || k==="o") && e.target instanceof HTMLInputElement && e.target.type==="number")
    e.target.blur();
  if (k === "s") {
    e.preventDefault();
    nextTick(immediate);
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
  if (k==="d" && !e.shiftKey && !e.altKey) {
    const copy=document.querySelector<HTMLButtonElement>(".workspace button[data-copy]:enabled");
    if(copy && !copy.closest("dialog,[hidden],[inert]")){
      e.preventDefault();
      copy.click();
    }
    return;
  }
  if (k === "z" || k === "y") {
    e.preventDefault();
    history(k === "z" && !e.shiftKey);
  }
});
document.addEventListener("visibilitychange", () => {
  if (!desktop && document.hidden && status.value === "待保存") immediate();
});
if (!desktop) window.addEventListener("beforeunload", e => {
  if (writing.size || unprotected.value || status.value === "待保存") {
    e.preventDefault();
    e.returnValue = true;
  }
});
window.addEventListener("pagehide", () => {
  if (doc.value && !desktop && !navigator.locks && status.value !== "已自动保存") {
    try { browserWrite(doc.value.id, JSON.stringify(doc.value)); }
    catch (e) { err(e); }
  }
});
const inspect = ref(-1);
// Closing a native dialog can temporarily collapse a selection while focus returns.
const ruleCarets=new WeakMap<HTMLTextAreaElement,[number,number]>();
function rememberCaret(event:FocusEvent) {
  const el=event.target as HTMLTextAreaElement;
  ruleCarets.set(el,[el.selectionStart,el.selectionEnd]);
}
const positions = new Map<string, {
  main:number; aside:number; selection:string;
  caret?:[number,number,number];
}>();
const defaultWidth=()=>Math.round(Math.max(232,Math.min(310,innerWidth*.21)));
const panelWidth=ref(defaultWidth());
function applyPanel(n:number,save=false){
  panelWidth.value=Math.round(Math.max(210,Math.min(460,n)));
  const px=panelWidth.value+"px";
  document.documentElement.style.setProperty("--inspector",px);
  if(save)try {localStorage.setItem("studio.panel",px)} catch {}
}
function resetPanel(){
  document.documentElement.style.removeProperty("--inspector");
  panelWidth.value=defaultWidth();
  try {localStorage.removeItem("studio.panel")} catch {}
}
function adjustPanel(e:KeyboardEvent){
  if(e.altKey||e.ctrlKey||e.metaKey||!["ArrowLeft","ArrowRight","Home","End","Enter"].includes(e.key))return;
  e.preventDefault();
  e.stopPropagation();
  if(e.key==="Enter")return resetPanel();
  const delta=(e.shiftKey?40:10)*(e.key==="ArrowLeft"?1:-1);
  applyPanel(e.key==="Home"?210:e.key==="End"?460:panelWidth.value+delta,true);
}
function resizePanel(e: PointerEvent) {
  const el=e.currentTarget as HTMLElement;
  el.setPointerCapture(e.pointerId);
  el.onpointermove=v=>{ if(el.hasPointerCapture(v.pointerId))applyPanel(innerWidth-v.clientX); };
  el.onlostpointercapture=()=>{
    el.onpointermove=null;
    applyPanel(panelWidth.value,true);
  };
}
try {
  const w=preference("studio.panel");
  if(w && /^\d+px$/.test(w))applyPanel(parseInt(w));
} catch {}
const targetMove = ref<{ stage: number; action: number }>();
function editMove(stage: number, action: number) {
  go(11);
  targetMove.value = { stage, action };
  nextTick(() => {
    const main = document.querySelector("main");
    if(main&&!main.querySelector('[data-jump="action'+action+'"]'))main.scrollTop=0;
  });
}
const journeys = ref(new Map<string, { past: number[]; future: number[] }>());
const journey = computed(() =>
  doc.value ? journeys.value.get(doc.value.id) : undefined,
);
function travel(delta: number) {
  const j = journey.value;
  if (!j || !doc.value) return;
  const [from, to] = delta === -1 ? [j.past, j.future] : [j.future, j.past];
  const next = from.pop();
  if (next === undefined) return;
  to.push(doc.value.tool);
  go(next, true);
}
function go(i: number, browsing = false) {
  if(!doc.value || !isTool(i))return;
  inspecting.value = false;
  auxiliary.value = false;
  if(i!==2)writtenIndex.value=undefined;
  if(i!==0)freshNote.value=false;
  drawer.value = "";
  destination.value=undefined;
  targetMove.value = undefined;
  let restorePosition: (()=>void) | undefined;
  const id = doc.value.id;
  if (doc.value.tool !== i) {
    if(doc.value.tool===7)tileId.value="";
    if (!browsing) {
      const old = journeys.value.get(id)?.past ?? [];
      journeys.value.set(id, {
        past: [...old.slice(-39), doc.value!.tool],
        future: [],
      });
    }
    const rule=ruleInput.value;
    positions.set(id+":"+doc.value.tool,{
      main:document.querySelector(".workspace main")?.scrollTop ?? 0,
      aside:document.querySelector("#studio-inspector")?.scrollTop ?? 0,
      selection:selected.value,
      caret:rule ? [...(ruleCarets.get(rule) ?? [rule.selectionStart,rule.selectionEnd] as const),rule.scrollTop] : undefined,
    });
    const previous=positions.get(id+":"+i);
    if(browsing && previous && (i===0||i===1) && doc.value.items.some(p=>p.id===previous.selection))
      selected.value=previous.selection;
    const restoreCaret=i===2 && writtenIndex.value===undefined;
    restorePosition=()=>{
      if(doc.value?.id!==id || doc.value.tool!==i)return;
      const main=document.querySelector(".workspace main"), aside=document.querySelector("#studio-inspector");
      if(main)main.scrollTop=previous?.main??0;
      if(aside)aside.scrollTop=previous?.aside??0;
      if(restoreCaret && previous?.caret && ruleInput.value){
        const [start,end,y]=previous.caret;
        ruleInput.value.setSelectionRange(start,end);
        ruleCarets.set(ruleInput.value,[start,end]);
        ruleInput.value.scrollTop=y;
      }
    };
  }
  inspect.value = -1;
  changeTool(i);
  if(restorePosition)nextTick(restorePosition);
  notice.value = "";
  if (i === 1 && current.value?.kind !== "card")
    selected.value = cards.value[0]?.p.id || "";
}
function add(x = 90, y = 80, exact = false) {
  const d = doc.value!,
    c = d.tool === 1,
    p = piece(
      c ? "新卡牌" : "新想法",
      c ? "card" : "note",
      x + (exact ? 0 : 12 * (d.items.length % 6)),
      y + (exact ? 0 : 12 * (d.items.length % 6)),
    );
  if (c) {
    p.pile = cardGroup.value;
    cardQuery.value = "";
    pendingOnly.value = false;
  }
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
// Number edits commit on change. Save status and other renders must leave
// unfinished input alone, but switching objects or undoing must refresh it.
const vStagedNumber: import("vue").ObjectDirective<HTMLInputElement, number> = {
  mounted(el, { value }) {
    el.value = String(value);
  },
  updated(el, { value, oldValue }) {
    if (value !== oldValue || el !== document.activeElement) {
      const next = String(value);
      if (el.value !== next) el.value = next;
    }
  },
};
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
    const data=JSON.parse(await file.text());
    if(Array.isArray(data)) {
      if (!backupAvailable()) return;
      const { recoveryCopies } = await import("./recoveryCopies");
      copyPreview.value = recoveryCopies(data);
      copyError.value="";
      await nextTick();
      copyDialog.value?.showModal();
    } else if(data?.format==="otgs.archive/1" || data?.format==="otgs.project/1"){
      if (!backupAvailable()) return;
      importFile.value=file;
      if(data.format==="otgs.archive/1") backupOpen.value=true;
      else projects.value=true;
    } else if(data?.format==="otgs.part/1" || data?.format==="otgs.behavior/1"){
      showSpecialty(data.format==="otgs.part/1"?"parts":"behavior",undefined,file);
    } else if(data?.format==="otgs.card-set/1"){
      showSets([],file);
    } else if(data?.format==="otgs.card/1"){
      showLibrary(undefined,file);
    } else if(data?.format==="otgs.resources/1") {
      notice.value="这是资料包，请打开「设计资源库」导入。";
    } else open(validateDraft(data));
  } catch (e) {
    err(e instanceof SyntaxError ? "JSON 不完整或格式错误。请保留原文件，尝试其他版本或整库备份。" : e);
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
  lot?:CardLot,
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
          ...d.items.flatMap(p=>p.setLink?[{layout:p.setLink.base.layout},{layout:p.setLink.base.back}]:[]),
          ...d.items.flatMap(p=>p.assetLink?[{layout:p.assetLink.base.layout},{layout:p.assetLink.base.back}]:[]),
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
    if(run && lot)restrictRun(run,lot);
    const bytes =
      ext === "pdf"
        ? shape === "atlas"
          ? await (await import("./print")).atlasPdf(d, only)
          : shape !== "card"
            ? await (await import("./print")).tiles(d, shape)
            : tokens
              ? await (await import("./print")).tokens(d, only)
              : await (await import("./print")).sheet(d, only,false,lot?.counts)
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
          (only ? "-补打" : "") + (lot ? "-第"+(lot.index+1)+"批" : ""),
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
        if (doc.value !== live) await persist(live, JSON.stringify(toRaw(live)));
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
import TrialPath from "./TrialPath.vue";
import FeedbackList from "./FeedbackList.vue";
import {observationTags,activeRound} from "./trialLog";
import Qty from "./Qty.vue";
function showFeedback(){
  const el=document.querySelector<HTMLElement>(".observations");
  el?.focus({preventScroll:true});
  el?.scrollIntoView({block:"start"});
}
function followUp(p:Piece){
  const d=doc.value;
  if(!d || (d.sessions?.[0] && !d.sessions[0].end))return;
  d.playIssue=p.id;
  nextTick(()=>document.querySelector<HTMLTextAreaElement>('[aria-label="试玩笔记"]')?.focus());
}
const issueSteps = ["待验证","需调整","已解决"] as const;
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
import { matchingRuns, recordNote } from "./trialLog";
const readyRuns = computed(() => doc.value ? matchingRuns(doc.value) : []);
const useKit = ref("");
function testKit() {
  const d = doc.value!;
  useKit.value = d.id;
  positions.delete(d.id + ":5");
  go(5);
}
function duplicateObject(p: Piece) {
  cardQuery.value = "";
  pendingOnly.value = false;
  const c = JSON.parse(JSON.stringify(p)) as Piece;
  c.id = crypto.randomUUID();
  c.title += " · 副本";
  c.x += 30;
  c.y += 30;
  if (p.kind==="note")delete c.issue;
  delete c.sourceId;
  delete c.reference;
  delete c.assetLink;
  delete c.setLink;
  doc.value!.items.push(c);
  selected.value = c.id;
}
const quickTitle=ref<HTMLInputElement>();
const quickOpen=ref(false);
watch(()=>doc.value?.tool,tool=>{ if(tool!==1) quickOpen.value=false });
function quickEdit(p:Piece){
  selected.value=p.id;
  quickOpen.value=true;
  nextTick(()=>{
    quickTitle.value?.focus();
    quickTitle.value?.select();
  });
}
async function proofCard(p:Piece){
  if(busy.value || !doc.value)return;
  busy.value=true;
  try{
    const d=JSON.parse(JSON.stringify(doc.value)) as Draft;
    const bytes=await (await import("./print")).sheet(d,false,true,new Map([[p.id,1]]));
    if(await output(d.title+"-单卡试印","pdf",bytes))notice.value="已导出单卡试印，不计入制作批次";
  }catch(e){err(String(e));}
  finally{busy.value=false;}
}
function selectCard(p: Piece) {
  clearFilters();
  go(1);
  selected.value = p.id;
}

const { layout, professional, inspecting, auxiliary, savedTabs, pinned, previewId,
  configure, pin:pinCard, choose:chooseCard, forget:forgetTabs
} = useDesk(doc,docs,tabs,selected,focus,compactUI,notice);
function resumeTabs() {
  const restored = savedTabs.value;
  if (!restored.length) return;
  tabs.value = restored;
  open(restored.find(t => t.id===recentId.value) ?? restored[0]);
}
// View state stays in this tab's memory. Opening another game must not carry
// over its filters, gallery scale or editor modes.
function rememberWorkspace() {
  if (!doc.value) return;
  editorContext(doc.value).workspace = {
    query:cardQuery.value, group:cardGroup.value, only:pendingOnly.value, scale:cardScale.value,
    list:cardRows.value, page:galleryPage.value, quick:quickOpen.value, ruleMode:ruleMode.value,
  };
}
let entering = false;
function loadWorkspace(d:Draft) {
  entering=true;
  const saved=editorContext(d).workspace;
  cardQuery.value=saved?.query ?? "";
  cardGroup.value=saved?.group ?? "";
  pendingOnly.value=!!saved?.only;
  cardRows.value=!!saved?.list;
  cardScale.value=saved?.scale ?? 164;
  galleryPage.value=saved?.page ?? 0;
  quickOpen.value=d.tool===1 && !!saved?.quick;
  ruleMode.value=saved?.ruleMode ?? 0;
  previousGallery.value=undefined;
  nextTick(()=>{entering=false});
}
const batchEditor=ref<{locate:(id:string,focus?:boolean)=>Promise<void>}>();
type GalleryFilter={query:string;group:string;only:boolean;page:number;selection:string};
const previousGallery=ref<GalleryFilter>();
function restoreGallery() {
  const saved = previousGallery.value;
  if(!saved) return;
  entering=true;
  cardQuery.value=saved.query;
  cardGroup.value=saved.group;
  pendingOnly.value=saved.only;
  galleryPage.value=Math.min(saved.page,pageCount.value-1);
  selected.value=gallery.value.some(r=>r.p.id===saved.selection)
    ? saved.selection : visibleCards.value[0]?.p.id ?? "";
  previousGallery.value=undefined;
  nextTick(()=>{entering=false});
}
function revealGallery(id:string, focus:boolean) {
  const currentDoc = doc.value;
  if (!currentDoc || currentDoc.tool!==1) return;
  const pos=gallery.value.findIndex(r=>r.p.id===id);
  if (pos < 0) {
    if (!focus) return;
    previousGallery.value={ query:cardQuery.value, group:cardGroup.value, only:pendingOnly.value,
      page:galleryPage.value, selection:selected.value };
    entering=true;
    clearFilters();
    nextTick(()=>{entering=false});
  }
  selected.value=id;
  const index = pos<0 ? gallery.value.findIndex(r=>r.p.id===id) : pos;
  if (index>=0) galleryPage.value=Math.floor(index/pageSize);
  nextTick(()=>{
    if(doc.value!==currentDoc || selected.value!==id) return;
    const el=document.querySelector<HTMLElement>(".playing.active,.cardRows [aria-pressed=true]");
    if (focus) el?.focus({preventScroll:true});
    el?.scrollIntoView({block:"nearest"});
  });
}
function proofChoice(id:string) {
  const fixed=!!pinned.value;
  chooseCard(id);
  if(fixed) return;
  if(doc.value?.tool===8) void batchEditor.value?.locate(id,false);
  if(doc.value?.tool===1) revealGallery(id,false);
}
async function locateProof(id:string) {
  const d=doc.value;
  if(!d || !d.items.some(p=>p.kind==="card" && p.id===id)) return;
  auxiliary.value=false;
  drawer.value="";
  if(d.tool===1) revealGallery(id,true);
  else if(d.tool===8) {
    selected.value=id;
    await nextTick();
    if(doc.value===d) await batchEditor.value?.locate(id);
  }
}
const narrowDesk = window.matchMedia("(max-width: 1140px)");
const narrowWindow = ref(narrowDesk.matches), expanded = ref(false);
narrowDesk.addEventListener("change", e => { narrowWindow.value=e.matches; expanded.value=false });
const autoFold = computed(() => professional.value && !compactUI.value && narrowWindow.value && layout.value.dock!=="bottom");
const railFolded = computed(() => autoFold.value ? !expanded.value : folded.value && !compactUI.value);
// F6 returns to the last control on each side without saving text in a layout.
let mainControl: HTMLElement | undefined, secondaryControl: HTMLElement | undefined;
function rememberControl(e:FocusEvent) {
  const el = e.target;
  if (!(el instanceof HTMLElement) || el.closest("dialog")) return;
  if (el.closest(".deskScroll")) secondaryControl=el;
  else if (el.closest(".workspace > main,.boardEditor")) mainControl=el;
}
watch([() => doc.value?.id, () => doc.value?.tool,professional, () => layout.value.pane], () => {
  mainControl=secondaryControl=undefined;
});
async function switchSide() {
  const secondary = compactUI.value ? !showSide.value : !document.activeElement?.closest(".deskPane");
  inspecting.value=false;
  drawer.value="";
  auxiliary.value=compactUI.value && secondary;
  await nextTick();
  const old = secondary ? secondaryControl : mainControl;
  const root = document.querySelector(secondary ? ".deskScroll" : ".workspace > main,.boardEditor");
  const usable = (el:Element) => !!el.getClientRects().length && !el.matches(":disabled");
  const target = old && root?.contains(old) && usable(old) ? old :
    Array.from(root?.querySelectorAll<HTMLElement>("textarea.rules,.previewRow input[aria-label='配件名称'],input[aria-label='副视图卡名']") ?? []).find(usable) ??
    Array.from(root?.querySelectorAll<HTMLElement>("textarea,select,input,button,[tabindex='0']") ?? []).find(usable);
  target?.focus();
}
function split() {
  if (!doc.value) return;
  drawer.value = "";
  inspecting.value = false;
  if (focus.value) setMinimal(false);
  const enabled = !layout.value.enabled;
  configure({ enabled });
  auxiliary.value = enabled && compactUI.value;
}
function deskButton() {
  if (!professional.value) {
    if (focus.value && layout.value.enabled) {
      setMinimal(false);
      auxiliary.value = compactUI.value;
    } else split();
  } else if (compactUI.value) {
    drawer.value = "";
    auxiliary.value = !auxiliary.value;
  } else if (inspecting.value) inspecting.value = false;
  else split();
}
const splitLabel = computed(() => !professional.value ? "专业分屏" :
  compactUI.value ? (auxiliary.value ? "返回主视图" : "查看副视图") :
  inspecting.value ? "返回分屏" : "退出分屏");
const proInspector = computed(() => professional.value && !compactUI.value && inspecting.value);
const showSide = computed(() => professional.value && compactUI.value && auxiliary.value);
const dockStyle = computed(() => professional.value ?
  { "--desk-w": layout.value.width+"px", "--desk-h": layout.value.height+"px" } : undefined);
</script>
<template>
  <header :class="{ editing: doc }" v-show="!(compactUI && focus)">
    <button class="brand" title="回到启动台" @click="home" aria-label="OpenTableGame Studio">
      <img :src="icon" alt="" /><span>OpenTableGame <b>Studio</b></span>
    </button>
    <template v-if="doc">
      <input class="name" aria-label="文档名" v-model="doc.title" />
      <div class="historyTools">
        <button :disabled="!undo.length && status !== '待保存'" title="撤销 · Ctrl / ⌘ Z" @click="history(true)">撤销</button
        ><button :disabled="!redo.length || status === '待保存'" title="重做 · Ctrl / ⌘ Shift Z" @click="history(false)">
          重做
        </button>
      </div>
    </template>
    <span class="status" :data-state="status" :title="status">{{ desktop ? "本机" : "浏览器" }} · {{ status }}</span>
    <button
      class="quick"
      @click="menu?.show()"
       :aria-label="doc ? '切换组件' : '命令面板'"
      title="命令面板 · Ctrl / ⌘ K"
    >
      <Glyph :i="10" /><span>{{ doc ? tools[doc.tool]+' ▾' : '全部工具' }}</span><kbd>{{ mac ? "⌘" : "Ctrl" }} K</kbd>
    </button>
    <button v-if="!doc || focus || railFolded"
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
        :aria-pressed="focus" class="modeSwitch"
        title="切换极简与标准模式 · F8" :aria-label="focus ? '切换标准模式' : '切换极简模式'" @click="toggle"
      ><span>{{focus?'极简':professional?'专业':'标准'}}</span><Glyph :i="14"/>
      </button>
      <button class="primary" title="将当前作品保存为可在两个版本中打开的 JSON 文件" @click="exportDoc('json')">导出 JSON</button>
    </template>
    <small v-if="previewVersion" class="previewTag" :title="previewVersion+' · 独立存储，不接收更新'">1.1 预览</small>
    <Updates v-else-if="desktop" :home="!doc" :blocked="updateBlock" />
    <PortableUpdates v-else :home="!doc" :docs="docs" :blocked="updateBlock" />
  </header>
  <button v-if="failures.size" class="saveAlert" @click="showRescue">
    {{ failures.size }} 份草稿保存失败 · 查看
  </button>
  <dialog ref="rescue" class="rescue" aria-label="保存与恢复" @cancel="reviewing && $event.preventDefault()" @close="comparison=undefined">
    <div class="line"><strong>保存与恢复</strong><button :disabled="reviewing" @click="rescue?.close()">关闭</button></div>
    <p>以下更改还没有写入草稿库。外部修改可对照后另存，空间不足时请先导出 JSON。</p>
    <section v-for="[id,f] in failures" :key="id">
      <strong>{{ f.d.title || '未命名' }}</strong>
      <p>{{ f.reason }}</p>
      <button v-if="f.reason.includes('外部更改')" :disabled="reviewing || writing.has(id)" @click="compareConflict(f)">对照两份修改</button>
      <div v-if="comparison?.failure===f" class="compareSave">
        <p>外部原稿「{{comparison.latest.draft.title}}」不会被覆盖。另存后将打开新副本。</p>
        <template v-if="comparison.plan">
          <p>外部有 {{comparison.plan.changes.length}} 项差异，其中 {{comparison.plan.changes.filter(c=>c.conflict).length}} 项双方都改过。合并时冲突处采用本窗口的值，排版等整体设置不拆分。</p>
          <div class="compareList">
            <p v-for="(c,i) in comparison.plan.changes" :key="i">
              <b :class="{conflict:c.conflict}">{{c.field}} · {{c.conflict?'保留本地':'采用外部'}}</b><br>
              本地 {{c.mine}}<br>外部 {{c.other}}
            </p>
          </div>
          <button class="primary" :disabled="reviewing || writing.has(id)" @click="keepConflict(f,true)">合并到新草稿</button>
        </template>
        <p v-else>没有可用的共同版本，仅能另存本地稿。</p>
        <button :disabled="reviewing || writing.has(id)" @click="keepConflict(f,false)">仅另存本地稿</button>
      </div>
      <div class="actions">
        <button :disabled="reviewing || writing.has(id)" @click="retry(f)">重试保存</button>
        <button class="primary" :disabled="reviewing || writing.has(id)" @click="rescueCopy(f)">导出救援副本</button>
      </div>
    </section>
    <p role="status">{{ rescueMessage }}</p>
  </dialog>
  <IdeaLab v-if="idea" :seed="idea" @create="acceptIdea" @close="idea=undefined" />
  <Resources
    v-if="resourcesOpen" :d="doc" :initial-key="knowledgeKey" @prototype="startIdea" @go="knowledgeGo"
    @close="resourcesOpen = false"
    @use="fromResource"
    @collect="fromChecklist"
  />
  <AssetDesk v-if="assetDesk" :d="doc ?? assetDesk.temp!" :docs="docs" :origin="assetDesk.id" :sets="assetDesk.sets" :file="assetDesk.file" :blank="!!assetDesk.temp"
    :category="assetDesk.category" :focus-id="assetDesk.focusId" :collect="assetDesk.collect" @applied="applySpecialty"
    @checkpoint="journal()" @close="closeLibrary" @done="assetDone" />
  <ActionBench v-if="doc?.sequence && testingAction && testingAction.doc===doc.id" :d="doc" :initial="testingAction"
    @close="testingAction=undefined"
    @edit="(s,a)=>{testingAction=undefined;editMove(s,a)}"
    @transfer="text=>{testingAction=undefined;fromText('来自行动试验台',text,'待验证问题')}"
    @save="(s,a)=>{testingAction=undefined;showSpecialty('behavior',s+':'+a,undefined,true)}" />
  <Inventory headless ref="inventoryPanel"/>
  <StudioMenu :automatic="!useDefault" @workspace="applySpace" @resources="showResources()" @prototype="ideaFromSelection()"
    @inventory="inventoryPanel?.open()" @library="showLibrary()" @specialty="showSpecialty" @experiment="experiment()"
    @reveal-control="revealControl" @properties="showProperties" @review="review=true" @objects="shelf=true" @help="help" :enabled="enabled" @settings="showAssistant(true)" @assist="showAssistant()"
    ref="menu"
    :prefs="prefs"
    :docs="docs"
    :d="doc"
    @open="open"
    @go="command"
    @restore="restore"
    @recover="id=>{home();recoveryId=id}"
    @home="home"
    @locate="locate"
    @focus="toggle"
    @save="immediate"
  />
  <Assistant
    v-if="assistantOpen"
    :settings="assistantSettings" :enabled="enabled" :starter="assistantStarter" :report="assistantReport"
    @change="(on,mode)=>{enabled=on;assistance=mode}" @apply="(to,text)=>fromText('来自设计助手 · 建议草稿',text,to)"
    :d="doc"
    :p="current"
    @close="assistantOpen = false;assistantReport=''"
  />
  <Transfer v-if="doc && conversion" :d="doc" :source="conversion"
    @cancel="conversion=undefined" @configure="prepareSequence" @accept="commitTransfer"/>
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
  <Guide :enabled="enabled" @assist="guideOpen=false;showAssistant()" v-if="guideOpen" :tool="doc?.tool" :muted="muted" @close="guideOpen=false" @toggle="setMuted(!muted)" @start="learn" @go="fromGuide"/>
  <ProfileAudit @transfer="text=>fromText('来自开局方案对照',text,'待验证问题')" :assist="showHints && assistance==='主动辅助'" @analyze="r=>{compareOpen=false;showAssistant(false,true,r)}" @edit="(s,a)=>{compareOpen=false;editMove(s,a)}" :learning="lesson===2" v-if="doc?.setup && compareOpen" :d="doc" @close="compareOpen=false" @configure="configureProfile"
    @sequence="compareOpen=false;go(11)" @records="compareOpen=false;go(5)"/>
  <Review @edit="(s,a)=>{review=false;editMove(s,a)}"
    @compare="review=false;compareOpen=true"
    v-if="doc && review"
    :d="doc"
    @close="review = false"
    @go="
      (i) => {
        review = false;
        go(i);
      }
    "
    @jump="
      (id) => {
        review = false;
        jump(id);
      }
    "
  />
  <div v-if="doc" class="docTabs" role="group" aria-label="文档与组件导航">
    <button
      title="收放导航"
      aria-label="收放导航"
      class="railToggle" aria-controls="studio-rail"
      :aria-expanded="compactUI ? drawer === 'nav' : !railFolded && !focus"
      @click="showNavigation"
    >
      ☰
    </button>
    <button v-if="compactUI" class="toolGate" aria-haspopup="dialog" aria-label="切换组件" @click="showDirectory">{{ tools[doc.tool] }} ▾</button>
    <div v-if="journey?.past.length || journey?.future.length" class="journey">
      <button
        v-if="journey?.past.length" :aria-label="'返回'+tools[journey!.past.at(-1)!]"
        :title="
          '返回 · ' +
          (tools[journey?.past.at(-1) ?? -1] || '无历史') +
          ' · Alt + ←'
        "
        :disabled="!journey?.past.length"
        @click="travel(-1)"
      >
        ← <span v-if="!compactUI">{{ tools[journey!.past.at(-1)!] }}</span>
      </button>
      <button
        v-if="journey?.future.length" aria-label="前往下一组件"
        :title="
          '前进 · ' +
          (tools[journey?.future.at(-1) ?? -1] || '无历史') +
          ' · Alt + →'
        "
        :disabled="!journey?.future.length"
        @click="travel(1)"
      >
        →
      </button>
    </div>
    <div class="tabStrip" aria-label="已打开的文档" role="group" @keydown="switchTab">
      <div v-for="d in tabs" :key="d.id" :class="{ selected: d.id === doc.id }">
        <button :aria-current="d.id===doc.id ? 'page' : undefined" :title="d.title" @click="open(d)">
          <Glyph :i="toolGlyph(d.tool)" /><span>{{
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
    <button class="pageCommands" aria-label="本页操作" aria-haspopup="dialog" title="本页操作 · Ctrl / ⌘ /" @click="localCommands">
      {{compactUI ? '操作' : '本页操作'}}<span aria-hidden="true">⌄</span>
    </button>
    <button class="splitButton" :aria-label="splitLabel" :aria-pressed="professional"
      :title="splitLabel+' · F9 · 同一份作品，两个视图'" @click="deskButton">
      <svg v-if="!compactUI" width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true">
        <rect x="1.8" y="3" width="16.4" height="14" rx="2"/><path d="M12 3v14"/>
      </svg>{{compactUI ? (professional ? (showSide?'主视图':'副视图') : '分屏') : splitLabel}}
    </button>
    <button class="guideButton" aria-label="操作指南" title="搜索操作和术语 · F1" @click="help">{{compactUI?'指南':'？ 操作指南'}}</button>
    <template v-if="!compactUI">
    <button
      class="reviewBtn"
      @click="review = true"
      title="设计检查 · Ctrl / ⌘ Shift F"
    >
      设计检查</button
    ><button title="设计对象 · Ctrl / ⌘ Shift P" @click="shelf = true">
      设计对象</button
    ><button v-if="enabled" @click="showAssistant()">设计助手</button>
    </template>
    <button
      class="inspectorToggle" aria-label="显示属性"
      :aria-pressed="compactUI ? drawer === 'props' : professional ? proInspector : !hideProps && !focus"
      title="切换属性栏 · F4" aria-controls="studio-inspector"
      @click="showProperties"
    >
      {{ compactUI ? "属性" : professional ? (proInspector ? "返回分屏" : "属性") : hideProps || focus ? "展开属性" : "收起属性" }}
    </button>
    <button v-if="compactUI" aria-haspopup="dialog" @click="drawer = ''; more?.showModal()">更多</button>
    <dialog v-if="compactUI" class="toolMenu" aria-label="文档工具" ref="more">
      <div class="line"><strong>文档工具</strong><small>{{status}}</small><button @click="more?.close()">关闭</button></div>
      <label v-if="tabs.length > 1" class="tabChoice">切换文档
        <select :value="doc.id" @change="more?.close();open(tabs.find(t=>t.id===($event.target as HTMLSelectElement).value)!)">
          <option v-for="t in tabs" :key="t.id" :value="t.id">{{ t.id === doc.id ? doc.title : t.title || '未命名' }} · {{ tools[t.tool] }}</option>
        </select>
      </label>
      <div class="toolGrid" @click.capture="($event.target as Element).closest('button') && more?.close()">
        <button v-if="professional" @click="split">关闭分屏</button>
        <button v-if="tabs.length>1" @click="closeTab(doc!.id)">关闭当前标签</button>
        <button @click="showResources(true)">相关知识</button>
        <button @click="ideaFromSelection()">创意原型</button>
        <button @click="review = true">设计检查</button>
        <button @click="shelf = true">设计对象</button>
        <button v-if="enabled" @click="showAssistant()">设计助手</button>
        <button @click="showAssistant(true)">设置</button><button @click="menu?.show()">命令面板</button>
        <button @click="help">操作指南</button><button @click="localCommands">本页操作</button>
        <button @click="home">启动台</button>
        <button v-for="name in ['版本历史','跨文档引用','工作空间']" :key="name" @click="menu?.show(name)">{{ name }}</button>
        <button @click="toggle">{{focus?"切换标准模式":"切换极简模式"}}</button>
        <button :disabled="!journey?.past.length" @click="travel(-1)">← 上一组件</button>
        <button :disabled="!journey?.future.length" @click="travel(1)">下一组件 →</button>
      </div>
    </dialog>
  </div>
  <Coach :suggestion="suggestion" @knowledge="showResources(true)" :section="sequenceTab" v-if="doc && (!muted || lesson>=0) && !focus" :d="doc" :current="current" :lesson="lesson" :compact="compactUI"
    @help="help" @go="go" @focus="pointTo" @compare="compareOpen=true" @convert="convertFirst"
    @dismiss="dismissCoach()" @complete="dismissCoach(true)"/>
  <div class="notice" role="alert" v-if="notice">
    {{ notice }} <button @click="notice = ''">关闭</button>
  </div>
  <div v-if="damagedSpace" role="alert" class="saveAlert">工作空间设置无法读取，原值已保留。<button @click="menu?.show('工作空间')">重新选择</button></div>
  <section v-if="!doc" class="launch" :class="{ dense: prefs.compact }">
    <PendingRepair v-if="problems.length" :groups="problems" :docs="docs" @refreshed="scanned" @open="open"/>
    <dialog class="copyReview" ref="copyDialog" aria-label="恢复独立副本" @close="copyPreview=[]" @cancel="busy && $event.preventDefault()">
      <h2>恢复 {{copyPreview.length}} 份独立副本</h2>
      <p>保留已有草稿和项目。副本使用新标识，重置制作进度及本机库存关联。</p>
      <ol><li v-for="d in copyPreview" :key="d.id">{{d.title}}</li></ol>
      <p v-if="copyError" role="alert">{{copyError}}</p>
      <div class="actions">
        <button :disabled="busy" @click="copyDialog?.close()">取消</button>
        <button class="primary" :disabled="busy" @click="confirmCopies">恢复为副本</button>
      </div>
    </dialog>
    <Recovery v-if="recoveryId" :id="recoveryId" @close="recoveryId=''" @open="d=>{recoveryId='';open(d)}" @backup="recoveryId='';backupOpen=backupAvailable()"/>
    <article v-if="unreadable.length" class="damageBox">
      <strong>已隔离 {{ unreadable.length }} 份无法读取的草稿，原件未改动</strong>
      <p v-for="id in unreadable" :key="id">
        {{ id }} <button @click="recoveryId=id">从历史恢复副本</button>
      </p>
    </article>
    <Launchpad :session-size="savedTabs.length" @resume-tabs="resumeTabs" @forget-tabs="forgetTabs" :docs="docs" :recent="recent" :status="status" :storage-issue="storageIssue"
      :problem="!!unreadable.length || !!failures.size || storageIssue" :desktop="desktop"
      :muted="muted" :lesson-state="lessonState" :completed-lessons="completedLessons"
      @start="startTask" @open="open" @learn="continueLesson" @import-file="input?.click()"
      @backup="backupOpen=backupAvailable()" @projects="projects=backupAvailable()" @resources="showResources()" @prototype="startIdea()" @assets="showLibrary()"
      @help="help" @settings="showAssistant(true)" @tools="showDirectory"/>
    <div class="intro" style="display:none"><input ref="input" type="file" accept=".json" @change="load" /></div>
      <Backup v-if="backupOpen" :initial-file="importFile" :docs="docs" @close="backupOpen = false;importFile=undefined"
        @restored="(group, space) => { incorporate(group); if (space) applySpace(space); }" />
      <Projects
        v-if="projects" :initial-file="importFile"
        :docs="docs"
        @close="projects = false;importFile=undefined"
        @save="incorporate"
        @open="
          (d) => {
            projects = false;importFile=undefined;
            open(d);
          }
        "
      />
  </section>
  <div
    v-else
    class="workspace" @focusin="rememberControl"
    :key="doc.id"
    :class="{ focused: focus && !compactUI, dense: prefs.compact, folded: railFolded,
      hideProps: hideProps && !compactUI && !professional, professional, proInspector, showSide }"
    :data-dock="professional ? layout.dock : undefined" :style="dockStyle"
    :data-panel="drawer" :data-focus="focus || undefined"
  >
    <button v-if="drawer" class="shade" aria-label="关闭侧栏" @click="closeDrawer"></button>
    <WorkspaceRail :ids="rail" :current="doc.tool" :name="spaceName" :temporary="!prefs.active.includes(doc.tool)"
      :drop="dropTarget" @home="home" @go="go" @directory="showDirectory" @pin="pinCurrent"
      @space="drawer='';menu?.show('工作空间')"/>
    <Board
      v-if="doc.tool === 0" :autofocus="freshNote" @started="freshNote=false" @convert="fromObject"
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
    ><button :data-studio="current?.kind==='note'?'转为卡牌 · 转化与预览':'转化与预览'" v-if="current" @click="fromObject(current)">{{current.kind==='note'?'转为卡牌':'转化与预览'}}</button><AssistantHint v-if="showHints" :tool="0" :active="assistance==='主动辅助'" @start="showAssistant(false,true)"/></Board>
    <main v-else :data-editor="toolById.get(doc.tool)?.key" :class="{ galleryPage: doc.tool === 1 }">
      <div class="line">
        <h2 class="toolTitle">
          <Glyph :i="toolGlyph(doc.tool)" :data-tone="toolTone(doc.tool)" />{{ tools[doc.tool] }}
        </h2>
        <AssistantHint v-if="showHints" :tool="doc.tool" :active="assistance==='主动辅助'" @start="showAssistant(false,true)"/>
        <select
          class="designProfile" v-if="doc.setup && (doc.tool===2 || doc.tool===11)"
          aria-label="快速切换开局"
          :value="doc.setup.selected"
          @change="
            (e) =>
              selectProfile(doc!, Number((e.target as HTMLSelectElement).value))
          "
        >
          <option v-for="(v, i) in doc.setup.profiles" :key="i" :value="i">
            {{ v.name }}
          </option>
        </select>
        <template v-if="doc.tool===2">
          <button @click="go(6)">开局配置</button>
          <button data-studio="推演机制" @click="go(11)">推演机制</button>
        </template>
        <button v-if="doc.tool===11 || doc.tool===6" @click="go(2)">规则书</button>
        <button v-if="doc.tool===11 && !doc.sequence" @click="go(6)">开局配置</button>
        <button v-if="doc.tool===8" @click="go(1)">卡牌设计</button>
        <button v-if="doc.tool===8" data-studio="开局配置" @click="go(6)">开局配置</button>
        <template v-if="doc.tool===6">
          <button data-studio="起手概率" @click="openOdds">起手概率</button>
          <button @click="go(11)">机制编排</button>
          <button @click="go(10)">虚拟试摆</button>
        </template>
        <button v-if="doc.tool===1 || doc.tool===8" data-studio="卡牌资产" class="assetCommand" @click="showLibrary()" title="存入个人库，在其他桌游中复制或引用">卡牌资产</button>
        <button data-studio="新增卡牌" v-if="doc.tool === 1" class="primary" @click="add(); current && quickEdit(current)">
          ＋ 新卡牌</button
        ><button data-studio="导出 Markdown" v-if="doc.tool === 2" @click="exportDoc('md')">
          导出 Markdown
        </button>
      </div>
      <TrialPath v-if="[9,3,10,5].includes(doc.tool)" :d="doc" @go="go" @locate="locate" />
      <SequencePanel ref="sequenceEditor" @assets="id=>showSpecialty('behavior',id)" @experiment="experiment" @transfer="(title,text)=>conversion={label:'来自机制编排 · '+title,title,text,to:'新增卡牌'}" @section="sequenceTab=$event" @compare="compareOpen=true"
        v-if="doc.tool === 11" @checkpoint="journal()" @write-rules="(index)=>{writtenIndex=index;ruleMode=0;go(2)}"
        :target="targetMove" :destination="destination"
        :d="doc"
        @go="go"
      />
      <Tabletop v-if="doc.tool === 10" :d="doc" @rules="go(2)" @go="go" @checkpoint="journal()" /><template
        v-if="doc.tool === 1"
        ><p v-if="!cards.length">新建卡牌，或在画板中选择便签转为卡牌。</p>
        <section class="workStrip cardStrip" v-if="current?.kind === 'card'" aria-label="当前卡牌">
          <div class="actions">
            <b class="activeTitle">{{current.title || '未命名'}} · {{current.n}} 张</b>
            <button class="primary" :aria-expanded="quickOpen" title="选中卡牌后按 F2 或双击卡面" @click="quickOpen?quickOpen=false:quickEdit(current)">{{quickOpen?'完成编辑':'快速编辑'}}</button>
            <button @click="editing=current">排版</button>
            <button :disabled="busy" title="仅导出这一张 PDF，不计入制作批次" @click="proofCard(current)">单卡试印</button>
            <button @click="go(8)">批量调整</button>
            <button v-if="current.setLink" class="assetCommand" @click="showSets()">核对整组 · v{{current.setLink.version}}</button>
            <button v-if="current.assetLink" class="assetCommand" @click="showLibrary(current)">核对引用 · v{{current.assetLink.version}}</button>
          </div>
          <div v-if="quickOpen" class="cardFields" @keydown.esc="e=>{if(!e.isComposing){e.stopPropagation();quickOpen=false}}">
            <label>卡名<input ref="quickTitle" v-model="current.title" aria-label="快速编辑卡名" /></label>
            <label>基础张数<input type="number" min="1" max="99" v-staged-number="current.n" @change="editCount(current,num($event,99))"/></label>
            <label>卡牌效果<textarea rows="2" v-model="current.text" placeholder="例如 消耗 2 枚齿轮，修复一段轨道"></textarea></label>
            <small v-if="current.countLink">修改张数会局部覆盖公式 {{current.countLink.formula}}，可在属性恢复。</small>
          </div>
        </section>
        <div v-if="current?.kind === 'card' || cardStats" class="cardSecondary">
        <div class="actions cardActions" v-if="current?.kind === 'card'">
          <button data-studio="转化与预览" @click="fromObject(current)">转化与预览</button>
          <button data-copy data-studio="复制当前卡牌" title="复制当前卡牌 · Ctrl / ⌘ D" @click="duplicateObject(current)">复制当前卡牌</button
          ><button data-studio="检查与制作" @click="go(4)">检查与制作</button>
        </div>
        <div v-if="cardStats" class="cardStats">
          <b>{{ cardStats.name }}</b
          ><span>{{ cardStats.copies }} / {{ cardStats.total }} 张</span>
          <span
            v-if="cardStats.draws !== undefined"
            title="不放回随机抽取，单名玩家起手至少有一张所选卡牌的概率"
            >起手 {{ cardStats.draws }} 张 · 至少一张
            {{
              cardStats.probability === undefined
                ? "牌数不足"
                : (100 * cardStats.probability).toFixed(1) + "%"
            }}</span
          >
          <button
            v-for="entry in cardStats.references"
            :key="entry.stage"
            @click="editMove(entry.stage, entry.action)"
            title="定位到关联行动"
          >
            关联阶段 · {{ entry.name }} ↗
          </button>
        </div>
        </div>
        <div class="galleryBar" v-if="cards.length">
          <button v-if="previousGallery" @click="restoreGallery">← 返回原筛选</button>
          <div class="filters">
            <input
              type="search"
              aria-label="筛选卡牌"
              placeholder="搜索卡名、内容或牌堆"
              v-model="cardQuery"
            /><select aria-label="筛选牌堆" v-model="cardGroup">
              <option value="">全部牌堆</option>
              <option
                v-for="(rows, k) in Object.fromEntries(piles)"
                :value="k"
                :key="k"
              >
                {{ k }} · {{ rows.reduce((n, r) => n + r.total, 0) }} 张
              </option>
            </select>
            <button
              :aria-pressed="pendingOnly"
              @click="pendingOnly = !pendingOnly"
            >
              待补打
            </button>
            <div class="seg">
              <button :aria-pressed="!cardRows" @click="cardRows = false">
                画廊</button
              ><button :aria-pressed="cardRows" @click="cardRows = true">
                列表
              </button>
            </div>
          </div>
          <div class="deckTools">
            <template v-if="pageCount > 1"
              ><button :disabled="galleryPage === 0" @click="changePage(-1)">
                上一页</button
              ><span>{{ galleryPage + 1 }} / {{ pageCount }}</span
              ><button
                :disabled="galleryPage + 1 === pageCount"
                @click="changePage(1)"
              >
                下一页
              </button></template
            >
            <b>{{ gallery.length }} 种 · {{ galleryTotal }} 张</b>
            <button
              v-if="cardGroup || cardQuery || pendingOnly"
              @click="clearFilters"
            >
              清除筛选</button
            ><button :disabled="!gallery.length" @click="setPile">
              批量归堆
            </button>
            <input
              v-if="!cardRows"
              type="range"
              aria-label="卡面缩放"
              min="120"
              max="320"
              v-model.number="cardScale"
            />
          </div>
        </div>
        <p v-if="cards.length && !gallery.length" class="empty">
          没有匹配的卡牌，请调整筛选条件。
        </p>
        <div v-if="cardRows" class="cardRows">
          <button
            v-for="{ p, n, total } in visibleCards"
            :key="p.id"
            :aria-pressed="p === current"
            @click="selected = p.id"
            @dblclick="quickEdit(p)"
            @keydown.f2.prevent.stop="quickEdit(p)"
            title="单击选中 · 双击或按 F2 快速编辑"
          >
            <b>{{ p.title }}</b
            ><span>{{ pileName(p) }}</span
            ><small>{{ resolved(doc, p) }}</small
            ><b>{{ total }} 张</b
            ><small>{{ n ? "待印 " + n : "已备齐" }}</small>
          </button>
        </div>
        <div
          v-else
          class="deck"
          :style="{
            gridTemplateColumns:
              'repeat(auto-fill,minmax(min(100%,' + cardScale + 'px),1fr))',
          }"
        >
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
            :aria-label="p.layout ? p.title + ' × ' + total : undefined"
            v-for="{ p, total } in visibleCards"
            :key="p.id"
            :class="{ active: current === p }"
            @click="selected = p.id"
            @dblclick="quickEdit(p)"
            @keydown.f2.prevent.stop="quickEdit(p)"
            title="单击选中 · 双击或按 F2 快速编辑"
          >
            <FacePreview v-if="p.layout" :d="doc" :p="p" /><template v-else
              ><i></i><b>{{ p.title }}</b
              ><span>{{ resolved(doc, p) }}</span
              ><small v-if="p.pile" class="pileTag">{{
                p.pile
              }}</small></template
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
              >× {{ total }}</small
            >
          </button>
        </div></template
      >
      <template v-if="doc.tool === 2">
        <div class="seg">
          <button :data-studio="v + '规则'"
            v-for="(v, i) in ['编写', '对照', '阅读']"
            :key="i"
            :aria-pressed="ruleMode === i"
            @click="ruleMode = i"
          >
            {{ v }}
          </button>
        </div>
        <section class="workStrip ruleTools" v-if="ruleMode!==2" aria-label="规则插入">
          <div class="actions">
            <label>插入位置
              <select aria-label="插入位置" :value="chapterIndex" @change="jumpRule(Number(($event.target as HTMLSelectElement).value))">
                <option :value="-1">规则正文</option>
                <option v-for="(ch,i) in doc.chapters" :key="i" :value="i">{{i+1}} · {{ch.name || '未命名章节'}}</option>
              </select>
            </label>
            <select v-if="cards.length" aria-label="插入卡牌文字副本" @change="e=>{
              const select=e.target as HTMLSelectElement;
              const row=cards.find(r=>r.p.id===select.value);
              if(row)insertRule(cardRule(doc!,row.p));
              select.value='';
            }">
              <option value="">插入卡牌文字副本…</option>
              <option v-for="{p} in cards" :key="p.id" :value="p.id">{{p.title || '未命名'}} · {{pileName(p)}}</option>
            </select>
          </div>
          <small>点正文或章节放置光标。卡牌副本可自由改写，人数、金币和牌库随方案变化。</small>
          <div class="ruleInsert">
          <button @click="insertRule('## ')">小节</button
          ><button @click="insertRule('{人数}')">人数</button
          ><button @click="insertRule('{起始金币}')">起始金币</button
          ><button @click="insertRule('[[牌库]]')">牌库</button
          ><button v-if="doc.sequence" @click="insertRule('[[流程]]')">
            回合流程</button
          ><button @click="insertRule('{{桌面}}')">开局图</button>
        </div>
          <button data-studio="转化选段或全文" v-if="ruleBody.trim()" @click="convertRule">转化选段或全文</button>
        </section>
        <div :class="{ compareRules: ruleMode === 1 }">
          <div v-show="ruleMode !== 2">
            <textarea
              data-studio="编辑规则正文" ref="ruleInput" @focus="focusChapter()" @blur="rememberCaret"
              aria-label="规则正文"
              class="rules"
              v-model="doc.rules"
              placeholder="用 Markdown 编写规则。输入 {价格} 引用共享价格。"
            ></textarea>
            <Rules :d="doc" @insert="insertRule" @focus-chapter="focusChapter" @chapter-blur="chapterBlur"
              @ready="restoreChapter()" @jump="jumpRule" :active="chapterIndex" :written-index="writtenIndex" @located="writtenIndex=undefined" />
          </div>
          <div class="rulePreview">
            <h3>替换变量后</h3>
            <article>{{ resolved(doc) }}</article>
          </div>
        </div></template
      >
      <template v-if="doc.tool === 3"
        ><button v-if="doc.sequence" class="actionTest" data-studio="行动试验台" @click="experiment()">行动试验台 · 单独验证一条行动</button>
        <Analysis :d="doc" @checkpoint="journal()" @go="go" /><Extensions :d="doc" /><FlowLab @checkpoint="journal()" @go="go"
          :inspect="inspect"
          :d="doc"
          @edit="locate"
        />
        <article>
          <h3>最多能交易几次？</h3>
          <label
            >起始金币<input
              type="number"
              v-staged-number="startCoins(doc)"
              @change="(currentSetup(doc) ?? doc).coins = num($event)"
          /></label>
          <p>每次支付 {{ doc.price }} 枚，无额外收入和借贷。</p>
          <strong>{{ Math.floor(startCoins(doc) / doc.price) }} 次</strong> ·
          剩余 {{ startCoins(doc) % doc.price }} 枚
        </article>
        <article>
          <h3 id="odds" tabindex="-1">起手至少抽到 1 张目标牌</h3>
          <label v-if="oddsCards.length">带入当前牌堆<select aria-label="带入当前牌堆" v-model="oddsId">
            <option value="">手动计算</option><option v-for="v in oddsCards" :key="v.id" :value="v.id">{{v.name}} · {{v.title}} × {{v.n}}</option>
          </select></label>
          <div class="line">
            <label
              >牌库总数<input
                type="number"
                v-staged-number="deck"
                @change="oddsId=''; deck = num($event)" /></label
            ><label
              >目标牌<input
                type="number"
                v-staged-number="target"
                @change="oddsId=''; target = num($event)" /></label
            ><label
              >抽取张数<input
                type="number"
                v-staged-number="draw"
                @change="oddsId=''; draw = num($event)"
            /></label>
          </div>
          <p>随机洗牌，不放回抽取 · {{oddsSource ? oddsSource.name+' 中抽 '+draw+' 张，至少一张「'+oddsSource.title+'」' : '临时计算'}}</p>
          <strong>{{ chance }}</strong>
          <button :disabled="!chance.endsWith('%')" data-studio="起手概率带到试玩" @click="useOdds">带到试玩</button>
        </article></template
      >
      <Methods @prototype="startIdea" :key="methodRevision" @collect="fromChecklist"
        @issue="locate"
        v-if="doc.tool === 9"
        :d="doc"
        @board="locate"
        @go="go"
      />
      <Batch ref="batchEditor" :library-revision="libraryRevision" @assets="(p)=>showLibrary(p)" @sets="(ids)=>showSets(ids)"
        v-if="doc.tool === 8"
        :d="doc" :plan="pendingCounts.get(doc)"
        :active-id="professional && layout.pane==='card' ? selected : undefined" @inspect="selected=$event"
        @stage="plan=>plan?pendingCounts.set(doc!,plan):pendingCounts.delete(doc!)"
        @confirm="confirmCounts"
        @card="selectCard"
        @kit="go(4)"
        @edit="(t) => (editing = t)"
      />
      <Atlas ref="atlasEditor" @assets="id=>showSpecialty('parts',id)"
        @layout="(t) => (editing = t)"
        v-if="doc.tool === 7 && doc.atlas"
        :d="doc"
        :initial="tileId"
        @kit="go(4)"
        @source="(id) => locate(doc!.items.find((p) => p.id === id))"
      />
      <Config @go="go" @compare="compareOpen=true" v-if="doc.tool === 6" :doc="doc" @list="go(4)" />
      <template v-if="doc.tool === 4">
        <Preflight @go="go" :d="doc" :rows="cards" @edit="selectCard" @tile="editTile" />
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
        <Runs :d="doc" />
        <div v-if="readyRuns.length" class="trialStart">
          <div><b>准备试玩</b><small>与当前配置和价格一致的已制作批次，每类只取最近一次。分批印件请在试玩中补选配套批次，并核实实物。</small></div>
          <button @click="testKit">{{ doc.sessions?.[0] && !doc.sessions[0].end ? '继续当前试玩' : '带入试玩 · ' + readyRuns.length + ' 类配件' }}</button>
        </div>
        <h3 id="kitCards" tabindex="-1">卡牌</h3>
        <PrintOptions :d="doc" :rows="cards" />
        <p>默认 63 × 88 mm　·　按尺寸分批拼版　·　打印比例 100%</p>
        <KitCards :d="doc" :rows="cards" @edit="selectCard" />
        <CardLots v-if="cardTotal && !(doc.setup && problem(doc.setup))" :key="doc.id" :rows="cards" :busy="busy"
         @print="lot=>exportDoc('pdf',lot.only,false,undefined,'card',lot)" />
        <p v-if="cardTotal>1200">本次共 {{cardTotal}} 张，超过单份 PDF 上限。请在上方「分批导出卡牌」中选择批次。</p>
        <p v-if="!cards.length">请先在卡牌设计中添加卡牌。</p>
        <div
          v-else-if="
            cards.some((c) => c.total) && !(doc.setup && problem(doc.setup))
          "
          class="actions"
        >
          <button data-studio="导出全部卡牌 PDF" data-guide="pdf" class="primary" :disabled="busy || cardTotal>1200" @click="exportDoc('pdf')">
            全部 PDF · 仅卡牌</button
          ><button :disabled="busy || !pending || pending>1200" @click="exportDoc('pdf', true)">
            仅补打 {{ pending }} 张</button
          ><button
            :disabled="busy || (!pending && !pendingRun(doc, 'made'))"
            @click="made"
          >
            {{pendingRun(doc, "made")?.lot ? "确认最近卡牌批次" : "确认全部制作完成"}}
          </button>
        </div>
        <p>
          快捷确认按最近待确认的卡牌批次登记。没有待确认批次时可手动登记当前清单。
          <button v-if="readyRuns.length" @click="testKit">前往试玩核对批次 →</button>
        </p></template
      >
      <template v-if="doc.tool === 5"
        ><p v-if="doc.setup">{{ describe(doc.setup) }}</p>
        <label v-if="issues.length"
          >关联试玩问题<select
            class="issuePick"
            :disabled="!!doc.sessions?.[0] && !doc.sessions[0].end"
            :value="doc.playIssue ?? ''"
            @change="doc.playIssue = ($event.target as HTMLSelectElement).value"
          >
            <option value="">常规记录</option>
            <option v-for="p in issues" :key="p.id" :value="p.id">
              {{ p.area || "画板" }} · {{ p.title }} · {{ p.issue }}
            </option>
          </select></label
        >
        <div v-if="linkedIssue(doc.playIssue)?.issue" class="issueProgress">
          <span>验证进度</span>
          <button v-for="step in issueSteps" :key="step"
            :aria-pressed="linkedIssue(doc.playIssue)?.issue === step"
            @click="linkedIssue(doc.playIssue)!.issue = step">{{ step }}</button>
        </div>
        <section class="workStrip playEntry" aria-label="快速记录">
          <div class="actions">
            <b>试玩笔记</b>
            <label>分类<select aria-label="记录分类" :value="doc.playTag||''" @change="doc.playTag=($event.target as HTMLSelectElement).value">
              <option value="">一般观察</option>
              <option v-for="tag in observationTags" :key="tag">{{tag}}</option>
            </select></label>
            <small v-if="doc.sessions?.[0] && !doc.sessions[0].end">计时中 · {{activeRound(doc)?'第 '+activeRound(doc)+' 回合':'开局'}}</small>
            <Qty v-else :model-value="doc.playRound??0" @update:model-value="n=>doc!.playRound=n">轮次 · 0 开局</Qty>
          </div>
        <textarea
          data-studio="撰写试玩笔记" data-guide="play" aria-label="试玩笔记"
          @keydown="submitPlay"
          v-model="doc.playDraft"
          placeholder="哪一步卡住了？下次准备试什么？"
        ></textarea
        ><div class="actions entryActions">
        <button v-if="doc.plays.length" @click="showFeedback">查看反馈 · {{doc.plays.length}}</button>
        <button title="记录本轮 · Ctrl / ⌘ Enter" data-studio="记录本轮"
          @click="recordNote(doc)"
          class="primary"
          :disabled="!doc.playDraft?.trim()"
        >
          记录本轮
        </button></div>
        </section>
        <Play :key="doc.id" :d="doc" :use-kit="useKit === doc.id" @loaded="useKit=''" @kit="go(4)" />
        <FeedbackList v-if="doc.plays.length" :d="doc"
          @locate="locate" @follow="followUp"
          @transfer="(v,to)=>fromText('来自试玩记录 · '+fmt(v.date),v.text,to,v)" />
      </template>
    </main>
    <DeskPane v-if="professional" :layout="layout" :d="doc" :rows="cards" :selected="previewId"
      :pinned="pinned" :main-id="selected" :compact="compactUI" @configure="configure" @pin="pinCard"
      @select="proofChoice" @locate="locateProof"
      @go="go" @edit="editing=$event" @close="split"/>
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
      v-if="prototyping" @idea="ideaFromSelection"
      :picked="picked"
      :initial-shape="initialShape"
      :d="doc"
      :selected="selected"
      @close="prototyping = false"
      @generate="generate"
      @promote="promote"
      @print="(batch, shape) => exportDoc('pdf', false, false, batch, shape)"
    />
    <aside id="studio-inspector" :aria-label="tools[doc.tool]+'属性'">
      <div class="inspectorName">
        <Glyph :i="toolGlyph(doc.tool)" :data-tone="toolTone(doc.tool)" />
        <div><strong>{{tools[doc.tool]}} · 属性</strong><small v-if="current && doc.tool<2">{{ current.title || '未命名' }}</small></div>
        <button v-if="compactUI" class="closeProps" @click="closeDrawer">完成</button>
        <button v-else aria-label="折叠属性栏" :title="professional?'返回副视图 · F4':'收起属性 · F4'" @click="showProperties">{{professional?'返回分屏':'›'}}</button>
      </div>
      <div
        class="resizePanel"
        role="separator" tabindex="0" aria-orientation="vertical" aria-label="属性栏宽度"
        aria-valuemin="210" aria-valuemax="460" :aria-valuenow="panelWidth"
        title="拖动或用左右方向键调整，双击恢复默认宽度"
        @dblclick="resetPanel" @keydown="adjustPanel"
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
      <div id="batchLibrary" tabindex="-1"></div>
      <div id="tileInspector"></div>
      <Layers
        v-if="!doc.tool"
        :d="doc"
        :current="current"
        @clear="selected = ''"
      />
      <template v-if="current && doc.tool < 2"
        ><h3>{{ current.kind === "note" ? "便签" : "卡牌" }}属性</h3>
        <p
          v-if="
            current.kind === 'card' &&
            doc.tool === 1 &&
            !gallery.some((r) => r.p.id === current?.id)
          "
          class="hint"
        >
          当前卡牌已不在筛选结果内
        </p>
        <button data-studio="视觉排版"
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
          <label
            >所属牌堆<input
              aria-label="所属牌堆"
              list="knownPiles"
              placeholder="主牌堆"
              :value="current.pile"
              @change="
                (e) => {
                  const name = (e.target as HTMLInputElement).value.trim();
                  if (name.includes(']')) {
                    (e.target as HTMLInputElement).value = current!.pile || '';
                    notice = '请移除右方括号';
                  } else {
                    current!.pile = name;
                    clearFilters();
                  }
                }
              "
          /></label>
          <datalist id="knownPiles">
            <option v-for="v in piles.keys()" :key="v" :value="v" />
          </datalist>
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
          @click="fromObject(current)"
        >
          转为卡牌
        </button>
        <template v-else
          ><label
            >制作数量<input data-guide="copies"
              type="number"
              v-staged-number="current.n"
              @change="editCount(current, num($event, 99))"
          /></label>
          <CountBinding :d="doc" :p="current" />
          <label v-if="current.text.includes('{价格}')"
            >卡牌价格 · {{ current.price === null ? "跟随共享" : "仅此卡"
            }}<input
              type="number"
              v-staged-number="current.price ?? doc.price"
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
        <button v-if="doc.tool===0" data-copy data-studio="复制当前对象" title="复制当前对象 · Ctrl / ⌘ D" @click="duplicateObject(current)">复制当前对象</button>
        <button class="danger" @click="remove">移除对象</button>
        <hr
      /></template>
      <div v-if="doc.setup">
        <h3>当前开局</h3>
        <select
          v-if="![2,4,6,11].includes(doc.tool)"
          aria-label="快速切换开局"
          :value="doc.setup.selected"
          @change="
            (e) =>
              selectProfile(doc!, Number((e.target as HTMLSelectElement).value))
          "
        >
          <option v-for="(v, i) in doc.setup.profiles" :key="i" :value="i">
            {{ v.name }}
          </option>
        </select>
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
      <p role="alert" v-if="doc.items.some(p=>p.countLink && !p.countLink.override && countResult(doc!,p.countLink.formula)===undefined)">有张数公式超出 1 至 99 或缺少开局配置，暂用上次有效值。请在批量设计中检查。</p>
      <label
        >交易价格 · 金币<input
          type="number"
          v-staged-number="doc.price"
          @change="doc.price = num($event)"
      /></label>
      <p>修改后更新文档内引用 {价格} 的规则和卡牌，保留单卡特价。</p>
      <Variables
        :key="doc.id + '-' + doc.tool + '-' + selected"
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
