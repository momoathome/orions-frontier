<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import type { StationMiningAssignment, WorldMission } from '@orions-frontier/shared';
import { useStationStore } from '../station/index.js';
import OperationRow from './OperationRow.vue';
import OverviewCard from './OverviewCard.vue';
import type { SituationIconName } from './SituationIcon.vue';
import { useOverviewStore } from './store.js';
import { summarizeStationTrips } from './trips.js';
import { apiClient, apiErrorMessage } from '../../shared/api/api-client.js';
import { formatCountdown } from '../../shared/lib/format.js';
import { live } from '../../shared/lib/live.js';
import { progressPercent } from '../../shared/lib/queue.js';

/** Everything the station's ships do away from it: mining, fleets, expeditions, colony flights. */
const { stationId, assignments } = defineProps<{
  stationId: string;
  assignments: StationMiningAssignment[];
}>();
const emit = defineEmits<{ open: [] }>();
const stationStore = useStationStore();
const overview = useOverviewStore();

const trips = computed(() =>
  summarizeStationTrips(
    overview.state.trips,
    stationId,
    stationStore.state.stations.map((s) => s.id),
    live.now
  )
);

const count = (amount: number, one: string, many: string) =>
  `${amount} ${amount === 1 ? one : many}`;

// The colors of the map legend.
const mining = computed(() => {
  const { outbound, mining: working, returning, nextDelivery } = trips.value.mining;
  const total = outbound + working + returning;
  if (total === 0) return null;
  const asteroids = new Set(assignments.map((assignment) => assignment.asteroidId)).size;
  return {
    title: `Mining · ${count(total, 'ship', 'ships')}`,
    detail: asteroids > 0 ? `on ${count(asteroids, 'asteroid', 'asteroids')}` : undefined,
    nextDelivery,
    phases: [
      { label: 'outbound', ships: outbound, color: 'bg-ui-blue' },
      { label: 'mining', ships: working, color: 'bg-ui-amber' },
      { label: 'returning', ships: returning, color: 'bg-ui-orange' },
    ],
  };
});

const missions = ref<WorldMission[]>([]);
// known-limit: a flight older than the newest 50 missions is missing; filter by status on the
// server if accounts ever start that many at once.
async function loadMissions() {
  missions.value = await apiClient
    .get<WorldMission[]>('/me/world-missions', { params: { limit: 50 } })
    .catch(() => missions.value);
}
const isVoyage = (purpose: string) => purpose === 'expedition' || purpose === 'colonization';
// The trips say when an expedition or colony flight starts or lands, but not where it goes.
const voyages = computed(() =>
  overview.state.trips
    .filter((trip) => isVoyage(trip.purpose))
    .map((trip) => trip.id)
    .sort()
    .join()
);
watch(voyages, loadMissions, { immediate: true });

interface Flight {
  id: string;
  icon: SituationIconName;
  tone: string;
  bar: string;
  title: string;
  detail?: string;
  startedAt: number;
  endsAt: number;
  recallable?: boolean;
}
const flights = computed<Flight[]>(() => {
  const fleets = trips.value.missions
    .filter((mission) => !isVoyage(mission.purpose))
    .map((mission): Flight => {
      const attack = mission.purpose.startsWith('combat');
      return {
        id: mission.purpose,
        icon: 'fleet',
        tone: attack ? 'text-ui-red' : 'text-ui-blue',
        bar: attack ? 'bg-ui-red' : 'bg-ui-blue',
        title: mission.title,
        ...(mission.count > 1 && { detail: `${mission.count} fleets, first one shown` }),
        startedAt: mission.startedAt,
        endsAt: mission.nextAt,
      };
    });
  const own = missions.value
    .filter((mission) => mission.originStationId === stationId && mission.status === 'traveling')
    .map((mission): Flight => {
      const colony = mission.missionType === 'colonization';
      return {
        id: mission.id,
        icon: colony ? 'station' : 'target',
        tone: 'text-ui-purple',
        bar: 'bg-ui-purple',
        title: colony ? `Colony ${mission.colonyName ?? 'flight'}` : 'Expedition',
        detail: `to sector ${mission.targetSectorX}, ${mission.targetSectorY}`,
        startedAt: Date.parse(mission.departedAt),
        endsAt: Date.parse(mission.arrivesAt),
        recallable: colony,
      };
    });
  return [...fleets, ...own]
    .filter((flight) => flight.endsAt > live.now)
    .sort((a, b) => a.endsAt - b.endsAt);
});
/** The settler whose recall waits for a confirmation. */
const askingId = ref<string | null>(null);
const recalling = ref(false);
const recallError = ref<{ id: string; message: string } | null>(null);

async function recall(id: string) {
  recalling.value = true;
  recallError.value = null;
  try {
    const recalled = await apiClient.post<WorldMission>(`/me/world-missions/${id}/recall`);
    missions.value = missions.value.map((mission) => (mission.id === id ? recalled : mission));
    askingId.value = null;
    await overview.refreshTrips();
  } catch (cause) {
    recallError.value = { id, message: apiErrorMessage(cause, 'Settler could not be recalled') };
  } finally {
    recalling.value = false;
  }
}

const idle = computed(() => !mining.value && flights.value.length === 0);
</script>

<template>
  <OverviewCard
    title="Operations"
    :link="idle ? 'No ships out, assign miners' : 'Logistics'"
    @open="emit('open')"
  >
    <ul v-if="!idle" class="flex flex-col gap-3.5">
      <OperationRow
        v-if="mining"
        icon="idle"
        tone="text-ui-amber"
        :title="mining.title"
        :detail="mining.detail"
        :ends-at="mining.nextDelivery"
        end-label="delivery"
      >
        <div class="flex h-1.5 gap-0.5" aria-hidden="true">
          <template v-for="phase in mining.phases" :key="phase.label">
            <span
              v-if="phase.ships > 0"
              class="rounded-full"
              :class="phase.color"
              :style="{ flexGrow: phase.ships }"
            />
          </template>
        </div>
        <div class="flex flex-wrap gap-x-3 text-xs text-ui-muted">
          <span v-for="phase in mining.phases" :key="phase.label" class="flex items-center gap-1.5">
            <span class="size-2 rounded-full" :class="phase.color" />
            <span
              ><span class="ui-num text-ui-text">{{ phase.ships }}</span> {{ phase.label }}</span
            >
          </span>
        </div>
      </OperationRow>
      <OperationRow
        v-for="flight in flights"
        :key="flight.id"
        :icon="flight.icon"
        :tone="flight.tone"
        :title="flight.title"
        :detail="flight.detail"
        :ends-at="flight.endsAt"
        end-label="arrives"
      >
        <div class="ui-bar">
          <div
            class="h-full rounded-full"
            :class="flight.bar"
            :style="{ width: `${progressPercent(flight.startedAt, flight.endsAt, live.now)}%` }"
          />
        </div>
        <template v-if="flight.recallable">
          <div
            v-if="askingId === flight.id"
            class="flex flex-col gap-2"
            role="group"
            aria-label="Confirm recall"
          >
            <p class="text-xs text-ui-soft">
              Settler and cargo are home in
              <span class="ui-num text-ui-bright">{{
                formatCountdown(2 * live.now - flight.startedAt, live.now)
              }}</span
              >. The slot is free for others at once, and warp fuel is not refunded.
            </p>
            <div class="flex gap-2">
              <button type="button" class="ui-btn h-8 flex-1 px-3 text-xs" @click="askingId = null">
                Keep flying
              </button>
              <button
                type="button"
                class="ui-btn ui-btn-danger h-8 flex-1 px-3 text-xs"
                :disabled="recalling"
                @click="recall(flight.id)"
              >
                {{ recalling ? 'Recalling…' : 'Yes, recall' }}
              </button>
            </div>
          </div>
          <button
            v-else
            type="button"
            class="ui-btn h-8 self-start px-3 text-xs"
            @click="askingId = flight.id"
          >
            Recall settler
          </button>
          <p v-if="recallError?.id === flight.id" class="ui-error" role="alert">
            {{ recallError.message }}
          </p>
        </template>
      </OperationRow>
    </ul>
  </OverviewCard>
</template>
