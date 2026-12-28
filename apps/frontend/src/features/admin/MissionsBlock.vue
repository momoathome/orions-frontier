<script setup lang="ts">
import { computed } from 'vue';
import type { AdminOverview, AdminPeriod } from '@orions-frontier/shared';
import { formatDuration } from '../../shared/lib/format.js';
import AdminBlock from './AdminBlock.vue';
import BarChart from './BarChart.vue';
import { BOTS_COLOR, NEUTRAL_COLOR, PLAYERS_COLOR, type BarRow } from './chart.js';
import { formatShare, missionLabel } from './format.js';
import { playersLink } from './players-query.js';

const { missions, days } = defineProps<{
  missions: AdminOverview['missions'];
  days: AdminPeriod;
}>();

const SERIES = [
  { label: 'Done', color: PLAYERS_COLOR },
  { label: 'Skipped', color: BOTS_COLOR },
  { label: 'Done or skipped', color: NEUTRAL_COLOR },
];
const rows = computed(() =>
  missions.steps.map(({ key, done, skipped, unknown, medianSeconds }, index): BarRow => {
    const reached = done + skipped + unknown;
    const step = missions.steps[index - 1];
    const before = step ? step.done + step.skipped + step.unknown : missions.players;
    const time = medianSeconds === null ? '–' : formatDuration(medianSeconds / 3_600);
    return {
      key,
      label: missionLabel(key),
      to: playersLink({ signedUpWithin: days, mission: key }),
      values: [done, skipped, unknown],
      extra: `${formatShare(reached, missions.players)} · ${time}`,
      ...(key === missions.biggestLoss
        ? { mark: `Biggest loss: ${before - reached} of ${before} stop here` }
        : {}),
    };
  })
);
</script>

<template>
  <AdminBlock
    title="Beginner missions"
    :note="`Open accounts that signed up in the last ${days} days: ${missions.players}. A mission opens the players who are at it now. “Done or skipped” was claimed before skipping was recorded.`"
  >
    <p v-if="missions.players === 0" class="text-ui-muted">Nobody signed up in this period.</p>
    <BarChart
      v-else
      :rows="rows"
      :series="SERIES"
      label-head="Mission"
      extra-head="Share · median time since signup"
    />
  </AdminBlock>
</template>
