<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import type { WorldMission } from '@orions-frontier/shared';
import { useOverviewStore } from './store.js';
import { apiClient } from '../../shared/api/api-client.js';
import { formatCountdown } from '../../shared/lib/format.js';
import { live } from '../../shared/lib/live.js';
import { progressPercent } from '../../shared/lib/queue.js';

/** Expeditions and colony flights this station has under way; finished ones are in the logbook. */
const { stationId } = defineProps<{ stationId: string }>();
const overview = useOverviewStore();

const missions = ref<WorldMission[]>([]);
// known-limit: a flight older than the newest 50 missions is missing; filter by status on the
// server if accounts ever start that many at once.
async function load() {
  missions.value = await apiClient
    .get<WorldMission[]>('/me/world-missions', { params: { limit: 50 } })
    .catch(() => missions.value);
}
// The trips say when a flight starts or lands, but not where it goes.
const flights = computed(() =>
  overview.state.trips
    .filter((trip) => trip.purpose === 'expedition' || trip.purpose === 'colonization')
    .map((trip) => trip.id)
    .sort()
    .join()
);
watch(flights, load, { immediate: true });

const rows = computed(() =>
  missions.value
    .filter(
      (mission) =>
        mission.originStationId === stationId &&
        mission.status === 'traveling' &&
        Date.parse(mission.arrivesAt) > live.now
    )
    .map((mission) => ({
      id: mission.id,
      title:
        mission.missionType === 'expedition'
          ? 'Expedition'
          : `Colony ${mission.colonyName ?? 'flight'}`,
      target: `sector ${mission.targetSectorX}, ${mission.targetSectorY}`,
      startedAt: Date.parse(mission.departedAt),
      arrivesAt: Date.parse(mission.arrivesAt),
    }))
    .sort((a, b) => a.arrivesAt - b.arrivesAt)
);
</script>

<template>
  <section v-if="rows.length > 0" class="ui-card gap-2.5" aria-label="Expeditions and colonies">
    <h3 class="ui-label">Expeditions and colonies</h3>
    <ul class="flex flex-col gap-2.5">
      <li v-for="row in rows" :key="row.id" class="flex flex-col gap-1.5 text-[13px]">
        <div class="flex items-baseline gap-2">
          <span class="truncate text-ui-text">{{ row.title }}</span>
          <span class="ui-num flex-1 shrink-0 text-xs text-ui-muted">→ {{ row.target }}</span>
          <span class="ui-num shrink-0 text-xs text-ui-text">{{
            formatCountdown(row.arrivesAt, live.now)
          }}</span>
        </div>
        <div class="ui-bar h-1">
          <div
            class="h-full rounded-full bg-ui-purple"
            :style="{ width: `${progressPercent(row.startedAt, row.arrivesAt, live.now)}%` }"
          />
        </div>
      </li>
    </ul>
  </section>
</template>
