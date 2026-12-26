import { makeChooser, type Strategy, type Decision } from "./strategy.ts";
import type { Draft, Piece } from "./model.ts";
import { currentSetup, openingHand, startCoins } from "./setup.ts";
import { countResult } from "./variables.ts";

export const pileName = (p: Piece) => p.pile?.trim() || "主牌堆";
export function stacks(d: Draft) {
  const c = currentSetup(d),
    result = new Map<string, { p: Piece; total: number }[]>();
  for (const p of d.items)
    if (p.kind === "card") {
      const key = pileName(p);
      if (!result.has(key)) result.set(key, []);
      // A profile switch can precede the editor's refresh of the cached n.
      const total=c?.cards[p.id]??(p.countLink&&!p.countLink.override
        ?countResult(d,p.countLink.formula)??p.n:p.n);
      result.get(key)!.push({ p, total });
    }
  return result;
}
export function dealSummary(d:Draft) {
  const hand=openingHand(d);
  if(!hand)return;
  const rows=stacks(d).get(hand.pile);
  const total=rows?.reduce((n,r)=>n+r.total,0) ?? 0;
  const players=currentSetup(d)?.players ?? 2;
  const need=players*hand.start;
  const remaining=total-need;
  const issue=!rows ? "找不到牌堆，请重新选择" :
    !total ? "牌堆为空，请添加卡牌" :
    remaining<0 ? "还差 "+(-remaining)+" 张" :
    hand.start>hand.limit ? "起始手牌超过手牌上限" : "";
  return {players,total,need,remaining,issue,hand};
}
// Probability of at least one copy in a uniform opening hand, without replacement.
export function openingChance(total: number, copies: number, size: number) {
  if (
    !int(size, 30) ||
    !Number.isSafeInteger(total) ||
    total < size ||
    !Number.isSafeInteger(copies) ||
    copies < 0 ||
    copies > total
  )
    return;
  let miss = 1;
  for (let i = 0; i < size; i++)
    miss *= Math.max(0, total - copies - i) / (total - i);
  return 1 - miss;
}
export type Resource = {
  id: string;
  name: string;
  start: number;
  coins: boolean;
  shared: boolean;
  weight: number;
  limit: number;
};
export type Effect = {
  id: string;
  min: number;
  delta: number;
  price?: boolean;
};
export type Move = {
  play?: string;
  name: string;
  effects: Effect[];
  draw: string;
  amount: number;
};
export type Bid = {
  pay: string;
  reward: string;
  max: number;
  amount: number;
  lower: boolean;
};
export type Floor = { id: string; min: number; immediate: boolean };
export type Phase = {
  name: string;
  once: boolean;
  moves: Move[];
  required?: boolean;
  bid?: Bid;
};
export type Trace = {
  key: string;
  seed: number;
  choices: number[];
  bonus?: number[];
};
export type Sequence = {
  hand?: { pile: string; start: number; limit: number };
  branches?: (Trace & { name: string })[];
  rounds: number;
  rotate: boolean;
  goal: number;
  resources: Resource[];
  phases: Phase[];
  triggers?: { card: string; id: string; delta: number }[];
  recycle?: string[];
  floors?: Floor[];
  review?: string;
  run?: Trace;
};
export function resource(name = "新资源", start = 0, weight = 0): Resource {
  return {
    id: crypto.randomUUID(),
    name,
    start,
    coins: false,
    shared: false,
    weight,
    limit: 0,
  };
}
export function move(name = "新行动", effects: Effect[] = []): Move {
  return { name, effects, draw: "", amount: 1 };
}
export function phase(name = "新阶段"): Phase {
  return { name, once: false, moves: [] };
}
export function sequence(): Sequence {
  const cash = resource("金币"),
    goods = resource("货物"),
    points = resource("声望", 0, 1);
  cash.coins = true;
  const market = phase("行动"),
    settle = phase("交付");
  market.moves = [
    move("进货", [
      { id: cash.id, min: 0, delta: -1, price: true },
      { id: goods.id, min: 0, delta: 1 },
    ]),
    move("筹资", [{ id: cash.id, min: 0, delta: 2 }]),
  ];
  settle.moves = [
    move("交货", [
      { id: goods.id, min: 0, delta: -1 },
      { id: points.id, min: 0, delta: 2 },
    ]),
  ];
  return {
    rounds: 4,
    goal: 0,
    rotate: true,
    resources: [cash, goods, points],
    phases: [market, settle],
  };
}
const int = (x: number, max = 9999, min = 0) =>
  Number.isSafeInteger(x) && x >= min && x <= max;
const str = (v: unknown) => typeof v === "string";
const flag = (v: unknown) => typeof v === "boolean";
function list<T>(a: T[], limit: number, test: (x: T) => boolean) {
  return (
    Array.isArray(a) &&
    a.length <= limit &&
    a.every((x) => x != null && test(x))
  );
}
export function validTrace(r: Trace) {
  return (
    !!r &&
    str(r.key) &&
    (r.bonus === undefined || list(r.bonus, 99, (n) => int(n, 9999, -9999))) &&
    int(r.seed, 999999, 1) &&
    list(r.choices, 4096, (n) => int(n, 31, -1))
  );
}
export function validSequence(s?: Sequence) {
  if (s === undefined) return true;
  const r = s?.run;
  return (
    !!s &&
    (s.hand === undefined ||
      (!!s.hand &&
        str(s.hand.pile) &&
        int(s.hand.start, 30) &&
        int(s.hand.limit, 30, 1))) &&
    (s.branches === undefined ||
      list(
        s.branches,
        12,
        (b) => validTrace(b) && str(b.name) && b.name.length <= 64,
      )) &&
    int(s.rounds, 99, 1) &&
    int(s.goal) &&
    flag(s.rotate) &&
    (s.review === undefined || (str(s.review) && s.review.length <= 500)) &&
    (s.triggers === undefined ||
      list(
        s.triggers,
        128,
        (t) => str(t.card) && str(t.id) && int(t.delta, 9999, -9999),
      )) &&
    (s.recycle === undefined || list(s.recycle, 128, str)) &&
    (s.floors === undefined ||
      list(
        s.floors,
        16,
        (f) => str(f.id) && int(f.min, 9999, 1) && flag(f.immediate),
      )) &&
    list(
      s.resources,
      32,
      (v) =>
        str(v.id) &&
        !!v.id &&
        str(v.name) &&
        int(v.start) &&
        int(v.limit) &&
        int(v.weight, 999, -999) &&
        flag(v.coins) &&
        flag(v.shared),
    ) &&
    new Set(s.resources.map((v) => v.id)).size === s.resources.length &&
    list(
      s.phases,
      32,
      (p) =>
        str(p.name) &&
        flag(p.once) &&
        (p.required === undefined || flag(p.required)) &&
        (p.bid === undefined ||
          (!!p.bid &&
            str(p.bid.pay) &&
            str(p.bid.reward) &&
            int(p.bid.max, 20, 1) &&
            int(p.bid.amount, 999, 1) &&
            flag(p.bid.lower) &&
            !p.once &&
            Array.isArray(p.moves) &&
            !p.moves.length)) &&
        list(
          p.moves,
          32,
          (m) =>
            str(m.name) &&
            str(m.draw) &&
            (m.play === undefined || str(m.play)) &&
            int(m.amount, 20, 1) &&
            list(
              m.effects,
              32,
              (e) =>
                str(e.id) &&
                int(e.min) &&
                int(e.delta, 9999, -9999) &&
                (e.price === undefined || flag(e.price)),
            ),
        ),
    ) &&
    (r === undefined || validTrace(r))
  );
}
export function scenario(d: Draft, s: Sequence) {
  const used = new Set(
    s.phases.flatMap((p) => p.moves.map((m) => m.draw)).filter(Boolean),
  );
  const hand=openingHand(d,s.hand);
  if (hand) used.add(hand.pile);
  const piles = [...stacks(d)]
    .filter(([name]) => used.has(name))
    .map(([name, rows]) => ({
      name,
      cards: rows
        .filter((v) => v.total)
        .map((v) => ({ name: v.p.title, n: v.total, id: v.p.id })),
    }));
  return {
    players: currentSetup(d)?.players ?? 2,
    profile: currentSetup(d)?.name ?? "默认",
    rounds: s.rounds,
    goal: s.goal,
    rotate: s.rotate,
    hand:hand&&{...hand},
    triggers: s.triggers?.map(t=>({...t})),
    recycle: s.recycle?.slice(),
    floors: s.floors?.map(f=>({...f})),
    review: s.review?.trim() || undefined,
    resources: s.resources.map((v) => ({
      ...v,
      start: v.coins ? startCoins(d) : v.start,
    })),
    phases: s.phases.map((p) => ({
      ...p,
      ...(p.bid?{bid:{...p.bid}}:{}),
      moves: p.bid
        ? bidOptions(p.bid)
        : p.moves.map((m) => ({
            ...m,
            effects: m.effects.map((e) => ({
              ...e,
              delta: e.price ? -d.price : e.delta,
            })),
          })),
    })),
    piles,
  };
}
function bidOptions(b: Bid) {
  return Array.from({ length: b.max + 1 }, (_, n) =>
    move("出价 " + n, [{ id: b.pay, min: 0, delta: -n }]),
  );
}
export type Scenario = ReturnType<typeof scenario>;
export function concerns(c: Scenario) {
  const errors = new Set<string>();
  const deck = c.piles.find((p) => p.name === c.hand?.pile);
  if (c.hand) {
    const count = deck?.cards.reduce((n, v) => n + v.n, 0) ?? 0;
    if (!count || count < c.hand.start * c.players)
      errors.add(
        "开局手牌不足 · 需要 " +
          c.hand.start * c.players +
          " 张，当前 " +
          count +
          " 张",
      );
    if (c.hand.start > c.hand.limit) errors.add("起始手牌超过手牌上限");
  }
  if (!c.phases.length) errors.add("请先添加阶段");
  for (const v of c.resources) {
    if (
      !v.name.trim() ||
      c.resources.some((w) => v !== w && w.name.trim() === v.name.trim())
    )
      errors.add("资源名不能为空或重复");
    if (v.limit && v.start > v.limit) errors.add(v.name + " 开局超过上限");
  }
  for (const t of c.triggers ?? []) {
    if (!c.piles.some((p) => p.cards.some((v) => v.id === t.card)))
      errors.add("抽牌触发缺少当前方案可抽取的卡牌");
    if (!c.resources.some((v) => v.id === t.id)) errors.add("抽牌触发缺少资源");
  }
  for (const f of c.floors ?? []) {
    const r = c.resources.find((v) => v.id === f.id);
    if (!r?.shared) errors.add("共同失败条件需要全桌共享资源");
    else if (r.limit && f.min > r.limit)
      errors.add(r.name + " 的失败底线超过上限");
  }
  for (const p of c.phases) {
    if (p.bid) {
      const b = p.bid;
      if (
        b.pay === b.reward ||
        [b.pay, b.reward].some(
          (id) => !c.resources.some((v) => v.id === id && !v.shared),
        )
      )
        errors.add(p.name + " 需要两种不同的个人资源");
    }
    if (p.required && !p.moves.length)
      errors.add(p.name + " 必须至少包含一个行动");
    if (!p.name.trim()) errors.add("请填写阶段名");
    for (const m of p.moves) {
      if (m.play && !deck?.cards.some((v) => v.id === m.play))
        errors.add(m.name + " 需要当前手牌堆中可用的牌");
      if (!m.name.trim()) errors.add(p.name + " 有未命名行动");
      if (new Set(m.effects.map((e) => e.id)).size !== m.effects.length)
        errors.add(m.name + " 重复使用同一资源，请合并变化量");
      for (const e of m.effects)
        if (!c.resources.some((v) => v.id === e.id))
          errors.add(m.name + " 缺少资源");
      if (
        m.draw &&
        (c.piles
          .find((v) => v.name === m.draw)
          ?.cards.reduce((n, t) => n + t.n, 0) ?? 0) < m.amount
      )
        errors.add(m.name + " 所需牌堆不足或缺失 · " + m.draw);
    }
  }
  return [...errors];
}
export function effectText(c: Scenario, m: Move) {
  return (
    [
      m.play
        ? "打出「" +
          (c.piles
            .find((p) => p.name === c.hand?.pile)
            ?.cards.find((v) => v.id === m.play)?.name ?? "缺失卡牌") +
          "」"
        : "",
      ...m.effects.map(
        (e) =>
          (c.resources.find((r) => r.id === e.id)?.name ?? "缺失资源") +
          (e.min ? " ≥ " + e.min : "") +
          (e.delta ? " " + (e.delta > 0 ? "+" : "") + e.delta : ""),
      ),
      m.draw
        ? (m.draw === c.hand?.pile ? "补入手牌 " : "抽取 ") +
          m.draw +
          " × " +
          m.amount
        : "",
    ]
      .filter(Boolean)
      .join("，") || "无数值变化"
  );
}
function label(c: Scenario, id: string) {
  return c.resources.find((v) => v.id === id)?.name ?? "缺失资源";
}
export function bidText(c: Scenario, b: Bid) {
  return (
    "每人暗投 0–" +
    b.max +
    " " +
    label(c, b.pay) +
    "，全部提交后同时揭示并各付所报金额。最高者获得 " +
    b.amount +
    " " +
    label(c, b.reward) +
    "（不超过上限）。同价" +
    (b.lower ? "优先奖励资源较少者，再" : "") +
    "按本轮行动顺序决定，全部出零也结算。"
  );
}
export function floorText(c: Scenario, f: Floor) {
  return (
    (f.immediate ? "开局及每次行动后" : "终局计分前") +
    "，" +
    label(c, f.id) +
    " 低于 " +
    f.min +
    " 则全员失败"
  );
}
export function settlement(c: Scenario) {
  return [
    ...(c.floors ?? []).map((f) => floorText(c, f)),
    c.goal ? "达到 " + c.goal + " 分提前进入结算。" : "末轮结束后结算。",
    c.review
      ? "仅基础分，待人工裁定 · " +
        c.review +
        "。确认加减分后按总分排名，同分共享。"
      : "未触发共同失败时总分最高者获胜，同分共享。",
  ]
    .join("。")
    .replaceAll("。。", "。");
}
export function instructions(c: Scenario) {
  return [
    "## 回合流程",
    c.players +
      " 人 · " +
      c.rounds +
      " 轮 · " +
      (c.rotate ? "每轮顺移起始玩家" : "起始玩家固定") +
      "。每次选一项行动，允许跳过的阶段可放弃行动。资源不能为负或超过上限。公开抽出的牌进入弃牌堆，未编排的牌文需人工处理。",
    ...(c.hand
      ? [
          "手牌堆「" +
            c.hand.pile +
            "」每人起始 " +
            c.hand.start +
            " 张，最多 " +
            c.hand.limit +
            " 张。按座位轮流发牌。此堆抽牌进入个人手牌，打出后弃置并触发效果，再补牌。洗回时只使用弃牌。",
        ]
      : []),
    ...c.resources.map(
      (v) =>
        "- " +
        v.name +
        " · " +
        (v.shared ? "全桌共享" : "每人") +
        "初始 " +
        v.start +
        (v.limit ? "，上限 " + v.limit : "") +
        (v.weight ? "，每单位 " + v.weight + " 分" : ""),
    ),
    ...c.phases.flatMap((p, i) => [
      "### " +
        (i + 1) +
        "　" +
        p.name +
        "（" +
        (p.bid
          ? "暗标"
          : (p.once ? "起始玩家执行一次" : "依次每人一次") +
            (p.required ? " · 必须执行" : " · 可跳过")) +
        "）",
      ...(p.bid
        ? [bidText(c, p.bid)]
        : p.moves.map((m) => "- " + m.name + " · " + effectText(c, m))),
    ]),
    ...c.piles
      .filter((p) => c.recycle?.includes(p.name))
      .map((p) => p.name + " 抽空后，下次抽取时将弃牌洗回。"),
    ...(c.triggers ?? []).map(
      (t) =>
        (c.piles
          .find((p) => p.name === c.hand?.pile)
          ?.cards.some((v) => v.id === t.card)
          ? "打出「"
          : "抽到「") +
        (c.piles.flatMap((p) => p.cards).find((v) => v.id === t.card)?.name ??
          "缺失卡牌") +
        "」时，" +
        (c.resources.find((r) => r.id === t.id)?.shared ? "全桌" : "行动玩家") +
        "的" +
        label(c, t.id) +
        (t.delta >= 0 ? " +" : " ") +
        t.delta +
        "（限制在资源范围内）。",
    ),
    settlement(c),
  ].join("\n\n");
}
export type Policy = "random" | "priority";
export type Obstruction = {
  phase: number; action: number; reason: string; count: number;
  seed: number; round: number; player: number;
};
export type ActionCheck = { label: string; detail: string; ok: boolean };
// Only the on-demand inspector asks for this data. Survey runs keep their fast path.
export type Inspection = {
  legal?: (phase: number, actor: number, allowed: readonly number[]) => void;
  decision?: (decision: Decision) => void;
  visit?: (round: number, phase: number, actor: number, choice: number) => void;
  checks?: ActionCheck[][];
  lastOnly?: boolean;
};
export function simulate(
  c: Scenario,
  seed: number,
  choices: number[],
  policy?: Policy | readonly Strategy[],
  bonus?: number[],
  obstacles?: Map<string, Obstruction>,
  inspection?: Inspection,
) {
  let round = 1,
    phaseIndex = 0,
    turn = 0,
    done = false,
    random = seed;
  const slots = c.resources.map((v) =>
    Array<number>(v.shared ? 1 : c.players).fill(v.start),
  );
  const piles = c.piles.map((p) => ({
    ...p,
    counts: p.cards.map((v) => v.n),
    discard: p.cards.map(() => 0),
    discarded: 0,
    left: p.cards.reduce((sum, v) => sum + v.n, 0),
  }));
  const hands = Array.from({ length: c.players }, () => [] as string[]);
  const deck = piles.find((p) => p.name === c.hand?.pile);
  function take(pile: (typeof piles)[number]) {
    if (!pile.left) throw Error("余牌不足，请检查开局手牌");
    random = (Math.imul(random, 1664525) + 1013904223) >>> 0;
    let k = Math.floor((random / 4294967296) * pile.left),
      j = 0;
    while (k >= pile.counts[j]) k -= pile.counts[j++];
    pile.counts[j]--;
    pile.left--;
    return j;
  }
  if (deck && c.hand)
    for (let n = 0; n < c.hand.start; n++)
      for (const hand of hands) hand.push(deck.cards[take(deck)].id);
  const indexes = new Map(c.resources.map((v, i) => [v.id, i]));
  const triggers = new Map<string, NonNullable<Scenario["triggers"]>>();
  for (const t of c.triggers ?? []) {
    if (!triggers.has(t.card)) triggers.set(t.card, []);
    triggers.get(t.card)!.push(t);
  }
  const actor = () => ((c.rotate ? round - 1 : 0) + turn) % c.players;
  const score = (n: number) =>
    c.resources.reduce(
      (sum, r, i) => sum + r.weight * slots[i][r.shared ? 0 : n],
      0,
    );
  const scores = () => Array.from({ length: c.players }, (_, i) => score(i));
  const log: string[] = [];
  function reason(m: Move, all?: string[], checks?: ActionCheck[]) {
    const hand = hands[actor()];
    if (checks && m.play) checks.push({
      label: "指定手牌", ok: hand.includes(m.play),
      detail: (hand.includes(m.play) ? "持有" : "缺少") + "「" +
        (deck?.cards.find(v=>v.id===m.play)?.name ?? "缺失卡牌") + "」",
    });
    if (checks && c.hand && m.draw===c.hand.pile) {
      const size=hand.length - (m.play ? 1 : 0) + m.amount;
      checks.push({label:"手牌上限", ok:size<=c.hand.limit, detail:"行动后 "+size+" 张，最多 "+c.hand.limit+" 张"});
    }
    if (m.play && !hand.includes(m.play)) {
      if(!all) return "手中没有这张牌";
      all.push("缺少指定手牌");
    }
    if (
      c.hand &&
      m.draw === c.hand.pile &&
      hand.length - (m.play ? 1 : 0) + m.amount > c.hand.limit
    )
    {
      if(!all) return "将超过手牌上限";
      all.push("超过手牌上限");
    }
    for (const e of m.effects) {
      const i = indexes.get(e.id);
      if (i === undefined) return "资源已删除";
      const r = c.resources[i],
        v = slots[i][r.shared ? 0 : actor()];
      if(checks){
        const need=Math.max(e.min,-e.delta), next=v+e.delta;
        const limit=r.limit ? "，上限 "+r.limit : "";
        const short=v<need ? "，还差 "+(need-v) : "";
        const over=r.limit && next>r.limit ? "，超出 "+(next-r.limit) : "";
        checks.push({ label:(r.shared?"全桌 · ":"")+r.name,
          ok:v>=need && !over,
          detail:"当前 "+v+"，至少 "+need+short+(short||over?"。预计 ":"。变化后 ")+next+limit+over });
      }
      if (v < e.min || v + e.delta < 0)
      {
        if(!all) return r.name + " 还差 " + (Math.max(e.min, -e.delta) - v);
        all.push(r.name+"不足");
      }
      if (r.limit && v + e.delta > r.limit) {
        if(!all) return r.name + " 将超过上限";
        all.push(r.name+"超过上限");
      }
    }
    if (m.draw) {
      const p = piles.find((v) => v.name === m.draw);
      const recycled = p && c.recycle?.includes(m.draw)
        ? p.discarded + (m.play && deck===p ? 1 : 0) : 0;
      const enough=!!p && p.left+recycled>=m.amount;
      if(checks)checks.push({
        label:m.draw+" · 抽牌", ok:enough,
        detail:"需 "+m.amount+" 张，余 "+(p?.left??0)+" 张"+(recycled?"，可洗回 "+recycled+" 张":""),
      });
      if (!enough)
        return m.draw + " 余牌不足";
    }
    return "";
  }
  const bids: { player: number; amount: number }[] = [];
  let invalid = false,
    failure = "",
    stalled = "";
  function checkFloor(end: boolean) {
    const f = c.floors?.find(
      (v) => (v.immediate || end) && slots[indexes.get(v.id)!]?.[0] < v.min,
    );
    if (f) {
      failure =
        "全员失败 · " +
        label(c, f.id) +
        " " +
        slots[indexes.get(f.id)!][0] +
        " < " +
        f.min +
        (f.immediate ? "（即时检查）" : "（终局检查）");
      done = true;
    }
  }
  function recordBlock(){
    forced[phaseIndex]++;
    if(!obstacles)return;
    c.phases[phaseIndex].moves.forEach((m,action)=>{
      const causes:string[]=[];
      const extra=reason(m,causes);
      if(extra)causes.push(extra);
      const detail=causes.join(" + ");
      const key=phaseIndex+"/"+action+"/"+detail;
      const old=obstacles.get(key);
      if(old) old.count++;
      else obstacles.set(key,{phase:phaseIndex,action,reason:detail,count:1,seed,round,player:actor()+1});
    });
  }
  function locked() {
    const p = c.phases[phaseIndex];
    if (!done && p?.required && !p.bid && p.moves.every((m) => reason(m))) {
      stalled = p.name + " 必须执行，但无合法行动";
      done = true;
      recordBlock();
      visits[phaseIndex]++;
    }
  }
  const path: number[] = [],
    forced = Array(c.phases.length).fill(0) as number[],
    visits = [...forced];
  checkFloor(false);
  locked();
  const choose = policy && typeof policy !== "string" ? makeChooser(
    { phases: c.phases, resources: c.resources, players: c.players }, policy, seed, indexes, triggers,
    i => slots[i][c.resources[i].shared ? 0 : actor()],
    inspection?.decision,
  ) : undefined;
  let strategy = Math.imul(seed, 2654435761) >>> 0;
  for (let step = 0; step < (policy ? 4096 : choices.length); step++) {
    if (done && policy) break;
    const phase = c.phases[phaseIndex];
    let choice = choices[step];
    if (policy && phase) {
      const allowed = phase.moves.flatMap((v, i) => (reason(v) ? [] : [i]));
      if (choose) choice = choose(step, round, phaseIndex, actor(), allowed);
      else {
        // Preserve the historical survey's seed stream and tie-breaking.
        strategy = (Math.imul(strategy, 1664525) + 1013904223) >>> 0;
        choice =
          allowed[
            policy === "priority"
              ? 0
              : Math.floor((strategy / 4294967296) * allowed.length)
          ] ?? -1;
      }
      inspection?.legal?.(phaseIndex, actor(), allowed);
      if (choice === -1) recordBlock();
    }
    path.push(choice);
    const m = phase?.moves[choice];
    if (
      done ||
      !phase ||
      (choice === -1 ? phase.required || phase.bid : !m || reason(m))
    ) {
      invalid = true;
      break;
    }
    inspection?.visit?.(round,phaseIndex,actor(),choice);
    const record=!policy && (!inspection?.lastOnly || step===choices.length-1);
    visits[phaseIndex]++;
    const player = actor(),
      cards: string[] = [];
    if (phase.bid) {
      const b = phase.bid;
      bids.push({ player, amount: choice });
      if (bids.length < c.players) {
        turn++;
        continue;
      }
      const pay = slots[indexes.get(b.pay)!],
        rewardIndex = indexes.get(b.reward)!,
        reward = slots[rewardIndex];
      const win = bids.reduce((a, v) =>
        v.amount > a.amount ||
        (v.amount === a.amount &&
          b.lower &&
          reward[v.player] < reward[a.player])
          ? v
          : a,
      );
      for (const offer of bids) pay[offer.player] -= offer.amount;
      const gain = Math.min(
        b.amount,
        (c.resources[rewardIndex].limit || Infinity) - reward[win.player],
      );
      reward[win.player] += gain;
      if (record)
        log.push(
          "第 " +
            round +
            " 轮 · " +
            phase.name +
            " · 揭示 " +
            bids
              .map((v) => "P" + (v.player + 1) + " 投 " + v.amount)
              .join(" / ") +
            " · 玩家 " +
            (win.player + 1) +
            " 获得 " +
            gain +
            " " +
            label(c, b.reward),
        );
      bids.length = 0;
    } else if (m) {
      for (const e of m.effects) {
        const i = indexes.get(e.id)!;
        slots[i][c.resources[i].shared ? 0 : player] += e.delta;
      }
      function discard(pile: (typeof piles)[number], j: number) {
        pile.discard[j]++;
        pile.discarded++;
        for (const t of triggers.get(pile.cards[j].id) ?? []) {
          const ri = indexes.get(t.id)!,
            resource = c.resources[ri],
            who = resource.shared ? 0 : player,
            old = slots[ri][who];
          slots[ri][who] = Math.max(
            0,
            Math.min(resource.limit || Infinity, old + t.delta),
          );
          if (record)
            cards.push(resource.name + " " + old + "→" + slots[ri][who]);
        }
      }
      if (m.play && deck) {
        hands[player].splice(hands[player].indexOf(m.play), 1);
        discard(
          deck,
          deck.cards.findIndex((v) => v.id === m.play),
        );
      }
      if (m.draw) {
        const pile = piles.find((v) => v.name === m.draw)!;
        for (let i = 0; i < m.amount; i++) {
          if (!pile.left && c.recycle?.includes(pile.name)) {
            pile.counts = pile.discard.slice();
            pile.discard.fill(0);
            pile.left = pile.discarded;
            pile.discarded = 0;
            if (record) cards.push("洗回 " + pile.name);
          }
          const j = take(pile);
          if (pile === deck) hands[player].push(pile.cards[j].id);
          else {
            if (record) cards.push(pile.cards[j].name);
            discard(pile, j);
          }
        }
      }
    }
    if (record && !phase.bid)
      log.push(
        "第 " +
          round +
          " 轮 · " +
          phase.name +
          " · 玩家 " +
          (player + 1) +
          " · " +
          (m ? m.name + "（" + effectText(c, m) + "）" : "跳过") +
          (cards.length ? " · " + cards.join("、") : ""),
      );
    checkFloor(false);
    if (done) continue;
    if (c.goal && scores().some((n) => n >= c.goal)) {
      done = true;
      checkFloor(true);
      continue;
    }
    if (++turn >= (phase.once ? 1 : c.players)) {
      turn = 0;
      if (++phaseIndex === c.phases.length) {
        if (round === c.rounds) {
          phaseIndex--;
          done = true;
        } else {
          round++;
          phaseIndex = 0;
        }
      }
    }
    if (done) checkFloor(true);
    else locked();
  }
  const canReview = !!(done && c.review && !failure && !stalled);
  if (
    bonus &&
    (!canReview ||
      bonus.length !== c.players ||
      bonus.some((v) => !int(v, 9999, -9999)))
  )
    invalid = true;
  const pending = canReview && !bonus;
  const points = scores().map(
      (v, i) => v + (canReview && !invalid && bonus ? bonus[i] : 0),
    ),
    best = Math.max(...points);
  const winners =
    done && !invalid && !pending && !failure && !stalled
      ? points.flatMap((v, i) => (v === best ? [i + 1] : []))
      : [];
  const verdict = invalid
    ? "步骤无效"
    : failure ||
      stalled ||
      (pending
        ? "仅基础分，待人工裁定 · " + c.review
        : done
          ? "获胜玩家 " + winners.join("、")
          : "");
  if (bonus && !invalid)
    log.push(
      "人工裁定 · " +
        c.review +
        " · " +
        bonus
          .map((v, i) => "P" + (i + 1) + " " + (v > 0 ? "+" : "") + v)
          .join(" / "),
    );
  if(inspection?.checks) for(const m of c.phases[phaseIndex]?.moves ?? []){
    const checks: ActionCheck[]=[];
    reason(m,[],checks);
    inspection.checks.push(checks);
  }
  return {
    hands,
    failure,
    stalled,
    pending,
    verdict,
    visits,
    submitted: bids.length,
    invalid,
    path,
    forced,
    done,
    slots,
    scores: points,
    winners,
    actor: actor(),
    phaseIndex,
    round,
    log,
    piles,
    blocked: c.phases[phaseIndex]?.moves.map(m=>reason(m)) ?? [],
  };
}

// Neighboring LCG seeds often deal the same first card. Walk the seed space
// with a coprime stride, keeping the first deal and all stored traces intact.
export function sampleSeed(first:number,index:number) {
  return ((first-1 + index*104729) % 999999) + 1;
}

// Batch runs share the exact same legality, turn and draw logic as manual replay.
export function survey(
  c: Scenario,
  seed: number,
  count: number,
  policy: Policy,
  sampling: "sequential" | "spread" = "sequential",
) {
  const scores = Array<number>(c.players).fill(0),
    wins = [...scores],
    forced = Array<number>(c.phases.length).fill(0),
    visits = [...forced];
  let failed = 0,
    pending = 0,
    stalled = 0,
    lossExample: { seed: number; choices: number[] } | undefined;
  let rounds = 0,
    draws = 0,
    steps = 0,
    example: { seed: number; choices: number[] } | undefined;
  const obstacles=new Map<string,Obstruction>();
  function run(i: number) {
    const n = sampling==="spread"?sampleSeed(seed,i):((seed-1+i)%999999)+1,
      g = simulate(c, n, [], policy, undefined, obstacles);
    if (g.invalid || !g.done)
      throw Error("单局超过 4096 步，请减少玩家数或阶段数");
    for (const [j, v] of g.scores.entries()) scores[j] += v;
    for (const w of g.winners) wins[w - 1] += 1 / g.winners.length;
    if (g.winners.length > 1) draws++;
    if (g.failure) {
      failed++;
      lossExample ??= { seed: n, choices: g.path };
    }
    if (g.pending) pending++;
    if (g.stalled) stalled++;
    for (const [j, v] of g.visits.entries()) visits[j] += v;
    steps += g.path.length;
    for (const [i, v] of g.forced.entries()) forced[i] += v;
    if (!example && g.forced.some((v) => v > 0))
      // Stop immediately before the first forced pass to show its cause.
      example = {
        seed: n,
        choices: g.path.includes(-1)
          ? g.path.slice(0, g.path.indexOf(-1))
          : g.path,
      };
    rounds += g.round;
  }
  function summary() {
    return {
      visits,
      failed,
      pending,
      stalled,
      lossExample,
      obstacles:[...obstacles.values()].sort((a,b)=>b.count-a.count),
      players: scores.map((score, i) => ({
        score: score / count,
        win: wins[i] / count,
      })),
      rounds: rounds / count,
      draws,
      forced,
      steps,
      example,
    };
  }
  return { run, summary };
}
