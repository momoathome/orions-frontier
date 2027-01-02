<script setup lang="ts">
import { computed } from 'vue';
import type { AdminServer } from '@orions-frontier/shared';
import { apiClient } from '../../shared/api/api-client.js';
import AdminBlock from './AdminBlock.vue';
import { formatCount, formatDateTime } from './format.js';
import { useLoader } from './loader.js';
import LoadPanel from './LoadPanel.vue';
import { formatDuration, formatMegabytes, isBackupLate } from './server-state.js';

const REPOSITORY = 'https://github.com/momoathome/orions-frontier';
const server = useLoader(
  () => null,
  () => apiClient.get<AdminServer>('/admin/server')
);
const facts = computed(() => {
  const data = server.state.data;
  if (!data) return [];
  const { release, startedAt, backup, simulation } = data;
  return [
    {
      label: 'Version',
      value: release?.slice(0, 7) ?? 'Development',
      link: release ? `${REPOSITORY}/commit/${release}` : undefined,
      note: `Running since ${formatDateTime(startedAt)}`,
      bad: false,
    },
    {
      label: 'Last backup',
      value: backup ? formatDateTime(backup.finishedAt) : 'None yet',
      note: backup
        ? `${formatMegabytes(backup.sizeBytes)}, on the same server`
        : 'The next one is noted here. It runs every night and before each deploy.',
      bad: isBackupLate(data),
    },
    {
      label: 'Simulation',
      value: simulation.onTime ? 'On time' : 'Late',
      note: [
        simulation.lastTick
          ? `Last tick ${formatDateTime(simulation.lastTick.finishedAt)}, took ${formatDuration(simulation.lastTick.durationMs)}`
          : 'No tick since the start',
        ...(simulation.onTime
          ? []
          : [`the oldest due work waits for ${formatDuration(simulation.waitingMs)}`]),
      ].join('; '),
      bad: !simulation.onTime,
    },
  ];
});
</script>

<template>
  <header class="flex flex-wrap items-center gap-x-6 gap-y-2">
    <h1 class="text-xl font-semibold text-ui-bright">Server</h1>
    <button
      type="button"
      class="ui-btn ml-auto h-8 px-3 text-xs"
      :disabled="server.state.loading"
      @click="server.reload()"
    >
      Refresh
    </button>
  </header>
  <LoadPanel v-slot="{ data }" :loader="server">
    <div class="flex flex-col gap-4">
      <AdminBlock title="State">
        <dl class="grid gap-x-8 gap-y-3 sm:grid-cols-[max-content_1fr]">
          <template v-for="fact in facts" :key="fact.label">
            <dt class="text-ui-muted">{{ fact.label }}</dt>
            <dd class="wrap-anywhere">
              <a
                v-if="fact.link"
                :href="fact.link"
                target="_blank"
                rel="noopener noreferrer"
                class="font-mono text-ui-cyan hover:underline"
                >{{ fact.value }}</a
              >
              <span v-else :class="fact.bad ? 'text-ui-orange' : 'text-ui-bright'"
                ><span v-if="fact.bad" aria-hidden="true">⚠ </span>{{ fact.value }}</span
              >
              <p class="text-[13px] text-ui-muted">{{ fact.note }}</p>
            </dd>
          </template>
        </dl>
      </AdminBlock>
      <AdminBlock
        title="Errors in the last 24 hours"
        note="Counted without the player. The details are in the log of the API."
      >
        <p v-if="data.errors.kinds === 0" class="text-ui-muted">
          <span class="text-ui-green" aria-hidden="true">✓</span> No errors
        </p>
        <template v-else>
          <p>
            Server: {{ formatCount(data.errors.server) }}, browsers of players:
            {{ formatCount(data.errors.browser) }}.
            <span v-if="data.errors.kinds > data.errors.newest.length" class="text-ui-muted">
              The {{ data.errors.newest.length }} newest of {{ formatCount(data.errors.kinds) }}:
            </span>
          </p>
          <div class="overflow-x-auto">
            <table class="w-full border-collapse text-left text-[13px]">
              <thead class="text-xs text-ui-muted">
                <tr>
                  <th class="pr-4 pb-1 font-normal" scope="col">Last</th>
                  <th class="pr-4 pb-1 font-normal" scope="col">Where</th>
                  <th class="pr-4 pb-1 text-right font-normal" scope="col">Times</th>
                  <th class="pb-1 font-normal" scope="col">Error</th>
                </tr>
              </thead>
              <tbody>
                <tr
                  v-for="error in data.errors.newest"
                  :key="`${error.source}:${error.message}`"
                  class="border-t border-ui-line align-baseline"
                >
                  <td class="py-1.5 pr-4 whitespace-nowrap">{{ formatDateTime(error.lastAt) }}</td>
                  <td class="py-1.5 pr-4">
                    {{ error.source === 'server' ? 'Server' : 'Browser' }}
                  </td>
                  <td class="ui-num py-1.5 pr-4 text-right">{{ formatCount(error.count) }}</td>
                  <td class="min-w-60 py-1.5 wrap-anywhere">{{ error.message }}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </template>
      </AdminBlock>
    </div>
  </LoadPanel>
</template>
