<script setup lang="ts">
import { computed } from 'vue';
import type { LocationQuery } from 'vue-router';
import { adminPeriods, type AdminOverview, type AdminPeriod } from '@orions-frontier/shared';
import { apiClient } from '../../shared/api/api-client.js';
import ActivityBlock from './ActivityBlock.vue';
import AttentionBlock from './AttentionBlock.vue';
import { formatDateTime } from './format.js';
import KeyFigures from './KeyFigures.vue';
import { useLoader } from './loader.js';
import LoadPanel from './LoadPanel.vue';
import MissionsBlock from './MissionsBlock.vue';
import ReturnRateBlock from './ReturnRateBlock.vue';
import UniverseBlock from './UniverseBlock.vue';

const { query } = defineProps<{ query: LocationQuery }>();
const days = computed(
  (): AdminPeriod =>
    adminPeriods.find((period) => String(period) === query['days']) ?? adminPeriods[0]
);
const overview = useLoader(
  () => days.value,
  (period) => apiClient.get<AdminOverview>('/admin/overview', { params: { days: period } })
);
const periods = adminPeriods.map((period) => ({
  days: period,
  to: { query: { days: period } },
}));
</script>

<template>
  <header class="flex flex-wrap items-center gap-x-6 gap-y-2">
    <h1 class="text-xl font-semibold text-ui-bright">Overview</h1>
    <nav class="flex gap-1.5" aria-label="Period">
      <router-link
        v-for="period in periods"
        :key="period.days"
        :to="period.to"
        class="ui-tab flex items-center"
        :class="{ 'ui-tab-active': period.days === days }"
        :aria-current="period.days === days ? 'true' : undefined"
      >
        {{ period.days }} days
      </router-link>
    </nav>
    <p v-if="overview.state.data" class="ml-auto text-[13px] text-ui-muted">
      As of {{ formatDateTime(overview.state.data.computedAt) }}, renewed every 5 minutes. Days are
      in UTC.
    </p>
  </header>
  <LoadPanel v-slot="{ data }" :loader="overview">
    <div class="flex flex-col gap-4">
      <KeyFigures :overview="data" />
      <AttentionBlock :attention="data.attention" />
      <UniverseBlock :universe="data.universe" />
      <div class="grid gap-4 xl:grid-cols-2">
        <ActivityBlock :overview="data" />
        <ReturnRateBlock :weeks="data.returnRate" />
      </div>
      <MissionsBlock :missions="data.missions" :days="data.days" />
    </div>
  </LoadPanel>
</template>
