import { copyGroup } from "./project.ts";
import { validateDraft, type Draft } from "./model.ts";

// A Windows journal is a list of serialized drafts. HTML additionally records
// the storage ID. Treat both as untrusted input and validate the entire set.
export function recoveryCopies(data:unknown) {
  const invalid = Error("不是完整的项目写入记录。请保留原文件，未导入任何内容。");
  if (!Array.isArray(data) || data.length < 2) throw invalid;
  const native = typeof data[0]==="string";
  const ids = new Set<string>();
  const source: Draft[] = data.map(row => {
    const raw = native ? row : row?.data;
    if (typeof raw !== "string") throw invalid;
    let d;
    try { d=JSON.parse(raw) } catch { throw invalid }
    if (typeof d?.id!=="string" || !d.id || ids.has(d.id.toLowerCase()) ||
        (!native && row.id!==d.id) || typeof d.title!=="string" ||
        (d.project && (typeof d.project.id!=="string" || typeof d.project.name!=="string"))) throw invalid;
    ids.add(d.id.toLowerCase());
    return validateDraft(d,true);
  });
  // Remap references together, even when the interrupted operation included
  // several projects. Copies must never claim the original inventory.
  const copies = copyGroup(source,{id:crypto.randomUUID(), name:"恢复副本"},[],true);
  const projects = new Map<string,string>();
  copies.forEach((d,i) => {
    const p = source[i].project;
    d.title=(d.title || "未命名")+" · 恢复副本";
    if (!p) delete d.project;
    else {
      if (!projects.has(p.id)) projects.set(p.id,crypto.randomUUID());
      d.project={ id:projects.get(p.id)!, name:p.name+" · 恢复副本" };
    }
  });
  return copies;
}
