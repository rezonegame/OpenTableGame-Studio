import type { Draft } from "./model.ts";

// Kept separate from the catalog so the workspace can suggest one next step
// without reading personal packs, scanning the deck, or loading the dialog.
export function suggestKnowledge(d?: Draft) {
  function hint(id: string, title: string, reason: string) {
    return { key: "core/" + id, title, reason };
  }
  const profile = d?.setup?.profiles[d.setup.selected];
  const hand = profile?.hand === undefined ? d?.sequence?.hand : profile.hand;
  switch (d?.tool) {
    case 0:
      return d.links.length ? hint("subtract", "删掉一条规则", "先用便签试走三轮，看看哪些选择值得保留。")
        : hint("pivot", "主题动作拆解", "从角色常做的一件事开始，想一次取舍。");
    case 1:
    case 8:
      if (hand) return hint("base1", "轮抽", "核对「" + hand.pile + "」够不够每人起手。");
      if (d.press && d.press.flip !== "single") return hint("back", "隐藏牌背检查", "检查背面会不会提前泄露牌面信息。");
      return hint("set", "成套收集", "用同一组卡试做两种互相竞争的得分方式。");
    case 2: return hint("teach", "反向教学", "让新玩家只看规则演示一轮，记录第一处误解。");
    case 3: return hint("lock", "资源死锁", "试算资源见底后还能不能回到游戏。");
    case 4: return d.press && d.press.flip !== "single"
      ? hint("duplex", "双面套准检查", "正式印刷前先确认牌背偏移方向。")
      : hint("print-scale", "打印尺寸校准", "用实测长度检查打印机的缩放。");
    case 5: return d.plays.length ? hint("control", "单变量复测", "从刚才的反馈中挑一个问题复测。")
      : hint("blind", "首次独立开局", "观察玩家第一次停下查规则的位置。");
    case 6: return hint("scale", "人数缩放", "按当前人数检查每位玩家能拿到几张牌。");
    case 7: return hint("grid", "接缝校验", "先试拼一条跨越两块板块的路。");
    case 9: return hint("method2", "机制嫁接", "把一个熟悉动作的代价替换掉。");
    case 10: return hint("reach", "桌面可达性", "检查每个位置都能拿到高频配件。");
    case 11: return hand ? hint("scale", "人数缩放", "起手分配和人数是否匹配？")
      : hint("handoff", "回合交接检查", "演练一次跳过或额外行动。");
    default: return hint("method0", "核心体验倒推", "先想清楚玩家会在哪个瞬间犹豫。");
  }
}
