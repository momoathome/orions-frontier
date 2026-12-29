<script setup lang="ts">
import { computed, watch } from 'vue';
import type { AdminFlightFilters, AdminFlightPage } from '@orions-frontier/shared';
import { apiClient } from '../../shared/api/api-client.js';
import { flightLabel, formatCount, formatDateTime } from './format.js';
import { useLoader } from './loader.js';
import OwnerName from './OwnerName.vue';
import PagedPanel from './PagedPanel.vue';
import PlaceLink from './PlaceLink.vue';

const { filters, page } = defineProps<{
  filters: AdminFlightFilters;
  /** From 1. */
  page: number;
}>();
const emit = defineEmits<{ page: [page: number]; loaded: [list: AdminFlightPage] }>();
const PAGE_SIZE = 50;
const NOUNS = ['flight', 'flights'] as const;

const list = useLoader(
  () => ({ ...filters, page }),
  ({ page: shown, failing, ...rest }) =>
    apiClient.get<AdminFlightPage>('/admin/world/flights', {
      params: {
        ...rest,
        failing: failing ? 'true' : undefined,
        limit: PAGE_SIZE,
        offset: (shown - 1) * PAGE_SIZE,
      },
    })
);
watch(
  () => list.state.data,
  (data) => {
    if (data) emit('loaded', data);
  }
);
const emptyText = computed(() =>
  filters.failing ? 'Nothing keeps failing.' : 'No flights under way.'
);
const rows = computed(() =>
  (list.state.data?.flights ?? []).map((flight) => ({
    ...flight,
    kindText: flightLabel(flight.kind),
    legText: flight.leg === 'out' ? 'Out' : 'Back',
    shipsText: formatCount(flight.ships),
    departed: formatDateTime(flight.departedAt),
    arrives: formatDateTime(flight.arrivesAt),
    retry: flight.retryAt && `next attempt ${formatDateTime(flight.retryAt)}`,
  }))
);
</script>

<template>
  <PagedPanel
    :loader="list"
    :page="page"
    :page-size="PAGE_SIZE"
    :nouns="NOUNS"
    :empty-text="emptyText"
    missing="No such sector."
    @page="(next) => emit('page', next)"
  >
    <table class="w-full border-collapse text-left text-[13px]">
      <thead class="text-xs text-ui-muted">
        <tr>
          <th class="px-2 py-2 font-normal" scope="col">Kind</th>
          <th class="px-2 py-2 font-normal" scope="col">Leg</th>
          <th class="px-2 py-2 font-normal" scope="col">Owner</th>
          <th class="px-2 py-2 font-normal" scope="col">From</th>
          <th class="px-2 py-2 font-normal" scope="col">To</th>
          <th class="px-2 py-2 text-right font-normal" scope="col">Ships</th>
          <th class="px-2 py-2 font-normal" scope="col">Departed</th>
          <th class="px-2 py-2 font-normal" scope="col">Arrives</th>
          <th class="px-2 py-2 text-right font-normal" scope="col">Failures</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="flight in rows" :key="flight.id" class="border-t border-ui-line">
          <td class="px-2 py-2">{{ flight.kindText }}</td>
          <td class="px-2 py-2">{{ flight.legText }}</td>
          <td class="px-2 py-2"><OwnerName :owner="flight.owner" /></td>
          <td class="px-2 py-2"><PlaceLink v-bind="flight.origin" /></td>
          <td class="px-2 py-2"><PlaceLink v-bind="flight.target" /></td>
          <td class="ui-num px-2 py-2 text-right">{{ flight.shipsText }}</td>
          <td class="whitespace-nowrap px-2 py-2">{{ flight.departed }}</td>
          <td class="whitespace-nowrap px-2 py-2">{{ flight.arrives }}</td>
          <td class="px-2 py-2 text-right">
            <span class="ui-num" :class="{ 'text-ui-orange': flight.failures > 0 }">{{
              flight.failures
            }}</span>
            <span v-if="flight.retry" class="block text-xs text-ui-muted">{{ flight.retry }}</span>
          </td>
        </tr>
      </tbody>
    </table>
  </PagedPanel>
</template>
