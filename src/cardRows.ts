import { computed, type Ref } from "vue";
import { manifestRow, type Draft } from "./model.ts";
import { runCount } from "./setup.ts";

// Keep the gallery and rule picker independent of print rendering. A card
// without a completed print run always needs all copies. For the rest, Vue
// tracks each face and its variable dependencies separately. Exports and
// saved runs still use manifest() for an eager snapshot.
export function useCardRows(doc: Ref<Draft | undefined>) {
  return computed(() => {
    const d = doc.value;
    if (!d) return [];
    return d.items.filter((p) => p.kind === "card").map((p) => {
      const row = computed(() => manifestRow(d,p));
      const total = d.setup?.mode==="box"?row.value.total:runCount(d,p);
      return {
        p,
        total,
        get n() { return d.made[p.id] ? row.value.n : total; },
        get key() { return row.value.key; },
      };
    });
  });
}
