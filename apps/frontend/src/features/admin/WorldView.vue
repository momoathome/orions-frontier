<script setup lang="ts">
import type { AdminWorld } from '@orions-frontier/shared';
import { apiClient } from '../../shared/api/api-client.js';
import { formatDateTime } from './format.js';
import { useLoader } from './loader.js';
import LoadPanel from './LoadPanel.vue';
import WorldBots from './WorldBots.vue';
import WorldObjects from './WorldObjects.vue';
import WorldPlaces from './WorldPlaces.vue';
import WorldSummary from './WorldSummary.vue';

const world = useLoader(
  () => null,
  () => apiClient.get<AdminWorld>('/admin/world')
);
</script>

<template>
  <header class="flex flex-wrap items-center gap-x-6 gap-y-2">
    <h1 class="text-xl font-semibold text-ui-bright">World & bots</h1>
    <p v-if="world.state.data" class="ml-auto text-[13px] text-ui-muted">
      As of {{ formatDateTime(world.state.data.computedAt) }}, renewed every 5 minutes. The lists
      behind the figures are fresh and can differ slightly.
    </p>
  </header>
  <LoadPanel v-slot="{ data }" :loader="world">
    <div class="flex flex-col gap-4">
      <WorldSummary :world="data" />
      <WorldObjects :world="data" />
      <WorldPlaces :sectors="data.sectors" :stations="data.stations" />
      <WorldBots :bots="data.bots" :problems="data.problems" />
    </div>
  </LoadPanel>
</template>
