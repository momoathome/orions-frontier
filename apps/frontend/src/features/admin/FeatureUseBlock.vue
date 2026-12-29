<script setup lang="ts">
import { computed } from 'vue';
import { gameFeatures } from '@orions-frontier/shared';
import AdminBlock from './AdminBlock.vue';
import { rowLink, TRAIT_TEXT, type ShownGroup } from './balancing.js';
import BarChart from './BarChart.vue';
import type { BarRow } from './chart.js';
import { formatCount, formatShare } from './format.js';

const { group } = defineProps<{ group: ShownGroup }>();

const series = computed(() => [{ label: 'Share', color: group.color }]);
const heads = computed(() => [group.name, `${group.other.name}: share`]);
const rows = computed(() => {
  const { figures, other } = group;
  return gameFeatures.map((feature): BarRow => {
    const users = figures.features[feature];
    const { label, now } = TRAIT_TEXT[`uses_${feature}`];
    return {
      key: feature,
      label: now ? `${label} now` : label,
      ...rowLink(group, `uses_${feature}`, users),
      values: [figures.accounts > 0 ? users / figures.accounts : 0],
      cells: [formatShare(users, figures.accounts)],
      extras: [
        formatCount(users),
        formatShare(other.figures.features[feature], other.figures.accounts),
      ],
    };
  });
});
</script>

<template>
  <AdminBlock
    title="Feature use"
    :note="`${group.counted}: ${formatCount(group.figures.accounts)}. Who did it in the last ${group.days} days, alliance and colony as of now. Expeditions and colony ships at warp are not stored, so they are missing in “${TRAIT_TEXT.uses_warp.label}”.`"
  >
    <BarChart :rows="rows" :series="series" label-head="Feature" :extra-heads="heads" :full="1" />
  </AdminBlock>
</template>
