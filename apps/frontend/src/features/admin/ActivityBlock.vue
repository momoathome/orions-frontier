<script setup lang="ts">
import { computed } from 'vue';
import type { AdminOverview } from '@orions-frontier/shared';
import AdminBlock from './AdminBlock.vue';
import { formatDay } from './format.js';
import LineChart from './LineChart.vue';

const { overview } = defineProps<{ overview: AdminOverview }>();
const points = computed(() =>
  overview.activePerDay.map(({ day, players }) => ({ label: formatDay(day), value: players }))
);
</script>

<template>
  <AdminBlock title="Active players per day" note="The last day is today, so far.">
    <LineChart
      :points="points"
      label-head="Day"
      value-head="Active players"
      gap-label="Not counted yet"
    />
  </AdminBlock>
</template>
