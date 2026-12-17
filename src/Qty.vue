<script setup lang="ts">
const value = defineModel<number>({ required: true });
const props = withDefaults(defineProps<{ min?: number; max?: number }>(), {
  min: 0,
  max: 9999,
});
function commit(e: Event) {
  const el = e.target as HTMLInputElement;
  value.value = Math.min(props.max, Math.max(props.min, Math.round(+el.value)));
  el.value = String(value.value);
}
</script>
<template>
  <label
    ><slot /><input
      type="number"
      :min="min"
      :max="max"
      :value="value"
      @change="commit"
  /></label>
</template>
