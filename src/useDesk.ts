import { computed, nextTick, ref, shallowRef, watch, type Ref } from "vue";
import type { Draft } from "./model";
import { initialLayout, layoutFile, matchingTabs, readLayout, recentTabs, type Layout } from "./desk";
import { localStorage } from "./storage";

const tabsKey = "otgs.tabs.v1";
const key = (id:string) => "otgs.desk.v1." + id;
function read(name:string) {
  try { return localStorage.getItem(name) } catch { return null }
}

export function useDesk(doc: Ref<Draft | undefined>, docs: Ref<Draft[]>, tabs: Ref<Draft[]>,
  selected: Ref<string>, focus: Ref<boolean>, compact: Ref<boolean>, notice: Ref<string>) {
  let customized = false;
  const layout = shallowRef(initialLayout(0));
  const professional = computed(() => !!doc.value && !focus.value && layout.value.enabled);
  const inspecting = ref(false), auxiliary = ref(false), pinned = ref("");
  const previous = shallowRef<unknown>([]);
  try { previous.value = JSON.parse(read(tabsKey) ?? "[]") } catch { /* skip damaged tab lists */ }
  const savedTabs = computed(() => matchingTabs(previous.value, docs.value));
  const previewId = computed(() => pinned.value || selected.value);

  function write(name:string, value:string) {
    try { localStorage.setItem(name,value) }
    catch { notice.value = "当前存储不可写，工作空间偏好仅在本次打开时有效。" }
  }
  function configure(patch:Partial<Layout>) {
    if (!doc.value) return;
    customized = true;
    layout.value = { ...layout.value, ...patch };
    write(key(doc.value.id), layoutFile(layout.value));
  }
  function pin(id:string) {
    if (!doc.value) return;
    pinned.value = id;
    write(key(doc.value.id) + ".pin", id);
  }
  function choose(id:string) {
    if (pinned.value || ![0,1,8].includes(doc.value?.tool ?? -1)) pin(id);
    else selected.value = id;
  }
  watch(() => {
    const d = doc.value;
    return !pinned.value || d?.items.some(p => p.id === pinned.value && p.kind === "card");
  }, valid => { if (!valid && doc.value) pin("") });

  function forget() {
    previous.value = [];
    write(tabsKey,"[]");
  }
  watch([() => doc.value?.id, () => tabs.value.map(t => t.id)], ([id,ids]) => {
    previous.value = recentTabs(ids, id);
    write(tabsKey, JSON.stringify(previous.value));
  });
  // An ID has no card text. Do not revive a deleted or unrelated object.
  watch(selected, id => {
    const d = doc.value;
    if (!d || ![0,1,8].includes(d.tool) || !id) return;
    try { localStorage.setItem(key(d.id)+".selection",id) } catch { /* session only */ }
  },{flush:"post"});
  const positions = new Map<string, { main:number; aside:number;
    caret?:[number, number, number]; mobile:boolean; inspecting:boolean }>();
  watch(() => doc.value?.id, (id,old) => {
    if (old && tabs.value.some(t => t.id === old)) {
      const rule = document.querySelector<HTMLTextAreaElement>("textarea.rules");
      positions.set(old,{
        main: document.querySelector(".workspace > main")?.scrollTop ?? 0,
        aside: document.querySelector("#studio-inspector")?.scrollTop ?? 0,
        caret: rule ? [rule.selectionStart,rule.selectionEnd,rule.scrollTop] : undefined,
        mobile: auxiliary.value, inspecting: inspecting.value,
      });
    }
    if (!id) return;
    const raw = read(key(id));
    const saved = raw && readLayout(raw);
    customized = !!saved;
    layout.value = saved || initialLayout(doc.value!.tool);
    if (raw && !saved) notice.value = "分屏布局无法读取，已使用标准布局。作品内容未改动。";
    const fixed = read(key(id) + ".pin");
    pinned.value = fixed && doc.value!.items.some(p => p.id === fixed && p.kind === "card") ? fixed : "";
    const pos = positions.get(id);
    const selection = !pos && read(key(id)+".selection");
    const d=doc.value!;
    if (selection && [0,1,8].includes(d.tool) &&
        d.items.some(p=>p.id===selection && (d.tool===0 || p.kind==="card"))) selected.value=selection;
    inspecting.value = !!pos?.inspecting && !compact.value && professional.value;
    auxiliary.value = !!pos?.mobile && compact.value && professional.value;
    if (pos) nextTick(() => {
      if (doc.value?.id !== id) return;
      const main = document.querySelector(".workspace > main");
      const aside = document.querySelector("#studio-inspector");
      const rule = document.querySelector<HTMLTextAreaElement>("textarea.rules");
      if (main) main.scrollTop = pos.main;
      if (aside) aside.scrollTop = pos.aside;
      if (rule && pos.caret) {
        rule.setSelectionRange(pos.caret[0],pos.caret[1]);
        rule.scrollTop = pos.caret[2];
      }
    });
  });
  watch(() => doc.value?.tool, tool => {
    if (!customized && tool !== undefined) layout.value = initialLayout(tool);
  });
  watch(() => tabs.value.map(t => t.id), ids => {
    for (const id of positions.keys()) if (!ids.includes(id)) positions.delete(id);
  });
  watch([compact,focus], () => {
    inspecting.value = false;
    auxiliary.value = false;
  }, {flush:"sync"});
  return { layout, professional, inspecting, auxiliary, savedTabs, pinned, previewId, configure,
    pin, choose, forget };
}
