<script setup lang="ts">
import { computed, onUnmounted, ref, watch } from 'vue';
import type { SpacecraftRole, StationDefenseResponse } from '@orions-frontier/shared';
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
const miners = computed(() => {
  const assignments = detail.value?.assignments ?? [];
  return {
    asteroids: new Set(assignments.map((a) => a.asteroidId)).size,
    ships: assignments.reduce((sum, a) => sum + a.assignedAmount, 0),
    idle: stationStore.stationFleet(stationId).idleMiners,
  };
});

const ROLE_LABELS: Record<SpacecraftRole, string> = {
  miner: 'Miners',
  fighter: 'Combat',
  bomber: 'Combat',
  transport: 'Freighters',
  salvager: 'Salvagers',
  colony: 'Colony',
};
const fleet = computed(() => {
  const roles = new Map<string, number>();
  for (const ship of detail.value?.fleet?.spacecrafts ?? []) {
    if (ship.amount === 0) continue;
    const label = ROLE_LABELS[ship.definition.role];
    roles.set(label, (roles.get(label) ?? 0) + ship.amount);
  }
  return { ...stationStore.stationFleet(stationId), roles: [...roles] };
});
const hangar = computed(() => detail.value?.fleet?.hangar ?? null);

const trips = computed(() =>
  summarizeStationTrips(
    overview.state.trips,
    stationId,
    stationStore.state.stations.map((s) => s.id),
    live.now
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
// known-limit: defense levels load on open and on finished upgrades, like the Defense tab; move
// them into the station store if more views need them.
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

    <OverviewQueueCard
      v-if="build.slots.value"
      title="Construction"
      :slots="build.slots.value.total"
      :running="build.running.value"
      :queue="build.queue.value"
      link="Buildings"
      @open="emit('section', 'buildings')"
    />
    <OverviewQueueCard
      v-if="production.fleet.value"
      title="Shipyard"
      :slots="production.fleet.value.productionSlots"
      :running="production.running.value"
      :queue="production.queue.value"
      link="Fleet"
      @open="emit('section', 'fleet')"
    />
    <OverviewQueueCard
      v-if="research.state.research"
      title="Research · account"
      :slots="research.state.research.slots"
      :running="researchQueue.running.value"
      :queue="researchQueue.queue.value"
      link="Research"
      @open="research.openView()"
    />

    <OverviewCard title="Income per hour" link="Logistics" @open="emit('section', 'logistics')">
      <ul class="grid grid-cols-5 gap-2">
        <li
          v-for="row in storage"
          :key="row.key"
          class="flex min-w-0 flex-col gap-0.5"
          :title="row.name"
        >
          <img :src="row.image" :alt="row.name" class="size-4 object-contain" />
          <span
            class="ui-num truncate text-[13px]"
            :class="row.rate > 0 ? 'text-ui-green' : 'text-ui-dim'"
            >{{ row.rate > 0 ? `+${formatAmount(Math.round(row.rate))}` : '±0' }}</span
          >
          <span v-if="row.full" class="truncate text-[11px] text-ui-amber">full</span>
          <span v-else-if="row.fullSoon" class="truncate text-[11px] text-ui-amber"
            >full {{ formatWait(row.hoursToFull ?? 0) }}</span
          >
        </li>
      </ul>
      <p class="text-xs text-ui-muted">
        {{ miners.ships }} miners on {{ miners.asteroids }}
        {{ miners.asteroids === 1 ? 'asteroid' : 'asteroids' }}
        <span :class="miners.idle > 0 ? 'text-ui-amber' : ''">· {{ miners.idle }} idle</span>
      </p>
    </OverviewCard>

    <OverviewCard title="Fleet" link="Fleet" @open="emit('section', 'fleet')">
      <p class="ui-num text-[13px] text-ui-text">
        {{ fleet.total }} ships · {{ fleet.idle }} docked
        <template v-if="hangar"> · crew {{ hangar.used }}/{{ hangar.capacity }}</template>
      </p>
      <p v-if="fleet.roles.length" class="flex flex-wrap gap-x-3 gap-y-1 text-xs text-ui-muted">
        <span v-for="[label, count] in fleet.roles" :key="label"
          >{{ label }} <span class="ui-num text-ui-text">{{ count }}</span></span
        >
      </p>
    </OverviewCard>

    <OverviewCard title="Away" link="Logistics" @open="emit('section', 'logistics')">
      <p v-if="miningAway === 0 && trips.missions.length === 0" class="text-[13px] text-ui-dim">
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
        v-for="mission in trips.missions"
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

    <OverviewCard title="Defense" link="Defense" @open="emit('section', 'defense')">
      <p v-if="attacks[0]" class="text-[13px] font-semibold text-ui-red">
        {{ attacks.length === 1 ? 'Attack' : `${attacks.length} attacks` }} incoming ·
        <span class="ui-num">{{ formatCountdown(attacks[0], live.now) }}</span>
      </p>
      <p v-else class="text-[13px] text-ui-green">No attack incoming</p>
      <p v-if="defense" class="flex flex-wrap gap-x-3 gap-y-1 text-xs text-ui-muted">
        <span
          >Power
          <span class="ui-num text-ui-text">{{ formatAmount(defense.power.total) }}</span></span
        >
        <span v-for="upgrade in defense.upgrades" :key="upgrade.definition.key"
          >{{ upgrade.definition.name }}
          <span class="ui-num text-ui-text">{{ upgrade.level }}</span></span
        >
      </p>
    </OverviewCard>
  </div>
</template>
