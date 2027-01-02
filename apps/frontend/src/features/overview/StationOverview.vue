<script setup lang="ts">
import { computed, onUnmounted, ref, watch } from 'vue';
import type { StationDefenseResponse } from '@orions-frontier/shared';
import { useCombatStore } from '../combat/index.js';
import { useProductionQueue } from '../fleet/index.js';
import { useResearchQueue, useResearchStore } from '../research/index.js';
import {
  stationSectionLabels,
  useBuildQueue,
  useStationStore,
  type StationSection,
} from '../station/index.js';
import OverviewDefenseCard from './OverviewDefenseCard.vue';
import OverviewFleetCard from './OverviewFleetCard.vue';
import OverviewOperationsCard from './OverviewOperationsCard.vue';
import OverviewQueueCard from './OverviewQueueCard.vue';
import { useOverviewStore, type AlertTone } from './store.js';
import { apiClient } from '../../shared/api/api-client.js';
import { wsClient } from '../../shared/api/ws-client.js';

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
  wsClient.on('fleet_recalled', () => void loadDefense()),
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

    <OverviewFleetCard
      v-if="detail?.fleet"
      :key="stationId"
      :fleet="detail.fleet"
      @open="emit('section', 'fleet')"
    />

    <OverviewDefenseCard
      v-if="attacks.length === 0"
      :defense="defense"
      :attacks="attacks"
      @open="emit('section', 'defense')"
    />

    <OverviewOperationsCard
      v-if="detail"
      :station-id="stationId"
      :assignments="detail.assignments"
      @open="emit('section', 'logistics')"
    />
  </div>
</template>
