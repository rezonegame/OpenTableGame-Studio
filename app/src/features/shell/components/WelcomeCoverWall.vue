<script setup lang="ts">
import { computed } from 'vue'

export type WelcomeCoverWallCover = {
  readonly projectKey: string
  readonly src: string
}

const props = defineProps<{
  covers: readonly WelcomeCoverWallCover[]
  highlightKeys?: readonly string[]
}>()

// One image per project. Reserve an edge for the selected cover, even beyond the first four.
const tiles = computed(() => {
  const selected = props.covers.find(cover => props.highlightKeys?.includes(cover.projectKey))
  return selected ? [selected, ...props.covers.filter(cover => cover !== selected).slice(0, 3)] : props.covers.slice(0, 4)
})
</script>

<template>
  <div class="welcome-cover-wall" aria-hidden="true">
    <img v-for="cover in tiles" :key="cover.projectKey" :src="cover.src"
      :class="{ highlighted: highlightKeys?.includes(cover.projectKey) }"
      alt="" draggable="false" decoding="async" loading="lazy" />
  </div>
</template>

<style scoped>
.welcome-cover-wall { position: absolute; inset: 0; overflow: hidden; pointer-events: none; }
img { position: absolute; width: min(21%, 230px); aspect-ratio: 5 / 7; object-fit: cover; border-radius: 7%; opacity: .65; }
img:nth-child(1) { top: 7%; right: -4%; transform: rotate(13deg); }
img:nth-child(2) { bottom: 7%; left: -5%; transform: rotate(12deg); }
img:nth-child(3) { top: -9%; left: 2%; transform: rotate(-12deg); }
img:nth-child(4) { bottom: -11%; right: 4%; transform: rotate(-13deg); }
img.highlighted { opacity: 1; }
</style>
