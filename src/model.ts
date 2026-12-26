import { validTag, type FamilyTag } from "./familyTag.ts";
import { validArena, type Arena } from "./arena.ts";
import { validStudy, type Goal, type Decision } from "./study.ts";
import { validForms, type Form, type ResponseRecord } from "./questionnaire.ts";
import { validTraceEvidence, type TraceEvidence } from "./traceEvidence.ts";
import { validSequence, type Sequence } from "./engine.ts";
import { validSetLink, type SetLink } from "./cardSet.ts";
import { validCardLink, type CardLink } from "./cardAsset.ts";
import { rules, validDesign, type Design } from "./design.ts";
import { validRuns, type Run } from "./production.ts";
import { validExperiment, type Experiment } from "./compare.ts";
import { validExercises, type Exercise } from "./practice.ts";
import { validNetwork, type Stroke, type Route } from "./network.ts";
import { validPress, type Press } from "./press.ts";
import {cardFaces} from "./printVariants.ts";
import {
  render,
  validVariables,
  validBase,
  validFlow, validCount, refreshCounts,
  type Variable,
  type Baseline,
} from "./variables.ts";
import { validRef, type Reference } from "./workspace.ts";
import {
  libraryValid,
  layoutValid,
  type Layout,
  type Template,
} from "./layout.ts";

import { validAtlas, type Atlas } from "./atlas.ts";
import { validStage, type Stage } from "./stage.ts";
import { initial, type Setup, validateSetup } from "./setup.ts";
import { tools, isTool } from "./catalog.ts";
export { tools };
export const roles = {
  income: "每轮产出",
  pool: "初始库存",
  drain: "每轮消耗",
  goal: "目标需求",
};
export type Flow = {
  binding?: string;
  override?: boolean;
  role: keyof typeof roles;
  amount: number | null;
};
export type Method = { name: string; prompts: string[] };
export type Piece = {
  assetLink?: CardLink;
  setLink?: SetLink;
  countLink?: import("./variables.ts").CountLink;
  pile?: string;
  category?: string;
  back?: Layout;
  baseline?: Baseline;
  reference?: Reference;
  issue?: "待验证" | "需调整" | "已解决";
  templateId?: string;
  layout?: Layout;
  id: string;
  title: string;
  text: string;
  n: number;
  x: number;
  y: number;
  kind: "note" | "card";
  price: number | null;
  flow?: Flow;
  area?: string;
  layer?: string;
  sourceId?: string;
};
export type Draft = Design & {
  sequence?: Sequence;
  arena?: Arena;
  family?: FamilyTag;
  runs?: Run[];
  project?: { id: string; name: string; source?: string; familySource?: string };
  ink?: Stroke[];
  routes?: Route[];
  debugSeed?: number;
  back?: Layout;
  press?: Press;
  variables?: Variable[];
  exercises?: Exercise[];
  experiment?: Experiment;
  methodDraft?: Method;
  methods?: Method[];
  playIssue?: string;
  goals?: Goal[];
  goalId?: string;
  decisions?: Decision[];
  forms?: Form[];
  playKind?: "quote" | "note" | "plan";
  playRole?: string;
  assets?: string[];
  templates?: Template[];
  media?: Record<string, string>;
  id: string;
  version: 1;
  title: string;
  date: number;
  atlas?: Atlas;
  tileMade?: Draft["made"];
  stage?: Stage;
  trial?: {
    rounds: number;
    seed?: number;
    entries: { pool: string; goal: string; chance: number; extra: number }[];
  };
  tool: number;
  coins: number;
  price: number;
  items: Piece[];
  links: string[][];
  rules: string;
  playDraft?: string;
  playTag?: string;
  playRound?: number;
  tableMemo?: {
    snapshot:{configuration:string;price:number;goalId?:string;goalTitle?:string;issueId?:string;issueTitle?:string};
    text:string; tag:string; round:number;
  };
  setup?: Setup;
  tokenMade?: Draft["made"];
  plays: {
    id?: string;
    sessionId?: string;
    goalId?: string;
    goalTitle?: string;
    response?: ResponseRecord;
    trace?: TraceEvidence;
    kind?: "quote" | "note" | "plan";
    role?: string;
    tag?: string;
    round?: number;
    source?: "table" | "note" | "session" | "simulation";
    followUps?: string[];
    date: number;
    text: string;
    price: number;
    configuration?: string;
    issueId?: string;
    issueTitle?: string;
  }[];
  made: Record<string, { key: string; n: number }>;
};
export function piece(
  title: string,
  kind: Piece["kind"] = "note",
  x = 100,
  y = 100,
  text = "",
): Piece {
  return {
    id: crypto.randomUUID(),
    title,
    text,
    n: 1,
    x,
    y,
    kind,
    price: null,
  };
}
export function create(tool = 0, demo = false): Draft {
  const items = demo
    ? [
        piece("林场", "note", 80, 70, "每回合获得 2 份木材"),
        piece(
          "木材商人",
          "card",
          390,
          140,
          "支付 {价格} 枚金币，获得 1 份木材。",
        ),
        piece("港口", "card", 100, 360, "交付 4 份木材，获得 1 张订单。"),
      ]
    : tool === 8 || tool === 9 || tool === 11
      ? []
      : [piece(tool === 1 ? "新卡牌" : "新想法", tool === 1 ? "card" : "note")];
  return {
    id: crypto.randomUUID(),
    version: 1,
    title: demo ? "雾港集市" : "未命名 · " + tools[tool],
    date: Date.now(),
    tool,
    coins: 6,
    setup: tool === 6 || tool === 11 ? initial(6) : undefined,
    price: 2,
    items,
    links: demo
      ? [
          [items[0].id, items[1].id],
          [items[1].id, items[2].id],
        ]
      : [],
    rules: demo
      ? "# 雾港集市\n\n每人起始 {起始金币} 枚金币。\n\n## 交易\n\n支付 {价格} 枚金币，获得 1 份木材。交付 4 份木材即可完成一张订单。"
      : "",
    plays: [],
    made: {},
  };
}
export const resolved = (d: Draft, p?: Piece) =>
  render(d, p?.text ?? rules(d), p?.price);
export function manifestRow(d: Draft, p: Piece) {
  const {key,total,pending}=cardFaces(d,p);
  return {p,key,total,n:pending};
}
export function manifest(d: Draft) {
  return d.items
    .filter((p) => p.kind === "card")
    .map((p) => manifestRow(d, p));
}
// A single-document fork keeps its edition lineage but cannot join the live
// group with a duplicate member key. Multi-document restores remap as a unit.
export function isolateFamily(d: Draft) {
  if (!d.family) return;
  if (d.family.kind === "base") d.family.lineage ??= d.family.group;
  d.family.group = crypto.randomUUID();
}
export function imported(data: string): Draft {
  return validateDraft(JSON.parse(data));
}
export function validateDraft(d: any, local = false): Draft {
  const num = (v: any) => Number.isSafeInteger(v) && v > 0 && v <= 9999;
  if (
    !d ||
    !validTag(d.family, v=>validateDraft(v,true)) || !validSequence(d.sequence) || !validArena(d.arena) ||
    !validDesign(d) ||
    !validRuns(d.runs) ||
    !validPress(d.press) ||
    !layoutValid(d.back, d) ||
    !validAtlas(d.atlas) ||
    !libraryValid(d) ||
    (d.assets !== undefined &&
      (!Array.isArray(d.assets) ||
        !d.assets.every(
          (id: unknown) =>
            typeof id === "string" && d.media && Object.hasOwn(d.media, id),
        ))) ||
    !validExperiment(d.experiment) ||
    !validExercises(d.exercises) ||
    (d.methodDraft !== undefined &&
      (!d.methodDraft ||
        typeof d.methodDraft.name !== "string" ||
        !Array.isArray(d.methodDraft.prompts) ||
        !d.methodDraft.prompts.length ||
        d.methodDraft.prompts.length > 12 ||
        d.methodDraft.prompts.some((s: unknown) => typeof s !== "string"))) ||
    (d.methods !== undefined &&
      (!Array.isArray(d.methods) ||
        !d.methods.every(
          (m: any) =>
            m &&
            typeof m.name === "string" &&
            Array.isArray(m.prompts) &&
            m.prompts.length > 0 &&
            m.prompts.length <= 12 &&
            m.prompts.every((s: unknown) => typeof s === "string"),
        ))) ||
    (d.playIssue !== undefined && typeof d.playIssue !== "string") ||
    !validStage(d) ||
    (d.trial !== undefined &&
      (!d.trial ||
        (d.trial.seed !== undefined && !num(d.trial.seed)) ||
        !num(d.trial.rounds) ||
        d.trial.rounds > 100 ||
        !Array.isArray(d.trial.entries) ||
        !d.trial.entries.every(
          (e: any) =>
            e &&
            typeof e.pool === "string" &&
            typeof e.goal === "string" &&
            (e.chance === 0 || (num(e.chance) && e.chance <= 100)) &&
            (e.extra === 0 || num(e.extra)),
        ) ||
        new Set(d.trial.entries.map((e: any) => e.pool)).size !==
          d.trial.entries.length)) ||
    (d.playTag!==undefined && typeof d.playTag!=="string") ||
    (d.playRound!==undefined && d.playRound!==0 && !num(d.playRound)) ||
    (d.tableMemo!==undefined && (!d.tableMemo || typeof d.tableMemo.text!=="string" ||
      typeof d.tableMemo.tag!=="string" || (d.tableMemo.round!==0 && !num(d.tableMemo.round)) ||
      !d.tableMemo.snapshot || typeof d.tableMemo.snapshot.configuration!=="string" ||
      !num(d.tableMemo.snapshot.price) ||
      (d.tableMemo.snapshot.issueId!==undefined && typeof d.tableMemo.snapshot.issueId!=="string") ||
      (d.tableMemo.snapshot.issueTitle!==undefined && typeof d.tableMemo.snapshot.issueTitle!=="string"))) ||
    (d.playDraft !== undefined && typeof d.playDraft !== "string") ||
    !validVariables(d.variables) ||
    d.version !== 1 ||
    (d.setup !== undefined && !validateSetup(d.setup)) ||
    typeof d.title !== "string" ||
    typeof d.rules !== "string" ||
    !num(d.price) ||
    !num(d.coins) ||
    !Number.isInteger(d.tool) ||
    !isTool(d.tool) ||
    !Array.isArray(d.items) ||
    !Array.isArray(d.links) ||
    !Array.isArray(d.plays) ||
    !d.plays.every(
      (p: any) =>
        p &&
        typeof p.text === "string" &&
        (p.trace===undefined || p.source==="simulation" && validTraceEvidence(p.trace)) &&
        (p.tag===undefined || typeof p.tag==="string") &&
        (p.source===undefined || ["note","table","session","simulation"].includes(p.source)) &&
        (p.round===undefined || p.round===0 || Number.isSafeInteger(p.round) && p.round>0) &&
        (p.followUps===undefined || Array.isArray(p.followUps) && p.followUps.every((id:unknown)=>typeof id==="string")) &&
        (p.issueId === undefined || typeof p.issueId === "string") &&
        (p.issueTitle === undefined || typeof p.issueTitle === "string") &&
        (p.configuration === undefined ||
          typeof p.configuration === "string") &&
        typeof p.date === "number" &&
        num(p.price),
    ) || !validStudy(d) || !validForms(d)
  )
    throw Error("无法读取此文档");
  const ids = new Set();
  for (const p of d.items) {
    if (
      !p ||
      (p.pile !== undefined && typeof p.pile !== "string") ||
      !validBase(p.baseline) ||
      !validRef(p.reference) ||
      (p.setLink !== undefined && (p.kind !== "card" || !validSetLink(p.setLink))) ||
      (p.assetLink !== undefined && (p.kind !== "card" || !validCardLink(p.assetLink))) ||
      (p.issue !== undefined &&
        !["待验证", "需调整", "已解决"].includes(p.issue)) ||
      (p.area !== undefined && typeof p.area !== "string") ||
      (p.layer !== undefined && typeof p.layer !== "string") ||
      !layoutValid(p.back, d) ||
      !layoutValid(p.layout, d) ||
      typeof p.id !== "string" ||
      ids.has(p.id) ||
      !["card", "note"].includes(p.kind) ||
      typeof p.title !== "string" ||
      typeof p.text !== "string" ||
      (p.sourceId !== undefined &&
        (typeof p.sourceId !== "string" ||
          !p.sourceId ||
          p.sourceId === p.id ||
          p.kind !== "card")) ||
      (p.flow !== undefined &&
        (!p.flow ||
          !validFlow(p.flow, d) ||
          typeof p.flow.role !== "string" ||
          !Object.hasOwn(roles, p.flow.role) ||
          !(
            p.flow.amount === null ||
            p.flow.amount === 0 ||
            num(p.flow.amount)
          ))) ||
      !validCount(p,d) ||
      !num(p.n) ||
      p.n > 99 ||
      !Number.isFinite(p.x) ||
      !Number.isFinite(p.y) ||
      !(p.price === null || num(p.price))
    )
      throw Error("无效配件");
    if (!p.id || p.id in Object.prototype) throw Error("无效对象标识");
    ids.add(p.id);
  }
  if (
    !d.links.every(
      (l: any) =>
        Array.isArray(l) && l.length === 2 && l.every((id: any) => ids.has(id)),
    )
  )
    throw Error("无效连线");
  if (d.atlas?.tiles.some((t: { id: string }) => ids.has(t.id)))
    throw Error("配件标识冲突");
  if (!validNetwork(d)) throw Error("无效的笔迹或资源转移");
  if (!validLinks(d)) throw Error("无效模板引用");
  if (
    d.items.some(
      (p: Piece) => p.category !== undefined && typeof p.category !== "string",
    )
  )
    throw Error("对象类型无效");
  if (
    d.setup?.profiles.some(
      (v: import("./setup.ts").Profile) => !validDesign({ table: v.layout }),
    )
  )
    throw Error("开局布局无效");
  refreshCounts(d);
  if (local) return d;
  delete d.project;
  isolateFamily(d);
  if (d.runs) for (const r of d.runs) r.archive = true;
  if (d.setup) for (const s of d.setup.supplies) delete s.stockId;
  return {
    ...d,
    id: crypto.randomUUID(),
    date: Date.now(),
    made: {},
    tokenMade: {},
    tileMade: {},
  };
}

export function validLinks(d: Draft) {
  const keys = new Set<string>();
  for (const t of d.templates ?? []) {
    if (t.id === undefined) continue;
    if (typeof t.id !== "string" || !t.id || keys.has(t.id)) return false;
    keys.add(t.id);
  }
  return [...d.items, ...(d.atlas?.tiles ?? [])].every(
    (t) => t.templateId === undefined || keys.has(t.templateId),
  );
}
