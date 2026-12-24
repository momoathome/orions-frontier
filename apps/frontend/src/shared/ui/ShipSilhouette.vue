<script setup lang="ts">
import { computed } from 'vue';
import { isSilhouetteKey, silhouetteOutline } from '../lib/ship-silhouettes.js';

/** The ship's shape from the map, nose up, in the current text colour; nothing for unknown keys. */
const { shipKey } = defineProps<{ shipKey: string }>();
const points = computed(() =>
  isSilhouetteKey(shipKey)
    ? silhouetteOutline(shipKey, 96)
        .map(([x, y]) => `${y.toFixed(1)},${(-x).toFixed(1)}`)
        .join(' ')
    : null
);
</script>

<template>
  <svg v-if="points" viewBox="-50 -50 100 100" class="h-4 w-4 shrink-0" aria-hidden="true">
    <polygon :points="points" fill="currentColor" />
  </svg>
</template>
