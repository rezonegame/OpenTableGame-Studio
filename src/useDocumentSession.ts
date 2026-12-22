import { computed, nextTick, ref, shallowReactive, shallowRef, toRaw, watch, type Ref, type WatchStopHandle } from "vue";
import { blank } from "./atlas.ts";
import { isTool } from "./catalog.ts";
import { synchronize } from "./design.ts";
import type { Draft } from "./model.ts";
import { applyCounts, type QuantityPlan } from "./quantityPlan.ts";
import { initial } from "./setup.ts";
import { refreshCounts } from "./variables.ts";

export type Failure = { d: Draft; data: string; reason: string; exported?: boolean };
type Step = { data: string; plan?: QuantityPlan | null };
type Options = {
  doc: Ref<Draft | undefined>;
  docs: Ref<Draft[]>;
  selected: Ref<string>;
  status: Ref<string>;
  storage: Pick<Storage, "getItem" | "setItem">;
  save: (d: Draft, data: string) => Promise<unknown>;
  checkpoint: (id: string, data: string) => Promise<unknown>;
  report: (message: string) => void;
  reason: (error: unknown) => string;
  saved: () => void;
};

const snapshot = (d: Draft) => JSON.stringify(toRaw(d));
const toolKey = (id: string) => "otgs.tool." + id;
const newSession = () => ({
  undo: shallowReactive<Step[]>([]),
  redo: shallowReactive<Step[]>([]),
  selection: "",
  checkpointAt: 0,
});

function initialize(d: Draft) {
  if (d.tool === 6 || d.tool === 11) d.setup ??= initial(d.coins);
  if (d.tool === 7) d.atlas ??= blank();
  if (d.tool === 10) d.table ??= { w: 1200, h: 800, objects: [] };
  // Opening setup may make a previously unavailable player count resolvable.
  // Include those derived values in the view baseline, too.
  refreshCounts(d);
}

// A single deep watcher re-traverses every card and layout on every keystroke.
// Keep full nested coverage, but invalidate only the edited group. The root
// watcher skips the timestamp because writeActive owns it.
const rowsPerGroup = 16;
function observeDraft(d: Draft, changed: () => void) {
  const root = watch(() => Object.keys(d)
    .filter(k => k !== "items" && k !== "date")
    .map(k => d[k as keyof Draft]), changed, { deep: true });
  const groups: WatchStopHandle[] = [];
  const count = () => Math.ceil(d.items.length / rowsPerGroup);
  function resize(n: number) {
    while (groups.length > n) groups.pop()!();
    while (groups.length < n) {
      const start = groups.length * rowsPerGroup;
      groups.push(watch(() => d.items.slice(start, start + rowsPerGroup), changed, { deep: true }));
    }
    changed();
  }
  const size = watch(count, resize, { immediate: true });
  return () => {
    root();
    size();
    for (const stop of groups) stop();
  };
}

// All views of a document edit the same ref. Only the active session needs a
// serialized baseline and a debounce timer. Inactive tabs keep bounded history.
export function useDocumentSession(options: Options) {
  const { doc, docs, selected, status, storage } = options;
  const tabs = ref<Draft[]>([]);
  const sessions = new Map<string, ReturnType<typeof newSession>>();
  const active = shallowRef(newSession());
  const undo = computed(() => active.value.undo);
  const redo = computed(() => active.value.redo);
  const pendingCounts = shallowReactive(new WeakMap<Draft, QuantityPlan>());
  const failures = shallowReactive(new Map<string, Failure>());
  const writing = shallowReactive(new Map<string, number>());
  let revision = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let deadline: ReturnType<typeof setTimeout> | undefined;
  let before = "";
  let dirty = false;
  let transition: object | undefined;

  function cancelTimers() {
    clearTimeout(timer);
    clearTimeout(deadline);
    timer = deadline = undefined;
  }

  // Changes queued in this same tick still need comparison against the new
  // baseline. Later user input can go straight to the debounce timer.
  function expectBaseline() {
    const token = transition = {};
    nextTick(() => { if (transition === token) transition = undefined; });
  }

  function savedStatus(id: string) {
    return writing.has(id) ? "正在保存" : failures.has(id) ? "保存失败" : "已自动保存";
  }

  // A late result must never clear another edit's failure or replace its state.
  async function persist(d: Draft, data: string) {
    const id = d.id;
    const ticket = ++revision;
    writing.set(id, ticket);
    if (doc.value?.id === id) status.value = "正在保存";
    try {
      await options.save(d, data);
      if (writing.get(id) !== ticket) return;
      failures.delete(id);
      if (!failures.size) options.saved();
    } catch (error) {
      if (writing.get(id) === ticket)
        failures.set(id, { d, data, reason: options.reason(error) });
    } finally {
      if (writing.get(id) === ticket) {
        writing.delete(id);
        if (doc.value?.id === id && status.value === "正在保存")
          status.value = savedStatus(id);
        else if (!doc.value && !writing.size) status.value = "本地草稿";
      }
    }
  }

  function journal() {
    const d = doc.value;
    if (!d) return;
    refreshCounts(d);
    const data = snapshot(d);
    if (data === before) return;
    const now = Date.now();
    const session = active.value;
    if (!session.checkpointAt || now - session.checkpointAt >= 120000) {
      session.checkpointAt = now;
      options.checkpoint(d.id, before).catch(error => {
        session.checkpointAt = 0;
        options.report("无法保存历史版本 · " + String(error));
      });
    }
    session.undo.push({ data: before });
    while (session.undo.length > 1 && (session.undo.length > 60 ||
      session.undo.reduce((n, step) => n + step.data.length, 0) > 12000000))
      session.undo.shift();
    session.redo.length = 0;
    before = data;
    dirty = true;
  }

  function writeActive(d: Draft) {
    cancelTimers();
    if (dirty) {
      const now = Date.now();
      if (d.date !== now || !before) {
        d.date = now;
        before = snapshot(d);
      }
      dirty = false;
      expectBaseline();
    }
    return persist(d, before);
  }

  function flush(retry = false) {
    const d = doc.value;
    if (!d) return;
    cancelTimers();
    journal();
    if (dirty || (retry && failures.has(d.id))) return writeActive(d);
    status.value = savedStatus(d.id);
  }

  // Coalesce root, size and row updates into one notification per Vue tick.
  const changes = ref(0);
  watch(doc, (value, _, cleanup) => {
    if (!value) return;
    const stop = observeDraft(value, () => {
      if (doc.value === value) changes.value++;
    });
    cleanup(() => {
      stop();
      cancelTimers();
    });
  });
  watch(changes, () => {
    const value = doc.value;
    if (!value) return;
    refreshCounts(value);
    if (transition) {
      transition = undefined;
      if (!dirty && snapshot(value) === before) return;
    }
    status.value = "待保存";
    clearTimeout(timer);
    const commit = () => {
      if (doc.value === value) flush();
    };
    timer = setTimeout(commit, 320);
    // Long typing or drawing sessions must not postpone saving indefinitely.
    deadline ??= setTimeout(commit, 3000);
  });

  function rememberTool(d: Draft) {
    try { storage.setItem(toolKey(d.id), String(d.tool)); } catch {}
  }

  function changeTool(i: number) {
    const d = doc.value;
    if (!d || d.tool === i || !isTool(i)) return;
    // Finish any transfer or pending edit before moving the view. Lazy
    // editor defaults belong to the new baseline, never to the undo stack.
    journal();
    d.tool = i;
    initialize(d);
    before = snapshot(d);
    expectBaseline();
    rememberTool(d);
  }

  function confirmCounts(plan: QuantityPlan) {
    const d = doc.value;
    if (!d) return;
    journal();
    if (!applyCounts(d.items, plan)) return;
    journal();
    undo.value.at(-1)!.plan = plan;
    pendingCounts.delete(d);
  }

  function replaceLive(d: Draft) {
    doc.value = d;
    // History replaces the draft object. Tabs and the library must point to
    // its new live identity even before switching away.
    for (const rows of [tabs.value, docs.value]) {
      const index = rows.findIndex(row => row.id === d.id);
      if (index >= 0) rows[index] = d;
    }
    before = "";
    dirty = true;
    void writeActive(doc.value);
    rememberTool(d);
  }

  function stepHistory(back: boolean, keepView = false) {
    const d = doc.value;
    if (!d) return;
    journal();
    const entry = (back ? undo : redo).value.pop();
    if (!entry) return;
    const pending = pendingCounts.get(d);
    pendingCounts.delete(d);
    (back ? redo : undo).value.push({
      data: before, plan: entry.plan === undefined ? undefined : pending ?? null,
    });
    const plan = entry.plan === undefined ? pending : entry.plan;
    const restored = JSON.parse(entry.data) as Draft;
    // A split edit may come from either side. Keep both views in place.
    if (keepView) {
      restored.tool = d.tool;
      initialize(restored);
    }
    replaceLive(restored);
    if (plan) pendingCounts.set(doc.value!, plan);
    return restored;
  }

  function remember() {
    const d = doc.value;
    if (!d) return;
    void flush();
    docs.value = [d, ...docs.value.filter(row => row.id !== d.id)];
    active.value.selection = selected.value;
    // Trim the oldest inactive snapshots first. Disk versions are independent.
    let budget = 24000000;
    for (const session of [...sessions.values()].reverse()) {
      for (const stack of [session.undo, session.redo]) {
        for (let i = stack.length - 1; i >= 0; i--) {
          if (stack[i].data.length > budget && session !== active.value) {
            stack.splice(0, i + 1);
            break;
          }
          budget -= stack[i].data.length;
        }
      }
    }
  }

  function activate(d: Draft) {
    remember();
    const known = docs.value.some(row => row.id === d.id);
    const session = sessions.get(d.id);
    if (known && !session) {
      try {
        const raw = storage.getItem(toolKey(d.id));
        if (raw && /^\d+$/.test(raw) && isTool(Number(raw))) d.tool = Number(raw);
      } catch {}
    }
    initialize(d);
    active.value = session ?? newSession();
    sessions.delete(d.id);
    sessions.set(d.id, active.value);
    doc.value = d;
    if (!tabs.value.some(row => row.id === d.id)) tabs.value.push(d);
    before = known ? snapshot(d) : "";
    expectBaseline();
    dirty = !known;
    const updates = synchronize(doc.value, docs.value);
    if (updates.length) {
      if (known) journal();
      else refreshCounts(doc.value);
    }
    if (dirty) void writeActive(doc.value);
    else status.value = savedStatus(d.id);
    selected.value = session?.selection ??
      (d.tool === 1 ? d.items.find(p => p.kind === "card") : d.items[0])?.id ?? "";
    return updates;
  }

  function leave() {
    remember();
    doc.value = undefined;
    before = "";
    active.value = newSession();
    status.value = writing.size ? "正在保存" : "本地草稿";
  }

  function forget(id: string) {
    const session = sessions.get(id);
    if (session) {
      // Computed toolbar state and outstanding checkpoint promises can retain
      // the old stack after its tab has gone.
      session.undo.length = session.redo.length = 0;
    }
    sessions.delete(id);
    const row = tabs.value.find(t => t.id === id);
    if (row) pendingCounts.delete(row);
  }

  function restoreDraft(d: Draft) {
    if (d.id !== doc.value?.id) return;
    forget(d.id);
    active.value = newSession();
    sessions.set(d.id, active.value);
    initialize(d);
    replaceLive(d);
    selected.value = d.items[0]?.id ?? "";
  }

  return {
    tabs, undo, redo, pendingCounts, failures, writing, confirmCounts, journal,
    persist, flush, changeTool, stepHistory, activate, leave, forget, restoreDraft,
  };
}
