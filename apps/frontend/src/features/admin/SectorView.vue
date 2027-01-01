<script setup lang="ts">
import { computed } from 'vue';
import { useRouter, type LocationQuery } from 'vue-router';
import type { AdminSectorDetail } from '@orions-frontier/shared';
import { apiClient } from '../../shared/api/api-client.js';
import AdminBlock from './AdminBlock.vue';
import FlightList from './FlightList.vue';
import { formatCount, formatDateTime } from './format.js';
import { useLoader } from './loader.js';
import LoadPanel from './LoadPanel.vue';
import OwnerName from './OwnerName.vue';
import PlaceLink from './PlaceLink.vue';
import StationActions from './StationActions.vue';
import { pageOf } from './players-query.js';

const { id, query } = defineProps<{ id: string; query: LocationQuery }>();
const router = useRouter();

const sector = useLoader(
  () => id,
  (sectorId) => apiClient.get<AdminSectorDetail>(`/admin/world/sectors/${sectorId}`)
);
const facts = computed(() => {
  const data = sector.state.data;
  if (!data) return [];
  const { stations, slots, asteroids } = data;
  return [
    { label: 'Unlocked', value: formatDateTime(data.unlockedAt) },
    { label: 'Stations of players', value: String(stations.players) },
    { label: 'Stations of bots', value: String(stations.bots) },
    { label: 'Free slots', value: `${slots.free} of ${slots.total}` },
    {
      label: 'Asteroids mined',
      value: `${formatCount(asteroids.mined)} of ${formatCount(asteroids.total)}`,
    },
  ];
});
const filters = computed(() => ({ sectorId: id }));
const page = computed(() => pageOf(query));
const openPage = (next: number) => router.push({ query: next > 1 ? { page: next } : {} });
</script>

<template>
  <router-link
    to="/admin/world/sectors"
    class="self-start text-[13px] text-ui-muted hover:text-ui-text"
  >
    ← All sectors
  </router-link>
  <LoadPanel v-slot="{ data }" :loader="sector" missing="No such sector.">
    <div class="flex flex-col gap-4">
      <header class="ui-card">
        <h1 class="flex items-baseline gap-3 text-xl font-semibold text-ui-bright">
          Sector {{ data.sectorX }}, {{ data.sectorY }}
          <span class="text-[13px] font-normal">
            <PlaceLink name="Show on the map ›" v-bind="data.position" />
          </span>
        </h1>
        <dl class="flex flex-wrap gap-x-8 gap-y-2">
          <div v-for="fact in facts" :key="fact.label">
            <dt class="text-xs text-ui-muted">{{ fact.label }}</dt>
            <dd class="text-ui-text">{{ fact.value }}</dd>
          </div>
        </dl>
      </header>
      <AdminBlock title="Active stations">
        <p v-if="data.activeStations.length === 0" class="text-ui-muted">No stations here.</p>
        <table v-else class="w-full border-collapse text-left text-[13px]">
          <thead class="text-xs text-ui-muted">
            <tr>
              <th class="pb-1 font-normal" scope="col">Station</th>
              <th class="pb-1 font-normal" scope="col">Owner</th>
              <th class="pb-1 font-normal" scope="col">Actions</th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="station in data.activeStations"
              :key="station.id"
              class="border-t border-ui-line"
            >
              <td class="py-1.5">
                <PlaceLink :name="station.name" :x="station.x" :y="station.y" />
              </td>
              <td class="py-1.5"><OwnerName :owner="station.owner" /></td>
              <td class="py-1.5">
                <StationActions
                  :station-id="station.id"
                  :station-name="station.name"
                  @changed="sector.reload()"
                  @stale="sector.refresh()"
                />
              </td>
            </tr>
          </tbody>
        </table>
      </AdminBlock>
      <section class="flex flex-col gap-3" aria-label="Flights from and to this sector">
        <h2 class="text-[15px] font-semibold text-ui-bright">Flights from and to this sector</h2>
        <FlightList :filters="filters" :page="page" @page="openPage" />
      </section>
    </div>
  </LoadPanel>
</template>
