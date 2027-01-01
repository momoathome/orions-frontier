<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import type { Garrison, StationMiningAssignment, WorldMission } from '@orions-frontier/shared';
import { useCombatStore } from '../combat/index.js';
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
const combat = useCombatStore();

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
const tripIds = (wanted: (purpose: string) => boolean) =>
  overview.state.trips
    .filter((trip) => wanted(trip.purpose))
    .map((trip) => trip.id)
    .sort()
    .join();
watch(() => tripIds(isVoyage), loadMissions, { immediate: true });

const garrisons = ref<Garrison[]>([]);
async function loadGarrisons() {
  garrisons.value = await apiClient.get<Garrison[]>('/me/garrisons').catch(() => garrisons.value);
}
watch(() => tripIds((purpose) => purpose === 'support'), loadGarrisons, { immediate: true });

interface Flight {
  id: string;
  icon: SituationIconName;
  tone: string;
  bar: string;
  title: string;
  detail?: string;
  startedAt: number;
  endsAt: number;
  recall?: { path: string; button: string; home: string; note: string };
}
watch(
  () => tripIds((purpose) => purpose === 'combat'),
  () => combat.refreshCombats()
);

const shipCount = (fleet: Record<string, number>) =>
  count(
    Object.values(fleet).reduce((sum, amount) => sum + amount, 0),
    'ship',
    'ships'
  );
/** Fleets on their way out, one row each: every one can be recalled on its own. */
const outboundFleets = computed<Flight[]>(() => [
  ...combat.state.combats
    .filter((report) => report.attackerStationId === stationId && report.status === 'traveling')
    .map((report): Flight => ({
      id: report.id,
      icon: 'fleet',
      tone: 'text-ui-red',
      bar: 'bg-ui-red',
      title: `Attack on ${report.defender.stationName}`,
      detail: shipCount(report.attackerFleet ?? {}),
      startedAt: Date.parse(report.createdAt),
      endsAt: Date.parse(report.arrivesAt),
      recall: {
        path: `/me/combats/${report.id}/recall`,
        button: 'Recall fleet',
        home: 'The fleet is home in',
        note: 'There is no battle, and warp fuel is not refunded.',
      },
    })),
  ...garrisons.value.flatMap((garrison): Flight[] =>
    garrison.homeStationId === stationId &&
    garrison.status === 'outbound' &&
    garrison.departedAt &&
    garrison.arrivesAt
      ? [
          {
            id: garrison.id,
            icon: 'fleet',
            tone: 'text-ui-blue',
            bar: 'bg-ui-blue',
            title: `Support for ${garrison.hostStationName}`,
            detail: shipCount(garrison.fleet),
            startedAt: Date.parse(garrison.departedAt),
            endsAt: Date.parse(garrison.arrivesAt),
            recall: {
              path: `/garrisons/${garrison.id}/recall`,
              button: 'Recall fleet',
              home: 'The fleet is home in',
              note: 'Warp fuel is not refunded.',
            },
          },
        ]
      : []
  ),
]);
const flights = computed<Flight[]>(() => {
  const fleets = trips.value.missions
    .filter(({ purpose }) => !isVoyage(purpose) && purpose !== 'combat' && purpose !== 'support')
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
        ...(colony && {
          recall: {
            path: `/me/world-missions/${mission.id}/recall`,
            button: 'Recall settler',
            home: 'Settler and cargo are home in',
            note: 'The slot is free for others at once, and warp fuel is not refunded.',
          },
        }),
      };
    });
  return [...outboundFleets.value, ...fleets, ...own]
    .filter((flight) => flight.endsAt > live.now)
    .sort((a, b) => a.endsAt - b.endsAt);
});
/** The flight whose recall waits for a confirmation. */
const askingId = ref<string | null>(null);
const recalling = ref(false);
const recallError = ref<{ id: string; message: string } | null>(null);

async function recall(id: string, path: string) {
  recalling.value = true;
  recallError.value = null;
  try {
    await apiClient.post(path);
    await Promise.all([
      loadMissions(),
      loadGarrisons(),
      combat.refreshCombats(),
      overview.refreshTrips(),
    ]);
    askingId.value = null;
  } catch (cause) {
    recallError.value = { id, message: apiErrorMessage(cause, 'Recall failed') };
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
        <template v-if="flight.recall">
          <div
            v-if="askingId === flight.id"
            class="flex flex-col gap-2"
            role="group"
            aria-label="Confirm recall"
          >
            <p class="text-xs text-ui-soft">
              {{ flight.recall.home }}
              <span class="ui-num text-ui-bright">{{
                formatCountdown(2 * live.now - flight.startedAt, live.now)
              }}</span
              >. {{ flight.recall.note }}
            </p>
            <div class="flex gap-2">
              <button type="button" class="ui-btn h-8 flex-1 px-3 text-xs" @click="askingId = null">
                Keep flying
              </button>
              <button
                type="button"
                class="ui-btn ui-btn-danger h-8 flex-1 px-3 text-xs"
                :disabled="recalling"
                @click="recall(flight.id, flight.recall.path)"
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
            {{ flight.recall.button }}
          </button>
          <p v-if="recallError?.id === flight.id" class="ui-error" role="alert">
            {{ recallError.message }}
          </p>
        </template>
      </OperationRow>
    </ul>
  </OverviewCard>
</template>
