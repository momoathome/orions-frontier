<script lang="ts">
const PATHS = {
  attack: 'M7 1.5l5 2V7c0 3-2 4.7-5 5.5C4 11.7 2 10 2 7V3.5zM7 4.5v3M7 9.5v.1',
  idle: 'M2 12l6-6M5.5 3C8 2 10 3 11 5.5M9 2.5L11.5 5',
  storage: 'M2 4l5-2.5L12 4v6.5L7 13l-5-2.5zM2 4l5 2.5L12 4M7 6.5V13',
  build: 'M2 12h10M3.5 12V6L7 3l3.5 3v6M6 12V9h2v3',
  research: 'M5 1.5h4M5.5 1.5V5l-3 6.5h9L8.5 5V1.5',
  fleet: 'M12 2L1.5 6.5 6 8l1.5 4.5z',
  clock: 'M7 1.5a5.5 5.5 0 1 0 0 11 5.5 5.5 0 0 0 0-11zM7 4v3l2 1.5',
  target: 'M7 1v2.5M7 10.5V13M1 7h2.5M10.5 7H13M7 4.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z',
  relay:
    'M7 6v6.5M4.5 12.5h5M4.5 8a3.5 3.5 0 0 1 0-5M9.5 8a3.5 3.5 0 0 0 0-5M2.5 9.5a6 6 0 0 1 0-8M11.5 9.5a6 6 0 0 0 0-8',
  station: 'M7 1.5l5 3v5l-5 3-5-3v-5zM7 5v4M5 7h4',
};
export type SituationIconName = keyof typeof PATHS;
</script>

<script setup lang="ts">
/** Line icons of the overview column; the colour follows the text. */
const { name } = defineProps<{ name: SituationIconName }>();
</script>

<template>
  <svg
    class="size-3.5 shrink-0"
    viewBox="0 0 14 14"
    fill="none"
    stroke="currentColor"
    stroke-width="1.5"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
  >
    <path :d="PATHS[name]" />
  </svg>
</template>
