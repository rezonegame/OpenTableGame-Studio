import type { Draft, Piece } from "./model.ts";
import { validCardLink, type CardData } from "./cardAsset.ts";
import { libraryValid, type Layout, type Template } from "./layout.ts";
import { baseBack, defaults, dimensions, sheetGrid, validPress, type Press } from "./press.ts";
import { currentSetup, startCoins } from "./setup.ts";
import {
  countResult, render, validCount, validName, validVariables,
  type CountLink, type Variable,
} from "./variables.ts";

type Media = Record<string, string>;
type Mapping = Record<string, string>;
export type SetCard = {
  item: string;
  data: CardData;
  shared: boolean;
  countLink?: CountLink;
  template?: Template;
};
export type CardSet = {
  id: string;
  version: number;
  source: { doc: string; title: string };
  cards: SetCard[];
  variables: Variable[];
  coins: number;
  players?: number;
  press?: Press;
};
export type SetEntry = { name: string; media: Media; set: CardSet };
// A baseline belongs to its card, not to a mutable template or variable table.
// Older readers can still print and edit the regular Piece fields on their own.
export type SetLink = {
  id: string;
  item: string;
  version: number;
  base: CardData;
  shared: boolean;
  countLink?: CountLink;
  templateId?: string;
  mapping?: Mapping;
  keepSharedPrice?: boolean;
};
export type SetLayer = "content" | "visual" | "formula" | "production";
export type SetOptions = {
  mode: "copy" | "link" | "apply" | "update";
  layers?: readonly SetLayer[];
  targets?: readonly string[];
  mapping?: Mapping;
  press?: boolean;
  pile?: string;
  keepSharedPrice?: boolean;
};
export type SetChange = {
  label: string;
  local: string;
  incoming: string;
  edited: boolean;
  changed: boolean;
};
export type SetRow = {
  item: string;
  target?: string;
  title: string;
  kind: "add" | "update" | "missing" | "same";
  changes: SetChange[];
};
type Overrides = boolean | readonly string[];
export type SetPlan = {
  rows: SetRow[];
  variables: Variable[];
  press?: Press;
  warnings: string[];
  apply: (d: Draft, overrides: Overrides, selected?: readonly string[]) => Piece[];
};

const copy = <T>(value: T): T => value === undefined ? value : JSON.parse(JSON.stringify(value));
const builtin = ["价格", "人数", "起始金币"];
const layers: SetLayer[] = ["content", "visual", "formula", "production"];
const id = (s: unknown): s is string =>
  typeof s === "string" && !!s.trim() && !(s in Object.prototype);
const positive = (n: number) => Number.isSafeInteger(n) && n > 0;
const shape = (v: unknown, keys: string[]) =>
  !!v && typeof v === "object" && !Array.isArray(v) && Object.keys(v).every(k => keys.includes(k));
const nameOf = (expression: string) =>
  /^([\p{L}_][\p{L}\d_]{0,19})(?:\s*[*×]\s*\d{1,4})?(?:\s*[+-]\s*\d{1,4})?$/u.exec(expression.trim())?.[1];
const placeholders = /\{([^{}]{1,64})\}/gu;
const validDestination = (name: string) => validName(name) || builtin.includes(name);

function formulas(text: string, visit: (name: string) => void) {
  for (const match of text.matchAll(placeholders)) {
    const key = nameOf(match[1]);
    if (key) visit(key);
  }
}
function dependencies(data: CardData, link?: CountLink, template?: Template) {
  const names = new Set<string>();
  const images = new Set<string>();
  const add = (s: string) => names.add(s);
  formulas(data.text, add);
  const count = link && nameOf(link.formula);
  if (count) add(count);
  for (const face of [data.layout, data.back, template?.layout])
    for (const l of face?.layers ?? []) {
      if (l.kind === "image") images.add(l.text);
      if (l.kind === "text") formulas(l.text, add);
    }
  return { names, images };
}
function validFormula(c: CountLink | undefined, variables?: Variable[]) {
  if (c === undefined) return true;
  if (!shape(c, ["formula", "override"]) || typeof c.formula !== "string") return false;
  const name = nameOf(c.formula);
  if (!name || !validDestination(name)) return false;
  return validCount(
    { kind: "card", countLink: c } as Piece,
    { variables: variables ?? [{ name, value: 1 }] } as Draft,
  );
}
function validMapping(map: Mapping) {
  return !!map && typeof map === "object" && !Array.isArray(map) &&
    Object.keys(map).length <= 100 && Object.entries(map).every(([k,v]) =>
      validName(k) && typeof v === "string" && validDestination(v));
}
export function validSetLink(v: unknown): v is SetLink {
  const l = v as SetLink;
  return shape(l, ["id","item","version","base","shared","countLink","templateId","mapping","keepSharedPrice"]) &&
    validCardLink({id:l.id, version:l.version, base:l.base}) && id(l.item) &&
    typeof l.shared === "boolean" && (l.templateId === undefined || id(l.templateId)) &&
    (l.mapping === undefined || validMapping(l.mapping)) &&
    (l.keepSharedPrice === undefined || typeof l.keepSharedPrice === "boolean") &&
    validFormula(l.countLink);
}
export function validSet(value: unknown, media: Media): value is CardSet {
  const s = value as CardSet;
  if (!shape(s, ["id","version","source","cards","variables","coins","players","press"]) ||
    !id(s.id) || !positive(s.version) || !shape(s.source, ["doc","title"]) ||
    !id(s.source.doc) || typeof s.source.title !== "string" ||
    !Array.isArray(s.cards) || !s.cards.length ||
    !Array.isArray(s.variables) || !validVariables(s.variables) ||
    !s.variables.every(v => shape(v, ["name","value"])) ||
    !positive(s.coins) || s.coins > 9999 ||
    (s.players !== undefined && !positive(s.players)) ||
    (s.press !== undefined && (!shape(s.press, ["flip","bleed","marks"]) || !validPress(s.press))) ||
    !media || !libraryValid({ media } as Draft)) return false;
  const ids = new Set<string>(), images = new Set<string>(), names = new Set<string>();
  const templates = new Map<string,string>();
  for (const c of s.cards) {
    if (!shape(c, ["item","data","shared","countLink","template"]) ||
      !id(c.item) || ids.has(c.item) || typeof c.shared !== "boolean" ||
      !validCardLink({id:c.item,version:1,base:c.data}) ||
      !validFormula(c.countLink, s.variables)) return false;
    ids.add(c.item);
    const t = c.template;
    if (t !== undefined) {
      if (!shape(t, ["id","name","layout"]) || !id(t.id) || typeof t.name !== "string" ||
        !t.layout || !validCardLink({id:c.item,version:1,base:{...c.data,layout:t.layout}})) return false;
      const data = JSON.stringify(t);
      if (templates.has(t.id) && templates.get(t.id) !== data) return false;
      templates.set(t.id,data);
    }
    const used = dependencies(c.data,c.countLink,t);
    for (const k of used.names) names.add(k);
    for (const k of used.images) {
      if (!Object.hasOwn(media,k)) return false;
      images.add(k);
    }
  }
  return Object.keys(media).length === images.size && s.variables.every(v=>names.has(v.name));
}

export function collectSet(d: Draft, pieces: readonly Piece[], name: string, previous?: CardSet): SetEntry {
  if (!name.trim() || !pieces.length) throw Error("请输入牌组名称并选择至少一张卡牌。");
  if (previous && (previous.source.doc !== d.id || !positive(previous.version)))
    throw Error("请从原作品发布新版，或另存一个新牌组。");
  const available = new Map(d.items.map(p=>[p.id,p]));
  const templates = new Map(d.templates?.map(t=>[t.id,t]));
  const names = new Set<string>();
  const media: Media = {};
  const cards = pieces.map(row => {
    const p = available.get(row.id);
    if (p?.kind !== "card") throw Error("所选卡牌已变化，请重新选择。");
    const data: CardData = {
      title:p.title, text:p.text, price:p.price ?? d.price, n:p.n,
      pile:p.pile ?? "", category:p.category ?? "",
    };
    if (p.countLink && !p.countLink.override) data.n = countResult(d,p.countLink.formula) ?? p.n;
    if (p.layout) data.layout = copy(p.layout);
    const back = p.back ?? d.back ?? (d.press && d.press.flip !== "single" ? baseBack() : undefined);
    if (back) data.back = copy(back);
    const c: SetCard = { item:p.id, shared:p.price === null, data };
    if (p.countLink) c.countLink = copy(p.countLink);
    if (p.templateId) {
      const t = templates.get(p.templateId);
      if (!t) throw Error("卡牌关联的排版模板缺失，请先检查原稿。");
      c.template = copy(t);
    }
    const used = dependencies(data,c.countLink,c.template);
    for (const key of used.names) names.add(key);
    for (const key of used.images) {
      if (!d.media || !Object.hasOwn(d.media,key) || !id(key)) throw Error("卡牌或模板中的图片缺失。");
      media[key] = d.media[key];
    }
    return c;
  });
  const {flip,bleed,marks} = d.press ?? defaults();
  const set: CardSet = {
    id:previous?.id ?? crypto.randomUUID(), version:(previous?.version ?? 0)+1,
    source:{doc:d.id,title:d.title}, cards, press:{flip,bleed,marks},
    variables:copy(d.variables?.filter(v=>names.has(v.name)) ?? []),
    coins:startCoins(d),
    ...(currentSetup(d) ? {players:currentSetup(d)!.players} : {}),
  };
  if (!validSet(set, media)) throw Error("牌组包含重复、损坏或不兼容的卡牌，未写入。");
  return { name:name.trim(), set, media };
}

function validEntry(v: SetEntry) {
  return !!v && typeof v.name==="string" && !!v.name.trim() && validSet(v.set,v.media);
}
export function packSet(entry: SetEntry) {
  if (!validEntry(entry)) throw Error("请先检查牌组数据。");
  const {name,media,set} = entry;
  return JSON.stringify({format:"otgs.card-set/1",entry:{name,media,set}});
}
export function unpackSet(raw: string): SetEntry {
  const bundle = JSON.parse(raw);
  if (bundle?.format !== "otgs.card-set/1" || !shape(bundle.entry, ["name","media","set"]) || !validEntry(bundle.entry))
    throw Error("请选择有效的牌组资产文件。");
  return bundle.entry;
}

const canonical = (v: unknown) => JSON.stringify(v, [
  "name","layout","width","height","layers","kind","x","y","w","h","text","color","size","hidden","points",
]);
function visual(l?: Layout, compare?: Layout, source = false) {
  if (!l) return "默认版式";
  const size = l.width+" × "+l.height+" mm · "+l.layers.length+" 层";
  if (!compare || l.layers.length !== compare.layers.length ||
      l.width !== compare.width || l.height !== compare.height) return size;
  const i=l.layers.findIndex((v,n)=>canonical(v)!==canonical(compare.layers[n]));
  if (i<0) return size;
  const a=l.layers[i], b=compare.layers[i];
  const detail=a.kind!==b.kind ? a.kind :
    !!a.hidden!==!!b.hidden ? (a.hidden?"隐藏":"显示") :
    a.text!==b.text ? (a.kind==="image"?(source?"来源配图":"本稿配图"):a.text||"空白") :
    a.color!==b.color ? a.color : a.size!==b.size ? "字号 "+a.size :
    JSON.stringify(a.points)!==JSON.stringify(b.points) ? (source?"来源轮廓":"本稿轮廓") :
    [a.x,a.y,a.w,a.h].join(" / ")+" %";
  return "第 "+(i+1)+" 层 · "+detail;
}
type Prepare = { row: SetRow; apply: (override: boolean) => Piece };

// Model a preview with a private staging area. No new image, variable, or
// template exists in the destination until its corresponding row is accepted.
export function previewSet(d: Draft, entry: SetEntry, options: SetOptions): SetPlan {
  if (!validEntry(entry)) throw Error("牌组数据不完整，请检查版式、公式与配图。");
  const { set } = entry, { mode } = options;
  const chosen = new Set(options.layers ?? layers);
  if (!["copy","link","apply","update"].includes(mode) || !chosen.size ||
    [...chosen].some(k=>!layers.includes(k)) ||
    (options.mapping !== undefined && !validMapping(options.mapping)))
    throw Error("请选择复用方式、至少一个层次和有效的变量名。");
  if (options.pile !== undefined && (typeof options.pile !== "string" || /[\r\n\]]/.test(options.pile)))
    throw Error("牌堆名称不能包含换行或右方括号。");
  const content = chosen.has("content"), layout = chosen.has("visual");
  const formula = chosen.has("formula"), production = chosen.has("production");
  const linked = mode === "link" || mode === "update";
  const cardById = new Map(d.items.filter(p=>p.kind==="card").map(p=>[p.id,p]));
  const members = d.items.filter(p=>p.setLink?.id===set.id);
  const existing = new Map(members.map(p=>[p.setLink!.item,p]));
  if (mode === "link" && members.length)
    throw Error("本稿已引用这个牌组。可核对更新，或另建独立副本。");
  if (mode === "update") {
    if (!members.length) throw Error("本稿没有引用该牌组。");
    if (existing.size !== members.length) throw Error("存在重复的牌组引用，请先核对本稿。");
    if (members.some(p=>p.setLink!.version > set.version)) throw Error("本稿版本较新，请先核对资产来源。");
  }
  const targets = options.targets ?? [];
  if (mode === "apply" && (!targets.length || new Set(targets).size !== targets.length ||
      targets.some(key=>!cardById.has(key)) || (set.cards.length !== 1 && targets.length !== set.cards.length)))
    throw Error("请选择相同数量的目标卡牌，或用一张来源牌套用到多张目标牌。");

  const warnings = new Set<string>();
  const images = new Map<string,string>();
  const urls = new Map(Object.entries(d.media ?? {}).map(([k,v])=>[v,k]));
  const templates = new Map<string,Template>();
  const templateIds = new Map<string,string>();
  const localTemplates = new Map(d.templates?.map(t=>[t.id,t]));
  // A later review may accept another card bound to a template already
  // brought in by this group. Avoid duplicating or mutating that template.
  if (mode === "update" && layout) for (const c of set.cards) {
    const tpl = existing.get(c.item)?.setLink?.templateId;
    const local = tpl && localTemplates.get(tpl);
    if (c.template && local) templateIds.set(JSON.stringify([c.template.id,canonical(local)]),tpl!);
  }
  const currentVars = new Map(d.variables?.map(v=>[v.name,v.value]));
  const fresh = new Map<string, Variable>();
  const sources = new Map(set.variables.map(v=>[v.name,v.value]));
  const source = {
    coins: set.coins, variables: set.variables,
    setup: set.players ? { selected:0, profiles:[{players:set.players,coins:set.coins}] } : undefined,
  } as Draft;
  const staged: Prepare[] = [];
  const rows: SetRow[] = [];
  const stamp = (doc: Draft) => JSON.stringify([
    doc.id,doc.items,doc.media,doc.templates,doc.variables,doc.press,doc.price,doc.coins,doc.setup,doc.back,
  ]);

  function prepare(c: SetCard, target?: Piece) {
    const prior = mode === "update" ? target?.setLink : undefined;
    const shared = options.keepSharedPrice ?? prior?.keepSharedPrice ?? false;
    const map: Mapping = Object.create(null);
    const destination = (name: string) => {
      if (!sources.has(name)) return name;
      const mapped = Object.hasOwn(options.mapping ?? {},name) ? options.mapping![name] :
        prior?.mapping && Object.hasOwn(prior.mapping,name) ? prior.mapping[name] : name;
      if (mapped !== name) map[name] = mapped;
      const value = sources.get(name)!;
      if (builtin.includes(mapped)) return mapped;
      if (currentVars.has(mapped)) {
        if (currentVars.get(mapped) !== value)
          warnings.add("沿用本稿变量「"+mapped+"」的值 "+currentVars.get(mapped)+"，来源值为 "+value+"。");
      } else {
        if (fresh.has(mapped) && fresh.get(mapped)!.value !== value)
          throw Error("新变量「"+mapped+"」有多个初始值，请分别指定映射。");
        fresh.set(mapped,{name:mapped,value});
      }
      return mapped;
    };
    // Rewrite only recognized variable names. Currency text and expressions
    // such as {价格*2+1} keep their original operators and spacing.
    function rewrite(expr: string) {
      const name = nameOf(expr);
      if (!name) return expr;
      if (name === "人数" && !currentSetup(d)) warnings.add("本稿尚未配置人数，请在开局配置中补充人数。");
      return expr.replace(name,destination(name));
    }
    function text(value: string) {
      return formula ? value.replace(placeholders, (_,expr)=>"{"+rewrite(expr)+"}") :
        render(source,value,c.data.price);
    }
    function face(v?: Layout) {
      const out = copy(v);
      for (const l of out?.layers ?? []) {
        if (l.kind === "text") l.text = text(l.text);
        if (l.kind !== "image") continue;
        const url = entry.media[l.text];
        if (!urls.has(url)) {
          const key = crypto.randomUUID();
          images.set(key,url);
          urls.set(url,key);
        }
        l.text = urls.get(url)!;
      }
      return out;
    }
    const data = c.data;
    const created: Piece = target ?? {
      id:crypto.randomUUID(),kind:"card",x:0,y:0,title:data.title,text:"",price:null,n:1,
    };
    const next = copy(created);
    const base: SetLink = prior ? copy(prior) : {
      id:set.id, item:c.item, version:set.version, shared:true,
      base:{ title:created.title, text:created.text, price:d.price, n:1, pile:"", category:"" },
    };
    base.version = set.version;
    const row: SetRow = {
      item:mode === "apply" ? created.id : c.item, target:target?.id,
      title:target?.title || data.title || "未命名卡牌", kind:target?"same":"add",changes:[],
    };
    const overrides: Array<(p: Piece)=>void> = [];
    function setField(
      label: string, local: string, incoming: string, edited: boolean, changed: boolean,
      assign: (p: Piece)=>void,
    ) {
      row.changes.push({label,local,incoming,edited,changed});
      if (target) row.kind="update";
      if (edited) overrides.push(assign);
      else assign(next);
    }
    function stringField(key:"title"|"text"|"category"|"pile", label:string, value:string) {
      const here = created[key] ?? "";
      const old = prior?.base[key];
      base.base[key] = value;
      if (here !== value || (!target && key==="title")) {
        const fallback = key==="pile" ? "主牌堆" : "空白";
        setField(label,target?(here||fallback):"新增",value||fallback,
          !!prior && here!==old, value!==old, p=>{p[key]=value});
      }
    }
    if (content) {
      stringField("title","卡名",data.title);
      stringField("text","效果",text(data.text));
      stringField("category","类别",data.category);
    } else if (formula && target) {
      const incoming = [...data.text.matchAll(placeholders)]
        .filter(m=>builtin.includes(nameOf(m[1])!) || sources.has(nameOf(m[1])!));
      const slots = [...target.text.matchAll(placeholders)]
        .filter(m=>builtin.includes(nameOf(m[1])!) || currentVars.has(nameOf(m[1])!));
      if (incoming.length && incoming.length===slots.length) {
        let n=0;
        const value=target.text.replace(placeholders,(raw,expr)=>{
          const name=nameOf(expr);
          return name && (builtin.includes(name)||currentVars.has(name))
            ? "{"+rewrite(incoming[n++][1])+"}" : raw;
        });
        stringField("text","效果公式",value);
      } else if (incoming.length) warnings.add("文案中的公式数量不同，已保留本稿文字。要带入整段效果，请同时选择内容层。");
    }
    if (formula) {
      base.keepSharedPrice = shared;
      base.shared = shared && c.shared;
      base.base.price = data.price;
      const value = base.shared ? null : data.price;
      if (created.price!==value) {
        const old = prior?.shared ? null : prior?.base.price;
        const show = (n:number|null)=>n===null?"共享价格 · "+d.price:String(n);
        setField("价格",show(created.price),show(value),!!prior && created.price!==old,old!==value,
          p=>{p.price=value});
      }
    }
    if (production) {
      stringField("pile","牌堆",options.pile?.trim() ?? data.pile);
      if (!target && options.pile !== undefined) base.base.pile = data.pile;
    }
    if (production || (formula && (c.countLink || prior?.countLink))) {
      let binding = formula ? copy(c.countLink) : copy(created.countLink);
      if (binding && formula) binding.formula = rewrite(binding.formula);
      if (binding && !formula && data.n!==created.n) binding.override = true;
      let n = production ? data.n : created.n;
      if (binding && !binding.override) {
        const value = countResult({...d,variables:[...(d.variables??[]),...fresh.values()]},binding.formula);
        if (value === undefined) {
          n = data.n;
          warnings.add("数量公式在当前方案下无有效结果，暂用来源的基础张数。请检查变量和开局配置。");
        } else n=value;
      }
      const count = (num:number, v?:CountLink)=>
        !v ? num+" 张" : (v.override?"局部 "+num+" 张 · ":"公式 · ")+v.formula;
      const here = count(created.n,created.countLink), incoming = count(n,binding);
      const old = prior && count(prior.base.n,prior.countLink);
      base.base.n = n;
      base.countLink = copy(binding);
      if (here !== incoming) setField("张数",here,binding&&!binding.override?incoming+" = "+n:incoming,
        !!prior && here!==old, old!==incoming, p=>{
          p.n=n;
          if (binding) p.countLink=copy(binding);
          else delete p.countLink;
        });
    }
    if (layout) {
      const front = face(data.layout), back = face(data.back);
      let tpl: string|undefined;
      if (c.template) {
        const t = { name:c.template.name, layout:face(c.template.layout)! };
        const localId = prior?.templateId ?? target?.templateId;
        const previous = localId && localTemplates.get(localId);
        const key = JSON.stringify([c.template.id,canonical(t)]);
        if (previous && canonical(previous)===canonical(t)) tpl=localId;
        else if (templateIds.has(key)) tpl=templateIds.get(key);
        else {
          tpl=crypto.randomUUID();
          templates.set(tpl,{...t,id:tpl});
        }
        templateIds.set(key,tpl!);
      }
      base.templateId = tpl;
      base.base.layout = front;
      base.base.back = back;
      if (created.templateId !== tpl || canonical(created.layout)!==canonical(front)) {
        const same = (t?:string,l?:Layout)=>
          t===prior?.templateId && canonical(l)===canonical(prior?.base.layout);
        setField("正面排版",visual(created.layout,front)+(created.templateId?" · 已关联模板":""),
          visual(front,created.layout,true)+(c.template?" · 模板 "+c.template.name:""),
          !!prior && !same(created.templateId,created.layout), !same(tpl,front), p=>{
            if (tpl) p.templateId=tpl;
            else delete p.templateId;
            if (front) p.layout=copy(front);
            else delete p.layout;
          });
      }
      if (canonical(created.back)!==canonical(back)) {
        const old = canonical(prior?.base.back);
        setField("背面排版",visual(created.back,back),visual(back,created.back,true),
          !!prior && canonical(created.back)!==old,canonical(back)!==old,p=>{
            if (back) p.back=copy(back);
            else delete p.back;
          });
      }
    }
    if (linked) {
      if (formula) {
        for (const v of set.variables) {
          if (!Object.hasOwn(map,v.name) && !Object.hasOwn(options.mapping ?? {},v.name) &&
              prior?.mapping && Object.hasOwn(prior.mapping,v.name)) map[v.name]=prior.mapping[v.name];
        }
        base.mapping=map;
      }
      next.setLink=base;
    }
    rows.push(row);
    staged.push({row, apply(override) {
      const result=copy(next);
      if (override) for (const fn of overrides) fn(result);
      return result;
    }});
  }

  if (mode === "apply") {
    targets.forEach((key,i)=>prepare(set.cards[set.cards.length===1?0:i],cardById.get(key)!));
  } else {
    for (const c of set.cards) {
      prepare(c,mode==="update"?existing.get(c.item):undefined);
      existing.delete(c.item);
    }
    if (mode==="update") for (const [item,p] of existing) {
      rows.push({item,target:p.id,title:p.title,kind:"missing",changes:[]});
    }
  }
  const press = options.press ? copy(set.press ?? defaults()) : undefined;
  if (press) {
    if (d.press?.offset?.flip===press.flip) press.offset=copy(d.press.offset);
    warnings.add("打印参数将用于本稿全部卡牌，仅沿用与翻转方式匹配的本机打印偏移。");
  }
  if (rows.some(r=>r.kind==="missing")) warnings.add("来源已移出的卡牌仍在本稿中，不会自动删除。");
  const snapshot = stamp(d), original = JSON.stringify(entry);
  let used = false;
  return {
    rows:copy(rows), variables:copy([...fresh.values()]), press:copy(press), warnings:[...warnings],
    apply(doc,overrides,selected) {
      if (used || snapshot !== stamp(doc) || original !== JSON.stringify(entry))
        throw Error("本稿或资产已变化，请重新预览。");
      const selectedIds = selected && new Set(selected);
      const accepted = typeof overrides === "boolean" ? overrides : new Set(overrides);
      const changes = new Map<string,Piece>();
      const additions: Piece[] = [];
      const acceptedIds: string[] = [];
      const need = new Set<string>(), required = new Set<string>();
      const extraTemplates = new Map<string,Template>();
      for (const action of staged) {
        const {item,target} = action.row;
        if (selectedIds && !selectedIds.has(item)) continue;
        const p = action.apply(typeof accepted==="boolean"?accepted:accepted.has(item));
        if (target) changes.set(target,p);
        else {
          const index=doc.items.length+additions.length;
          p.x=40+250*(index%4);
          p.y=80+180*Math.floor(index/4);
          additions.push(p);
        }
        acceptedIds.push(p.id);
        const tpl = p.templateId ? templates.get(p.templateId) : undefined;
        if (tpl?.id) extraTemplates.set(tpl.id,tpl);
        const current = dependencies({...p,price:p.price??doc.price,pile:p.pile??"",category:p.category??""},p.countLink,tpl);
        for (const key of current.names) need.add(key);
        for (const key of current.images) required.add(key);
        if (p.setLink) {
          if (!validSetLink(p.setLink)) throw Error("无法安全保存牌组引用，请重新核对。");
          for (const key of dependencies(p.setLink.base).images) required.add(key);
        }
      }

      const variables = [...fresh.values()].filter(v=>need.has(v.name));
      const allVars = [...(doc.variables??[]),...variables];
      if (!validVariables(allVars)) throw Error("变量总数超过 100 个，请改用本稿已有变量。");
      const check = {...doc,variables:allVars};
      for (const p of [...changes.values(),...additions])
        if (!validCount(p,check)) throw Error("张数公式无效，请检查映射后的变量名与公式长度。");
      if (press) {
        for (const p of [...doc.items,...additions]) {
          if (p.kind!=="card") continue;
          const dim=dimensions(changes.get(p.id)??p);
          sheetGrid(dim.width,dim.height,press);
        }
      }
      // All potentially failing validation is finished before touching the
      // reactive draft. Keep the same objects for selected cards and editors.
      used = true;
      if (variables.length) (doc.variables??=[]).push(...variables);
      for (const key of required)
        if (images.has(key)) (doc.media??={})[key]=images.get(key)!;
      for (const t of extraTemplates.values()) (doc.templates??=[]).push(t);
      if (press) doc.press=press;
      const cards = new Map<string,Piece>();
      for (const p of doc.items) {
        const value=changes.get(p.id);
        if (!value) continue;
        // Only the reusable fields belong to this operation. Do not
        // replace relationships or editor-specific objects on existing cards.
        for (const k of ["title","text","category","price","n","pile","templateId","layout","back","countLink","setLink"] as const) {
          if (!(k in value)) delete p[k];
          else if (JSON.stringify(value[k])!==JSON.stringify(p[k])) Object.assign(p,{[k]:value[k]});
        }
        cards.set(p.id,p);
      }
      for (const p of additions) {
        doc.items.push(p);
        cards.set(p.id,doc.items[doc.items.length-1]);
      }
      return acceptedIds.map(key=>cards.get(key)!);
    },
  };
}

export function commitSet(d: Draft, plan: SetPlan, acceptOverrides: Overrides = false, selected?: readonly string[]) {
  return plan.apply(d,acceptOverrides,selected);
}
export function detachSet(d: Draft, setId: string) {
  let count=0;
  for (const p of d.items) if (p.setLink?.id===setId) {
    delete p.setLink;
    count++;
  }
  return count;
}
