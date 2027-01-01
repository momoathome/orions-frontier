<script setup lang="ts">
import { computed } from 'vue';
import type { AdminPlayerEmpire } from '@orions-frontier/shared';
import { apiClient } from '../../shared/api/api-client.js';
import AdminBlock from './AdminBlock.vue';
import { flightLabel, formatDateTime } from './format.js';
import LevelList from './LevelList.vue';
import { useLoader } from './loader.js';
import LoadPanel from './LoadPanel.vue';
import { upgradeName } from '../../shared/lib/names.js';
import StationBlock from './StationBlock.vue';

const { playerId } = defineProps<{ playerId: string }>();
const empire = useLoader(
  () => playerId,
  (id) => apiClient.get<AdminPlayerEmpire>(`/admin/players/${id}/empire`)
);

const LEGS: Record<AdminPlayerEmpire['underWay'][number]['leg'], string> = {
  out: 'Out',
  back: 'Back',
  working: 'Working there',
};
const flights = computed(() =>
  (empire.state.data?.underWay ?? []).map(({ id, kind, leg, ships, target, arrivesAt }) => ({
    id,
    kind: flightLabel(kind),
    leg: LEGS[leg],
    ships,
    target,
    // A group at its asteroid has only the time at which it is back.
    arrival: `${leg === 'working' ? 'Back ' : ''}${formatDateTime(arrivesAt)}`,
  }))
);
const research = computed(() =>
  (empire.state.data?.research ?? []).map(({ key, level, upgradeEndsAt }) => ({
    name: upgradeName('research', key),
    level,
    upgradeEndsAt,
  }))
);
const researchQueue = computed(() =>
  (empire.state.data?.researchQueue ?? []).map(
    ({ kind, key, targetLevel }) => `${upgradeName(kind, key)} ${targetLevel}`
  )
);
</script>

<template>
  <LoadPanel v-slot="{ data }" :loader="empire">
    <div class="flex flex-col gap-4">
      <p v-if="data.stations.length === 0" class="ui-card text-ui-muted">
        This player has no station.
      </p>
      <StationBlock
        v-for="station in data.stations"
        :key="station.id"
        :station="station"
        @changed="empire.reload()"
        @stale="empire.refresh()"
      />
      <div class="grid grid-cols-[2fr_1fr] items-start gap-4">
        <AdminBlock :title="`Under way (${flights.length})`">
          <p v-if="flights.length === 0" class="text-ui-muted">Nothing is under way.</p>
          <table v-else class="w-full border-collapse text-left text-[13px]">
            <thead class="text-xs text-ui-muted">
              <tr>
                <th class="pb-1 font-normal" scope="col">Kind</th>
                <th class="pb-1 font-normal" scope="col">Leg</th>
                <th class="pb-1 text-right font-normal" scope="col">Ships</th>
                <th class="pb-1 pl-6 font-normal" scope="col">Target</th>
                <th class="pb-1 text-right font-normal" scope="col">Arrival</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="flight in flights" :key="flight.id" class="border-t border-ui-line">
                <td class="py-1.5">{{ flight.kind }}</td>
                <td class="py-1.5">{{ flight.leg }}</td>
                <td class="ui-num py-1.5 text-right">{{ flight.ships }}</td>
                <td class="py-1.5 pl-6">{{ flight.target }}</td>
                <td class="whitespace-nowrap py-1.5 text-right">{{ flight.arrival }}</td>
              </tr>
            </tbody>
          </table>
        </AdminBlock>
        <AdminBlock title="Research">
          <LevelList :items="research" empty="Nothing researched yet." />
          <p v-if="researchQueue.length > 0" class="text-[13px] text-ui-soft">
            Queued: {{ researchQueue.join(', ') }}
          </p>
        </AdminBlock>
      </div>
    </div>
  </LoadPanel>
</template>
