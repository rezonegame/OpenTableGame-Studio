import { localStorage } from "./storage.ts";
import { ref } from "vue";
import { invoke } from "@tauri-apps/api/core";
import { desktop } from "./io";
export type StockItem = { id: string; name: string; count: number };
export const inventory = ref<StockItem[]>([]);
export const inventoryError = ref("");
let loaded = false;
export async function readStock() {
  if (loaded) return;
  try {
    const raw: string = desktop
      ? await invoke("read_stock")
      : localStorage.getItem("studio.stock") || "[]";
    const rows = JSON.parse(raw);
    if (
      !Array.isArray(rows) ||
      !rows.every(
        (r) =>
          r &&
          typeof r.id === "string" &&
          typeof r.name === "string" &&
          Number.isInteger(r.count) &&
          r.count >= 0 &&
          r.count <= 9999,
      )
    )
      throw Error("配件库格式无效，已停止写入");
    inventory.value = rows;
    loaded = true;
    inventoryError.value = "";
  } catch (e) {
    inventoryError.value = String(e);
  }
}
export async function saveStock(items: StockItem[]) {
  if (!loaded) throw Error("配件库没有成功读取");
  const data = JSON.stringify(items);
  if (desktop) await invoke("write_stock", { data });
  else localStorage.setItem("studio.stock", data);
  inventory.value = JSON.parse(data);
}
