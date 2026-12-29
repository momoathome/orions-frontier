<script setup lang="ts">
import { computed } from 'vue';
import { useRouter, type LocationQuery } from 'vue-router';
import type { AdminSectorPage } from '@orions-frontier/shared';
import { apiClient } from '../../shared/api/api-client.js';
import { formatCount, formatDateTime } from './format.js';
import { useLoader } from './loader.js';
import PagedPanel from './PagedPanel.vue';
import PlaceLink from './PlaceLink.vue';
import { pageOf } from './players-query.js';
import { sectorPath } from './world-query.js';

const { query } = defineProps<{ query: LocationQuery }>();
const router = useRouter();
const PAGE_SIZE = 50;
const NOUNS = ['sector', 'sectors'] as const;

const page = computed(() => pageOf(query));
const openPage = (next: number) => router.push({ query: next > 1 ? { page: next } : {} });
const list = useLoader(
  () => page.value,
  (shown) =>
    apiClient.get<AdminSectorPage>('/admin/world/sectors', {
      params: { limit: PAGE_SIZE, offset: (shown - 1) * PAGE_SIZE },
    })
);
const rows = computed(() =>
  (list.state.data?.sectors ?? []).map((sector) => ({
    ...sector,
    to: sectorPath(sector.id),
    label: `Sector ${sector.sectorX}, ${sector.sectorY}`,
    unlocked: formatDateTime(sector.unlockedAt),
    slotsText: `${sector.slots.free} of ${sector.slots.total}`,
    asteroidsText: `${formatCount(sector.asteroids.mined)} of ${formatCount(sector.asteroids.total)}`,
  }))
);
</script>

<template>
  <router-link to="/admin/world" class="self-start text-[13px] text-ui-muted hover:text-ui-text">
    ← World & bots
  </router-link>
  <h1 class="text-xl font-semibold text-ui-bright">Unlocked sectors</h1>
  <p class="text-[13px] text-ui-muted">
    As of now, newest first. A sector opens its stations and flights.
  </p>
  <PagedPanel
    :loader="list"
    :page="page"
    :page-size="PAGE_SIZE"
    :nouns="NOUNS"
    empty-text="No sectors yet."
    @page="openPage"
  >
    <table class="w-full border-collapse text-left text-[13px]">
      <thead class="text-xs text-ui-muted">
        <tr>
          <th class="px-2 py-2 font-normal" scope="col">Sector</th>
          <th class="px-2 py-2 font-normal" scope="col">Unlocked</th>
          <th class="px-2 py-2 text-right font-normal" scope="col">Stations of players</th>
          <th class="px-2 py-2 text-right font-normal" scope="col">Stations of bots</th>
          <th class="px-2 py-2 text-right font-normal" scope="col">Free slots</th>
          <th class="px-2 py-2 text-right font-normal" scope="col">Asteroids mined</th>
          <th class="px-2 py-2 pl-6 font-normal" scope="col">Map</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="sector in rows" :key="sector.id" class="border-t border-ui-line">
          <th class="px-2 py-2 font-semibold" scope="row">
            <router-link :to="sector.to" class="text-ui-cyan hover:underline">
              {{ sector.label }}
            </router-link>
          </th>
          <td class="whitespace-nowrap px-2 py-2">{{ sector.unlocked }}</td>
          <td class="ui-num px-2 py-2 text-right">{{ sector.stations.players }}</td>
          <td class="ui-num px-2 py-2 text-right">{{ sector.stations.bots }}</td>
          <td class="ui-num px-2 py-2 text-right">{{ sector.slotsText }}</td>
          <td class="ui-num px-2 py-2 text-right">{{ sector.asteroidsText }}</td>
          <td class="px-2 py-2 pl-6"><PlaceLink name="Show" v-bind="sector.position" /></td>
        </tr>
      </tbody>
    </table>
  </PagedPanel>
</template>
