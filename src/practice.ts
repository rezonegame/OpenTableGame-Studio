import { insert } from "./methods.ts";
import type { Draft, Method } from "./model.ts";
export type Exercise = Method & { answers: string[]; at: number };
export function validExercises(list?: Exercise[]) {
  return (
    list === undefined ||
    (Array.isArray(list) &&
      list.every(
        (x) =>
          x &&
          typeof x.name === "string" &&
          Array.isArray(x.prompts) &&
          x.prompts.length > 0 &&
          x.prompts.length <= 12 &&
          Array.isArray(x.answers) &&
          x.answers.length === x.prompts.length &&
          x.prompts.every((s) => typeof s === "string") &&
          x.answers.every((s) => typeof s === "string") &&
          Number.isSafeInteger(x.at) &&
          x.at >= 0 &&
          x.at <= 8640000000000000,
      ))
  );
}
export function exercise(m: Method): Exercise {
  return {
    name: m.name,
    prompts: [...m.prompts],
    answers: m.prompts.map(() => ""),
    at: Date.now(),
  };
}
export function combine(a: Method, b: Method): Method {
  return {
    name: a.name + " × " + b.name,
    prompts: [
      "保留「" + a.name + "」的哪一个玩家决定？\n" + a.prompts[0],
      "从「" + b.name + "」借用哪个限制或奖励？\n" + b.prompts[0],
      "把两者写成一条可执行的回合规则，说明触发时机、成本与结果。",
      "谁能重复利用这条规则？写出一个阻止循环获利的条件。",
      "只改动这条规则，下一局记录哪种行为、发生几次才保留改动？",
    ],
  };
}
export function notesFor(d: Draft, x: Exercise) {
  const notes = insert(d, {
    name: x.name,
    prompts: x.prompts.map((p, i) => x.answers[i].trim() ? x.answers[i] : p),
  });
  return notes;
}
export function markdown(x: Exercise) {
  return (
    "# " +
    x.name +
    "\n\n" +
    x.prompts
      .map(
        (p, i) =>
          "## " +
          (i + 1) +
          "　" +
          (i === x.prompts.length - 1 ? "试玩问题" : "构思") +
          "\n\n" +
          p +
          "\n\n" +
          (x.answers[i].trim() ? x.answers[i] : "（待填写）"),
      )
      .join("\n\n") +
    "\n"
  );
}
