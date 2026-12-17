<script setup lang="ts">
defineProps<{ i: number }>();
const paths = [
  "M3 3h8v7H3z M14 14h7v7h-7z M7 10v7h7 M11 6h6v8",
  "M9 4h11v16H9z M6 6 2 8l4 12 M12 12l2.5-3.5L17 12l-2.5 3.5z",
  "M4 3h12l4 4v14H4z M15 3v5h5 M8 12h8 M8 16h6",
  "M9 3h6 M10 3v6l-6 10q-1 2 2 2h12q3 0 2-2L14 9V3 M8 14h8 M11 17h1",
  "M8 3h8v4H8z M8 5H4v16h16V5h-4 M8 13l3 3 5-6",
  "M4 4h16v13h-9l-6 4v-4H3V4z M7 9h9 M7 12h6",
  "M3 7h4m4 0h10M3 17h10m4 0h4 M7 4h4v6H7z M13 14h4v6h-4z",
  "M12 2 3 7v10l9 5 9-5V7z M3 7l9 5 9-5 M12 12v10",
  "M3 4h18v16H3z M3 9h18 M3 14h18 M9 9v11 M15 9v11",
  "M9 17c0-4-4-4-4-9a7 7 0 0 1 14 0c0 5-4 5-4 9z M10 21h4 M12 17v-5l-2-2m2 2 2-2",
  "M9 9H6a3 3 0 1 1 3-3v12a3 3 0 1 1-3-3h12a3 3 0 1 1-3 3V6a3 3 0 1 1 3 3z",
  "M3 4h18v16H3z M9 4v16 M15 4v16",
  "M3 10a9 9 0 1 1 1 7 M3 4v6h6 M12 7v6l4 2",
  "M10 14l4-4 M7 11l-2 2a4 4 0 0 0 6 6l2-2 M11 7l2-2a4 4 0 0 1 6 6l-2 2",
  "M3 9V4h5 M16 4h5v5 M21 15v5h-5 M8 20H3v-5",
  "M3 4h7v5H3z M14 15h7v5h-7z M10 6h7v5l-2-2m2 2 2-2 M14 18H7v-5l-2 2m2-2 2 2",
];
</script>
<template>
  <svg
    class="glyph"
    width="19"
    height="19"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    stroke-width="1.8"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
  >
    <path :d="paths[i]" />
  </svg>
</template>
