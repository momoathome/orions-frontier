<script setup lang="ts">
import { computed } from 'vue';
import type { AdminOverview } from '@orions-frontier/shared';
import { formatDate } from './format.js';
import KeyFigure from './KeyFigure.vue';
import { playersLink } from './players-query.js';

const { overview } = defineProps<{ overview: AdminOverview }>();

const figures = computed(() => {
  const { days, keyFigures } = overview;
  const period = `in the ${days} days before`;
  return [
    {
      label: `New players in ${days} days`,
      figure: keyFigures.newPlayers,
      before: period,
      to: playersLink({ signedUpWithin: days }),
    },
    {
      label: 'Active today, so far',
      figure: keyFigures.activeToday,
      before: 'yesterday',
      to: playersLink({ activeWithin: 1 }),
    },
    {
      label: 'Active in 7 days',
      figure: keyFigures.activeIn7Days,
      before: 'in the 7 days before',
      to: playersLink({ activeWithin: 7 }),
    },
    {
      label: `Closed accounts in ${days} days`,
      figure: keyFigures.closedAccounts,
      before: period,
      to: null,
    },
  ];
});
const isIncomplete = computed(() => figures.value.some(({ figure }) => figure.previous === null));
</script>

<template>
  <div>
    <div class="grid grid-cols-4 gap-4">
      <KeyFigure v-for="figure in figures" :key="figure.label" v-bind="figure" />
    </div>
    <p class="mt-2 text-[13px] text-ui-muted">
      New players include accounts closed since; the lists behind the figures show only open ones.
      <template v-if="isIncomplete && overview.firstCountedDay">
        Active days are counted since {{ formatDate(overview.firstCountedDay) }}, so there is no
        comparison with a time before that.
      </template>
      <template v-else-if="isIncomplete"
        >No active day has been counted yet, so there is no comparison.</template
      >
    </p>
  </div>
</template>
