<script setup lang="ts">
import { computed } from 'vue';
import type { LocationQuery } from 'vue-router';
import type { AdminOverview, AdminServer } from '@orions-frontier/shared';
import { apiClient } from '../../shared/api/api-client.js';
import ActivityBlock from './ActivityBlock.vue';
import AttentionBlock from './AttentionBlock.vue';
import { formatDateTime } from './format.js';
import KeyFigures from './KeyFigures.vue';
import { useLoader } from './loader.js';
import LoadPanel from './LoadPanel.vue';
import MissionsBlock from './MissionsBlock.vue';
import PeriodTabs from './PeriodTabs.vue';
import { parsePeriod } from './players-query.js';
import ReturnRateBlock from './ReturnRateBlock.vue';
import { serverWarnings } from './server-state.js';
import UniverseBlock from './UniverseBlock.vue';
import VisitorsBlock from './VisitorsBlock.vue';

const { query } = defineProps<{ query: LocationQuery }>();
const days = computed(() => parsePeriod(query));
const overview = useLoader(
  () => days.value,
  (period) => apiClient.get<AdminOverview>('/admin/overview', { params: { days: period } })
);
// Apart from the overview, which is up to 5 minutes old and the same for every period.
const server = useLoader(
  () => null,
  () => apiClient.get<AdminServer>('/admin/server')
);
const warnings = computed(() => {
  if (server.state.error) return ['The state of the server could not be loaded'];
  return server.state.data ? serverWarnings(server.state.data) : [];
});
</script>

<template>
  <header class="flex flex-wrap items-center gap-x-6 gap-y-2">
    <h1 class="text-xl font-semibold text-ui-bright">Overview</h1>
    <PeriodTabs :days="days" :query="query" />
    <p v-if="overview.state.data" class="ml-auto text-[13px] text-ui-muted">
      As of {{ formatDateTime(overview.state.data.computedAt) }}, renewed every 5 minutes. Days are
      in UTC.
    </p>
  </header>
  <LoadPanel v-slot="{ data }" :loader="overview">
    <div class="flex flex-col gap-4">
      <KeyFigures :overview="data" />
      <AttentionBlock
        :attention="data.attention"
        :feedback="data.openFeedback"
        :warnings="warnings"
      />
      <UniverseBlock :universe="data.universe" />
      <div class="grid gap-4 xl:grid-cols-2">
        <ActivityBlock :overview="data" />
        <ReturnRateBlock :weeks="data.returnRate" />
      </div>
      <MissionsBlock :missions="data.missions" :days="data.days" />
      <VisitorsBlock :visitors="data.visitors" :days="data.days" />
    </div>
  </LoadPanel>
</template>
