<script setup lang="ts">
import { computed, onUnmounted, ref, watch } from 'vue';
import type { StationDefenseResponse } from '@orions-frontier/shared';
import { useCombatStore } from '../combat/index.js';
import { useProductionQueue } from '../fleet/index.js';
import { forecastStorage } from '../mining/index.js';
import { useResearchQueue, useResearchStore } from '../research/index.js';
import {
  stationSectionLabels,
  useBuildQueue,
  useStationStore,
  type StationSection,
} from '../station/index.js';
import OverviewCard from './OverviewCard.vue';
import OverviewDefenseCard from './OverviewDefenseCard.vue';
import OverviewFleetCard from './OverviewFleetCard.vue';
import OverviewMissionsCard from './OverviewMissionsCard.vue';
import OverviewQueueCard from './OverviewQueueCard.vue';
import { useOverviewStore, type AlertTone } from './store.js';
import { summarizeStationTrips } from './trips.js';
import { apiClient } from '../../shared/api/api-client.js';
import { wsClient } from '../../shared/api/ws-client.js';
import { formatAmount, formatCountdown, formatWait } from '../../shared/lib/format.js';
import { live } from '../../shared/lib/live.js';

/** Everything running at one station on one screen; each card opens the tab with the details. */
const { stationId } = defineProps<{ stationId: string }>();
const emit = defineEmits<{ section: [section: StationSection] }>();
const stationStore = useStationStore();
const overview = useOverviewStore();
const research = useResearchStore();
const combat = useCombatStore();

const build = useBuildQueue(() => stationId);
const production = useProductionQueue(() => stationId);
const researchQueue = useResearchQueue();

const ALERT_STYLE: Record<AlertTone, string> = {
  danger: 'border-[#6b2f2c] bg-[#2a1214] text-ui-red',
  warning: 'border-[#5a4317] bg-[#1d170b] text-ui-amber',
  info: 'border-[#1f5b66] bg-[#0c2026] text-ui-cyan',
};
const alerts = computed(() => overview.alerts.filter((alert) => alert.stationId === stationId));

const detail = computed(() => stationStore.state.details[stationId] ?? null);
const storage = computed(() => {
  const summary = detail.value?.resources;
  const income = detail.value?.income;
  if (!summary || !income) return [];
  return forecastStorage(summary, income, research.modifiers.visibleResources);
});
const earning = computed(() => storage.value.some((row) => row.rate > 0));
const miners = computed(() => {
  const assignments = detail.value?.assignments ?? [];
  return {
    asteroids: new Set(assignments.map((a) => a.asteroidId)).size,
    ships: assignments.reduce((sum, a) => sum + a.assignedAmount, 0),
    idle: stationStore.stationFleet(stationId).idleMiners,
  };
});

const hasShips = computed(() => stationStore.stationFleet(stationId).total > 0);

const trips = computed(() =>
  summarizeStationTrips(
    overview.state.trips,
    stationId,
    stationStore.state.stations.map((s) => s.id),
    live.now
  )
);
// Expeditions and colony flights have their own card at the bottom.
const fleetsAway = computed(() =>
  trips.value.missions.filter(
    ({ purpose }) => purpose !== 'expedition' && purpose !== 'colonization'
  )
);
const miningAway = computed(() => {
  const { outbound, mining, returning } = trips.value.mining;
  return outbound + mining + returning;
});

const attacks = computed(() =>
  combat.state.combats
    .filter((report) => report.defenderStationId === stationId && report.status === 'traveling')
    .map((report) => Date.parse(report.arrivesAt))
    .sort((a, b) => a - b)
);
// known-limit: like in the Defense tab, ships that leave or return do not refresh the power; move
// it into the station store if more views need it.
const defense = ref<StationDefenseResponse | null>(null);
async function loadDefense() {
  const id = stationId;
  const response = await apiClient
    .get<StationDefenseResponse>(`/stations/${id}/defense`)
    .catch(() => null);
  if (id === stationId) defense.value = response;
}
watch(() => stationId, loadDefense, { immediate: true });
const offDefense = [
  wsClient.on('defense_upgrade_completed', () => void loadDefense()),
  // The power counts docked ships, allies and research too.
  wsClient.on('spacecraft_build_completed', () => void loadDefense()),
  wsClient.on('research_completed', () => void loadDefense()),
  wsClient.on('incoming_attack', () => void loadDefense()),
  wsClient.onReconnected(() => void loadDefense()),
];
onUnmounted(() => {
  for (const off of offDefense) off();
});
</script>

<template>
  <div class="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-[18px] py-3.5">
    <button
      v-for="alert in alerts"
      :key="alert.key"
      type="button"
      class="flex items-center justify-between gap-3 rounded-lg border px-3 py-2.5 text-left transition hover:brightness-125"
      :class="ALERT_STYLE[alert.tone]"
      @click="emit('section', alert.section)"
    >
      <span class="font-semibold">{{ alert.title }}</span>
      <span class="shrink-0 text-xs text-ui-soft">{{ stationSectionLabels[alert.section] }} →</span>
    </button>

    <!-- Under attack the defense matters most. -->
    <OverviewDefenseCard
      v-if="attacks.length > 0"
      :defense="defense"
      :attacks="attacks"
      @open="emit('section', 'defense')"
    />

    <OverviewQueueCard
      v-if="build.slots.value"
      title="Construction"
      :slots="build.slots.value.total"
      :running="build.running.value"
      :queue="build.queue.value"
      link="Buildings"
      idle-action="build something"
      @open="emit('section', 'buildings')"
    />
    <OverviewQueueCard
      v-if="production.fleet.value"
      title="Shipyard"
      :slots="production.fleet.value.productionSlots"
      :running="production.running.value"
      :queue="production.queue.value"
      link="Fleet"
      idle-action="build ships"
      @open="emit('section', 'fleet')"
    />
    <OverviewQueueCard
      v-if="research.state.research"
      title="Research · account"
      :slots="research.state.research.slots"
      :running="researchQueue.running.value"
      :queue="researchQueue.queue.value"
      link="Research"
      idle-action="start research"
      @open="research.openView()"
    />

    <OverviewCard
      v-if="hasShips || earning"
      title="Income per hour"
      link="Logistics"
      @open="emit('section', 'logistics')"
    >
      <ul class="flex flex-wrap gap-x-5 gap-y-1.5">
        <li
          v-for="row in storage"
          :key="row.key"
          class="flex items-center gap-1.5"
          :title="row.name"
        >
          <img :src="row.image" :alt="row.name" class="size-5 object-contain" />
          <span class="flex flex-col leading-tight">
            <span
              class="ui-num text-sm leading-tight"
              :class="row.rate > 0 ? 'text-ui-green' : 'text-ui-dim'"
              >{{ row.rate > 0 ? `+${formatAmount(Math.round(row.rate))}` : '±0' }}</span
            >
            <span v-if="row.full" class="text-[11px] text-ui-amber">full</span>
            <span v-else-if="row.fullSoon" class="text-[11px] text-ui-amber"
              >full {{ formatWait(row.hoursToFull ?? 0) }}</span
            >
          </span>
        </li>
      </ul>
      <p class="text-xs text-ui-muted">
        {{ miners.ships }} miners on {{ miners.asteroids }}
        {{ miners.asteroids === 1 ? 'asteroid' : 'asteroids' }}
        <span :class="miners.idle > 0 ? 'text-ui-amber' : ''">· {{ miners.idle }} idle</span>
      </p>
    </OverviewCard>

    <OverviewFleetCard
      v-if="detail?.fleet"
      :key="stationId"
      :fleet="detail.fleet"
      @open="emit('section', 'fleet')"
    />

    <OverviewCard
      v-if="hasShips || miningAway > 0 || fleetsAway.length > 0"
      title="Away"
      link="Logistics"
      @open="emit('section', 'logistics')"
    >
      <p v-if="miningAway === 0 && fleetsAway.length === 0" class="text-[13px] text-ui-dim">
        No fleets away.
      </p>
      <div v-if="miningAway > 0" class="flex items-center justify-between gap-3 text-[13px]">
        <span class="flex min-w-0 items-center gap-2">
          <span class="size-2 shrink-0 rounded-full bg-ui-amber" />
          <span class="text-ui-text">Mining</span>
          <span class="truncate text-xs text-ui-muted"
            >{{ trips.mining.outbound }} out · {{ trips.mining.mining }} mining ·
            {{ trips.mining.returning }} back</span
          >
        </span>
        <span v-if="trips.mining.nextDelivery" class="shrink-0 text-xs text-ui-muted"
          >delivery
          <span class="ui-num text-ui-text">{{
            formatCountdown(trips.mining.nextDelivery, live.now)
          }}</span></span
        >
      </div>
      <div
        v-for="mission in fleetsAway"
        :key="mission.purpose"
        class="flex items-center justify-between gap-3 text-[13px]"
      >
        <span class="flex min-w-0 items-center gap-2">
          <span
            class="size-2 shrink-0 rounded-full"
            :class="mission.purpose.startsWith('combat') ? 'bg-ui-red' : 'bg-ui-purple'"
          />
          <span class="truncate text-ui-text">{{ mission.title }}</span>
          <span v-if="mission.count > 1" class="ui-num text-xs text-ui-muted"
            >×{{ mission.count }}</span
          >
        </span>
        <span class="ui-num shrink-0 text-xs text-ui-text">{{
          formatCountdown(mission.nextAt, live.now)
        }}</span>
      </div>
    </OverviewCard>

    <OverviewDefenseCard
      v-if="attacks.length === 0"
      :defense="defense"
      :attacks="attacks"
      @open="emit('section', 'defense')"
    />

    <OverviewMissionsCard :station-id="stationId" />
  </div>
</template>
