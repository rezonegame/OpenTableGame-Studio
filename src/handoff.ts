import type { Draft, Piece } from "./model.ts";
import type { Zone } from "./design.ts";
import { instructions, type Scenario } from "./engine.ts";
import { currentSetup } from "./setup.ts";
import { selectedIssue } from "./trialLog.ts";
import { render } from "./variables.ts";

// A static copy must not turn a user-supplied name into a live Studio token.
export function ruleCopy(d: Draft, c: Scenario) {
  return literalRule(render(d, "开局方案 · " + c.profile + "\n\n" + instructions(c)));
}

export function cardRule(d:Draft,p:Piece) {
  return literalRule((p.title.trim() || "未命名卡牌") + " · " + render(d,p.text,p.price));
}

function literalRule(value:string) {
  return value.replaceAll("[[", "［［")
    .replaceAll("]]", "］］")
    .replaceAll("{", "｛")
    .replaceAll("}", "｝");
}

function append(text: string, block: string) {
  if (!text || text.endsWith("\n\n")) return text + block;
  return text + (text.endsWith("\n") ? "\n" : "\n\n") + block;
}

export function ruleTargets(d: Draft, text: string) {
  const players = currentSetup(d)?.players;
  const chapters = [{name:"规则正文", players:0, body:d.rules}, ...(d.chapters ?? [])];
  return chapters.map((chapter, position) => ({
    index: position - 1,
    name: chapter.name.trim() || "章节 " + position,
    reason: chapter.players && chapter.players !== players
      ? "仅限 " + chapter.players + " 人"
      : chapter.body.includes("[[流程]]") ? "已关联实时流程"
      : chapter.body.includes(text) ? "已添加" : "",
  }));
}

// Compute the changed branch only. Recheck the target before committing.
export function rulePatch(d: Draft, index: number, text: string): Partial<Draft> | undefined {
  const target = ruleTargets(d, text)[index + 1];
  if (!text || !target || target.reason) return;
  if (index === -1) return { rules: append(d.rules, text) };
  const chapters = d.chapters!.slice();
  chapters[index] = { ...chapters[index], body: append(chapters[index].body, text) };
  return { chapters };
}

export function trialDraft(d: Draft, source: string, detail: string) {
  const setup = currentSetup(d);
  const note = "待验证 · " + source + " · " + (setup?.name || "默认") + "\n" + detail;
  const previous = d.playDraft ?? "";
  return ("\n" + previous + "\n").includes("\n" + note + "\n")
    ? previous
    : append(previous, note);
}

// Keep the observation tied to the table as it was when the designer started writing.
export function tableSnapshot(d: Draft, selection?: Zone) {
  const setup = currentSetup(d), table = d.table!;
  const summary = [
    "试摆",
    setup?.name || "默认",
    table.players ? "桌面 " + table.players + " 人" : "",
    table.w + " × " + table.h + " mm",
    table.objects.length + " 个摆件",
    selection && (selection.name || "未命名") + " (" + selection.x + ", " + selection.y + ")",
  ].filter(Boolean).join(" · ");
  return {
    ...selectedIssue(d),
    ...(d.goalId?{goalId:d.goalId,goalTitle:d.goals?.find(g=>g.id===d.goalId)?.title}:{}),
    price: d.price,
    configuration: summary,
  };
}
