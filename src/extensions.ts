export type Port = { label: string; value: number };
export type Calculator = {
  id: string;
  title: string;
  inputs: Port[];
  steps: [string, number, number][];
  unit: string;
};
export function parseCalculator(data: string): Calculator {
  const c = JSON.parse(data);
  const label = (v: string) =>
    typeof v === "string" && v.length > 0 && v.length <= 70;
  if (
    c?.format !== "otgs.calc/1" ||
    !label(c.id) ||
    !label(c.title) ||
    !label(c.unit) ||
    !Array.isArray(c.inputs) ||
    !c.inputs.length ||
    c.inputs.length > 12 ||
    !Array.isArray(c.steps) ||
    !c.steps.length ||
    c.steps.length > 48
  )
    throw Error("工具定义无效");
  for (const q of c.inputs)
    if (
      !q ||
      !label(q.label) ||
      !Number.isInteger(q.value) ||
      q.value < 0 ||
      q.value > 9999
    )
      throw Error("请检查参数名和初始值");
  for (const [i, s] of c.steps.entries())
    if (
      !Array.isArray(s) ||
      s.length !== 3 ||
      !["+", "-", "*", "/", "min", "max", "floor", "ceil"].includes(s[0]) ||
      !s
        .slice(1)
        .every((v) => Number.isInteger(v) && v >= 0 && v < c.inputs.length + i)
    )
      throw Error("工具只能引用前面已定义的参数或计算结果");
  return c;
}
export function calculate(c: Calculator) {
  const values = c.inputs.map((v) => v.value);
  for (const [op, x, y] of c.steps) {
    const a = values[x],
      b = values[y];
    const v =
      op === "+"
        ? a + b
        : op === "-"
          ? a - b
          : op === "*"
            ? a * b
            : op === "/"
              ? a / b
              : op === "max"
                ? Math.max(a, b)
                : op === "min"
                  ? Math.min(a, b)
                  : op === "ceil"
                    ? Math.ceil(a)
                    : Math.floor(a);
    if (!Number.isFinite(v) || Math.abs(v) > Number.MAX_SAFE_INTEGER)
      return "超出范围或除数为零";
    values.push(v);
  }
  return Number(values.at(-1)!.toFixed(5)) + " " + c.unit;
}
