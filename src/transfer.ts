import { countResult, evaluate } from "./variables.ts";
import { piece, manifestRow, type Draft, type Piece } from "./model.ts";
import { blank, tile, plan, type Shape } from "./atlas.ts";
import {
  concerns,
  effectText,
  move,
  scenario,
  validSequence,
  type Effect,
} from "./engine.ts";
import { inspectProfiles, compareProfiles, breakdown } from "./profileAudit.ts";

export const destinations = [
  "新增便签",
  "待验证问题",
  "新增卡牌",
  "更新牌文",
  "新增板块",
  "追加规则",
  "新增行动",
] as const;
export type Destination = (typeof destinations)[number];
export type Source = {
  feedback?: Draft["plays"][number];
  issueId?: string;
  issueTitle?: string;
  label: string;
  text: string;
  title?: string;
  object?: Piece;
  to: Destination;
};
export type Proposal = {
  to: Destination;
  title: string;
  text: string;
  target: string;
  quantity: number;
  formula?: string;
  pile: string;
  shape: Shape;
  stage: number;
  effects: Effect[];
  play: string;
  link: boolean;
};
export function proposal(d: Draft, s: Source): Proposal {
  const card =
    s.object?.kind === "card"
      ? s.object
      : d.items.find((p) => p.kind === "card");
  return {
    to: s.to,
    title:
      s.title ??
      Array.from(s.text.trim().split(/\r?\n/)[0]).slice(0, 24).join(""),
    text: s.text,
    target: card?.id ?? "",
    quantity: s.object?.kind === "card" ? s.object.n : 1,
    pile: s.object?.kind === "card" ? s.object.pile ?? "" : "",
    shape: "square",
    stage: d.sequence?.phases.findIndex((p) => !p.bid) ?? -1,
    effects: [],
    play: "",
    link: false,
  };
}
function ensure(ok: unknown, message: string): asserts ok {
  if (!ok) throw Error(message);
}
export function freePosition(d: Draft) {
  const occupied = new Set<string>();
  for (const p of d.items) {
    const x = (p.x - 80) / 260,
      y = (p.y - 80) / 190;
    for (const a of [Math.floor(x), Math.ceil(x)])
      for (const b of [Math.floor(y), Math.ceil(y)])
        if (Math.abs(a - x) < 0.94 && Math.abs(b - y) < 0.9)
          occupied.add(a + "," + b);
  }
  for (let i = 0; ; i++)
    if (!occupied.has((i % 5) + "," + Math.floor(i / 5)))
      return { x: 80 + (i % 5) * 260, y: 80 + Math.floor(i / 5) * 190 };
}
// Replace only touched branches. The preview shares unmodified layouts and media.
export function propose(d: Draft, s: Source, v: Proposal) {
  const title = v.title.trim(),
    to = v.to;
  // Whitespace belongs to the design (notably Markdown indentation and
  // hard breaks). Only trim a temporary copy when checking for empty input.
  let text = v.text;
  const patch: Partial<Draft> = {},
    impacts: string[] = [],
    warnings: string[] = [];
  let previousCard: Piece | undefined, changedCard: Piece | undefined;
  const result = {
    patch,
    impacts,
    warnings,
    before: "",
    after: "",
    id: "",
    to,
    stage: v.stage,
    action: -1,
  };
  ensure(destinations.includes(to), "请选择转化目标");
  if (to !== "更新牌文" && to !== "追加规则") ensure(title, "请先填写名称");
  if (to !== "新增行动") ensure(text.trim(), "请填写要写入的内容");
  const formula = to === "新增卡牌" ? v.formula?.trim() : "";
  if (formula) {
    const n = countResult(d,formula);
    ensure(n !== undefined, "张数公式需引用已有变量，结果为 1 至 99 的整数");
    impacts.push("绑定基础张数 · " + formula + " → " + n + " 张，开局方案中的单独设置优先");
  } else if (to === "新增卡牌" || to === "新增板块")
    ensure(
      Number.isInteger(v.quantity) && v.quantity >= 1 && v.quantity <= 99,
      "数量应为 1 至 99 的整数",
    );
  if (to === "新增行动") {
    const seq = d.sequence,
      stage = seq?.phases[v.stage];
    ensure(
      seq && stage && !stage.bid,
      "请先在机制编排中建立普通阶段，暗标阶段不接受普通行动",
    );
    ensure(stage.moves.length < 32, "该阶段已满 32 个行动");
    ensure(
      !stage.moves.some((m) => m.name.trim() === title),
      "本阶段已有同名行动，请改名或直接编辑原行动",
    );
    ensure(
      v.effects.length || v.play,
      "请明确至少一种资源变化，或指定打出的手牌",
    );
    const used = new Set<string>();
    for (const e of v.effects) {
      ensure(
        seq.resources.some((r) => r.id === e.id),
        "请为每一行选择资源",
      );
      ensure(!used.has(e.id), "同一种资源请合并为一行");
      used.add(e.id);
      ensure(
        Number.isInteger(e.min) &&
          e.min >= 0 &&
          e.min <= 9999 &&
          Number.isInteger(e.delta) &&
          Math.abs(e.delta) <= 9999 &&
          (e.min || e.delta),
        "请填写整数门槛或正负变化量，绝对值不超过 9999",
      );
    }
    const m = move(
      title,
      v.effects.map(({ id, min, delta }) => ({ id, min, delta })),
    );
    if (v.play) m.play = v.play;
    result.action = stage.moves.length;
    patch.sequence = {
      ...seq,
      phases: seq.phases.map((p, i) =>
        i === v.stage ? { ...p, moves: [...p.moves, m] } : p,
      ),
    };
    ensure(validSequence(patch.sequence), "请核对机制字段和数值范围");
    const game = scenario(d, patch.sequence);
    const errors = concerns(game);
    ensure(!errors.length, errors.join("；"));
    result.before = stage.name + " · " + stage.moves.length + " 项行动";
    result.after =
      stage.name +
      " · " +
      (stage.moves.length + 1) +
      " 项行动\n" +
      title +
      " · " +
      effectText(game, m);
    impacts.push(
      stage.required
        ? "必须行动的阶段新增一个可选项"
        : "允许跳过的阶段新增一个可选项",
    );
    if (d.rules.includes("[[流程]]"))
      impacts.push("已关联的规则流程会自动更新");
    else if (v.link) {
      patch.rules = d.rules ? d.rules + "\n\n[[流程]]" : "[[流程]]";
      impacts.push("向正文末尾追加 [[流程]]，阅读与导出时展开完整流程");
    } else warnings.push("规则书未关联流程，本次不会改写规则正文");
    if (v.play) {
      const triggers = seq.triggers?.filter((t) => t.card === v.play) ?? [];
      for (const t of triggers)
        impacts.push(
          "出牌触发 · " +
            seq.resources.find((r) => r.id === t.id)?.name +
            " " +
            (t.delta > 0 ? "+" : "") +
            t.delta,
        );
    }
  } else if (to === "追加规则") {
    const prior = d.rules;
    // The rulebook has no per-card price. Keep a local override's amount
    // without flattening unrelated shared variables in the same sentence.
    const price = s.object?.price;
    if (price != null) {
      text = text.replace(/\{([^{}]{1,64})\}/gu, (raw, key: string) =>
        /^价格(?:\s*[*×+-]|$)/u.test(key.trim()) ? String(evaluate(d,key,price) ?? raw) : raw);
      if (text !== v.text) impacts.push("来源使用局部价格，已将价格表达式写为当前数值，其他变量仍保留关联。");
    }
    const end = prior.trimEnd(), paragraph = text.trimEnd();
    ensure(end !== paragraph && !end.endsWith("\n\n" + paragraph), "正文末尾已经是这段内容");
    patch.rules = prior ? prior + "\n\n" + text : text;
    result.before = prior.slice(-200) || "空白规则书";
    result.after = text;
    impacts.push("追加在正文末尾，保留原有段落。不会自动改变行动和结算。");
  } else if (to === "更新牌文") {
    const old = d.items.find((p) => p.id === v.target && p.kind === "card");
    ensure(old, "请先选择要更新的卡牌");
    ensure(old.text !== text, "新旧牌文相同，无需修改");
    const card = { ...old, text };
    previousCard = old;
    changedCard = card;
    patch.items = d.items.map((p) => (p === old ? card : p));
    result.id = old.id;
    result.before = old.text || "空白牌文";
    result.after = text;
    impacts.push(
      "仅替换「" + old.title + "」正文，保留名称、数量、版式与关联标识",
    );
    if (old.layout)
      warnings.push("自定义排版可能使用固定文字，写入后请核对实际卡面及溢出");
    if (old.sourceId)
      warnings.push("这是原型副本，改写会形成局部差异，来源便签不变");
    if (d.sequence) {
      const game = scenario(d, d.sequence);
      for (const p of game.phases)
        for (const m of p.moves)
          if (m.play === old.id)
            impacts.push(
              "结算保持原样 · " +
                p.name +
                " / " +
                m.name +
                " · " +
                effectText(game, m),
            );
      for (const t of game.triggers ?? [])
        if (t.card === old.id)
          impacts.push(
            "触发保持原样 · " +
              game.resources.find((r) => r.id === t.id)?.name +
              " " +
              t.delta,
          );
    }
  } else {
    const { x, y } = freePosition(d);
    const item = piece(title, to === "新增卡牌" ? "card" : "note", x, y, text);
    if (s.object?.price != null) {
      item.price = s.object.price;
      impacts.push("沿用来源的局部价格 · " + item.price);
    }
    result.after = title + "\n" + text;
    if (to === "待验证问题") item.issue = "待验证";
    if (to === "新增卡牌" || to === "新增板块") {
      item.n = formula ? countResult(d,formula)! : v.quantity;
      if (formula) item.countLink = { formula };
      if (s.object?.kind === "note") {
        item.sourceId = s.object.id;
        item.baseline = { title: s.object.title, text: s.object.text };
        impacts.push(
          "保留来源便签。可在快速原型中按差异更新，已编辑字段保留。",
        );
      }
    }
    if (to === "新增板块") {
      const t = tile(v.shape, item),
        atlas = d.atlas ?? blank();
      t.n = v.quantity;
      patch.atlas = { ...atlas, tiles: [...atlas.tiles, t] };
      result.id = t.id;
      const row = plan({ ...d, ...patch }).loose.at(-1)!;
      impacts.push(
        "新增散件 · 按当前制作方案共 " + row.total + " 件，不自动摆放到版图",
      );
    } else {
      if (to === "新增卡牌") {
        ensure(!/[\]\r\n]/.test(v.pile), "牌堆名称不能包含右方括号或换行");
        item.pile = v.pile.trim();
        if (s.object?.kind === "card" && s.object.category !== undefined)
          item.category = s.object.category;
        changedCard = item;
      }
      patch.items = [...d.items, item];
      result.id = item.id;
      if (to === "待验证问题") {
        impacts.push("加入待验证清单，可从画板记录关联试玩");
        if(s.feedback && d.plays.includes(s.feedback)){
          patch.plays=d.plays.map(v=>v===s.feedback?{...v,followUps:[...(v.followUps??[]),item.id]}:v);
          impacts.push("原反馈保留，并添加指向新问题的链接");
        }
      }
      if (d.items.some((p) => p.title === title && p.kind === item.kind))
        warnings.push("有同名对象，将创建独立副本，不覆盖原件");
    }
  }
  const next = { ...d, ...patch };
  if (changedCard) {
    const prev = previousCard && manifestRow(d, previousCard);
    const row = manifestRow(next, changedCard);
    impacts.push(
      "制作清单 · 共 " +
        row.total +
        " 张，待制作 " +
        (prev?.n ?? 0) +
        " → " +
        row.n +
        " 张",
    );
    if (to === "新增卡牌")
      impacts.push("加入「" + (v.pile.trim() || "主牌堆") + "」，其他卡牌不变");
    if (prev?.key === row.key)
      warnings.push("印刷内容未变化，请检查版式中是否引用了正文");
  }
  if (next.sequence?.run && (to === "新增行动" || to === "新增卡牌")) {
    const before = JSON.stringify(scenario(d, d.sequence!));
    const after = JSON.stringify(scenario(next, next.sequence));
    if (before !== after)
      warnings.push("当前推演与新规则不再匹配，原步骤保留。写入后需重新推演。");
  }
  return result;
}
export type Preview = ReturnType<typeof propose>;
export async function compareProposal(
  d: Draft,
  p: Preview,
  cancelled: () => boolean,
  progress: (n: number) => void,
) {
  const rows = [d, { ...d, ...p.patch }].map((doc, index) => {
    const r = inspectProfiles(doc).find((v) => v.index === doc.setup?.selected);
    ensure(r?.game, "请先配置开局与机制");
    ensure(!r.warnings.length, r.warnings.join("；"));
    return { ...r, index };
  });
  const results = await compareProfiles(
    rows,
    42,
    100,
    "random",
    progress,
    cancelled,
  );
  if (!results) return;
  return rows.map((r) => {
    const result = results.get(r.index)!;
    return {
      ...breakdown(r, result),
      failed: result.failed,
      stalled: result.stalled,
      name: r.name,
    };
  });
}
