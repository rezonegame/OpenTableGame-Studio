<script setup lang="ts">
import { ref } from "vue";
import {
  inventory,
  inventoryError,
  type StockItem,
  readStock,
  saveStock,
} from "./stock";
import Qty from "./Qty.vue";
const panel = ref<HTMLDialogElement>(),
  rows = ref<StockItem[]>([]),
  error = ref(""),
  saving = ref(false);
function add() {
  rows.value.push({ id: crypto.randomUUID(), name: "", count: 1 });
}
async function open() {
  await readStock();
  rows.value = JSON.parse(JSON.stringify(inventory.value));
  error.value = "";
  panel.value?.showModal();
}
async function commit() {
  if (rows.value.some((r) => !r.name.trim())) {
    error.value = "请先填写配件名称。";
    return;
  }
  saving.value = true;
  try {
    await saveStock(rows.value);
    panel.value?.close();
  } catch (e) {
    error.value = String(e);
  } finally {
    saving.value = false;
  }
}
defineExpose({open});
defineProps<{ headless?: boolean }>();
</script>
<template>
  <button v-if="!headless" @click="open">个人配件库</button>
  <dialog ref="panel" @cancel="saving && $event.preventDefault()">
    <div class="line">
      <h2>个人配件库</h2>
      <button :disabled="saving" @click="panel?.close()">取消</button>
    </div>
    <p>
      登记手头已有的实物。在制作清单中选取时复制可用数量，不会扣减库存。库内容仅保存在本机。
    </p>
    <p class="warn" v-if="inventoryError || error">
      {{ inventoryError || error }}
    </p>
    <div v-for="(r, i) in rows" :key="r.id" class="stockrow">
      <label
        >实物名称<input v-model="r.name" placeholder="例如 黄铜筹码"
      /></label>
      <Qty v-model="r.count">可用数量</Qty>
      <button @click="rows.splice(i, 1)" class="danger">移除</button>
    </div>
    <div class="actions">
      <button @click="add">＋ 登记配件</button>
      <button
        class="primary"
        :disabled="saving || !!inventoryError"
        @click="commit"
      >
        保存配件库
      </button>
    </div>
  </dialog>
</template>
<style scoped>
dialog {
  width: min(540px, 92vw);
  color: #203c35;
  border: 1px solid #dde3dc;
  border-radius: 16px;
  padding: 16px 24px;
}
dialog::backdrop {
  background: #112e2966;
}
.stockrow {
  display: grid;
  grid-template-columns: 1fr 90px auto;
  gap: 10px;
  align-items: end;
}
.stockrow input {
  width: 100%;
}
.actions {
  justify-content: space-between;
}
</style>
