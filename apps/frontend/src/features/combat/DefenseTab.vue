<script setup lang="ts">
import { computed, onUnmounted, ref } from 'vue';
import { getSpacecraft } from '@orions-frontier/game-config';
import type {
  CombatReport,
  Garrison,
  StationDefenseResponse,
  StationDefenseUpgradeWithDefinition,
} from '@orions-frontier/shared';
import { apiClient, apiErrorMessage } from '../../shared/api/api-client';
import { wsClient } from '../../shared/api/ws-client';
import { formatCountdown } from '../../shared/lib/format';
import { live } from '../../shared/lib/live.js';
import { BuildSlots, UpgradeCard } from '../station/index.js';
import { useResearchStore } from '../research/index.js';
import { useCombatStore } from './store.js';

const { stationId } = defineProps<{ stationId: string }>();
const upgrades = ref<StationDefenseUpgradeWithDefinition[]>([]);
const loading = ref(true);
const error = ref<string | null>(null);
const combat = useCombatStore();
const research = useResearchStore();

// The overview store keeps combat reports current; it refreshes them on transport ticks.
const relevantReports = computed(() =>
  combat.state.combats.filter(
    (report) => report.attackerStationId === stationId || report.defenderStationId === stationId
  )
);

const incomingAttacks = computed(() =>
  relevantReports.value.filter(
    (report) => report.defenderStationId === stationId && report.status === 'traveling'
  )
);

function arrivesIn(report: CombatReport): string {
  return formatCountdown(Date.parse(report.arrivesAt), live.now);
}

/** Signature Analysis reveals the incoming fleet to the defender; otherwise it stays unknown. */
function incomingComposition(report: CombatReport): string {
  const fleet = Object.entries(report.attackerFleet ?? {}).filter(([, amount]) => amount > 0);
  if (fleet.length === 0) return 'composition unknown';
  return fleet.map(([key, amount]) => `${amount}× ${getSpacecraft(key)?.name ?? key}`).join(', ');
}

const scoreHelpOpen = ref(false);
// Combat multiplies the upgrades' score by Shield Technology, so the shown score does too.
const defenseScore = computed(() =>
  Math.round(
    upgrades.value.reduce(
      (sum, upgrade) =>
        sum + upgrade.effects.reduce((effectSum, effect) => effectSum + effect.value, 0),
      0
    ) * research.modifiers.stationDefense
  )
);

// Fleets this station sent to allies, and allied fleets defending it.
const garrisons = ref<Garrison[]>([]);
const sentGarrisons = computed(() => garrisons.value.filter((g) => g.homeStationId === stationId));
const hostedGarrisons = computed(() =>
  garrisons.value.filter((g) => g.hostStationId === stationId)
);
const garrisonStatus = { outbound: 'en route', stationed: 'stationed', returning: 'returning' };

function fleetSummary(fleet: Record<string, number>): string {
  return Object.entries(fleet)
    .map(([key, amount]) => `${amount}× ${getSpacecraft(key)?.name ?? key}`)
    .join(', ');
}

async function recall(garrison: Garrison): Promise<void> {
  try {
    garrisons.value = await apiClient.post<Garrison[]>(`/garrisons/${garrison.id}/recall`);
  } catch (cause) {
    error.value = apiErrorMessage(cause, 'Fleet could not be recalled');
  }
}

async function load(): Promise<void> {
  try {
    const [response, garrisonList] = await Promise.all([
      apiClient.get<StationDefenseResponse>(`/stations/${stationId}/defense`),
      apiClient.get<Garrison[]>('/me/garrisons'),
    ]);
    upgrades.value = response.upgrades;
    garrisons.value = garrisonList;
    error.value = null;
  } catch (cause) {
    error.value = apiErrorMessage(cause, 'Defense data could not be loaded');
  } finally {
    loading.value = false;
  }
}

void load();
const unsubscribe = [
  wsClient.on('defense_upgrade_completed', () => void load()),
  // A finished building can start a queued defense upgrade.
  wsClient.on('building_upgrade_completed', () => void load()),
  wsClient.on('research_completed', () => void load()),
  wsClient.onReconnected(() => void load()),
];
onUnmounted(() => {
  for (const off of unsubscribe) off();
});
</script>

<template>
  <div class="flex flex-col gap-2.5 overflow-y-auto px-[18px] py-3.5 text-sm">
    <div class="ui-card flex-row items-center justify-between border-rose-400/15 bg-rose-500/5">
      <div class="flex items-center gap-2">
        <span class="ui-label text-rose-300/70">Defense score</span>
        <button
          type="button"
          class="flex h-6 w-6 items-center justify-center rounded-full border border-ui-line text-xs text-ui-soft transition-colors hover:border-ui-cyan hover:text-ui-bright"
          :class="{ 'border-ui-cyan text-ui-bright': scoreHelpOpen }"
          aria-label="What the defense score means"
          :aria-expanded="scoreHelpOpen"
          aria-controls="defense-score-help"
          @click="scoreHelpOpen = !scoreHelpOpen"
        >
          i
        </button>
      </div>
      <span class="ui-num text-[22px] font-semibold text-rose-200">{{ defenseScore }}</span>
    </div>
    <div
      v-if="scoreHelpOpen"
      id="defense-score-help"
      class="flex flex-col gap-1.5 rounded-lg border border-ui-line bg-ui-panel p-3 text-[13px] text-ui-soft"
    >
      <p>
        The station's own defense, from the upgrades below and Shield Technology. It is never
        destroyed.
      </p>
      <p>
        In an attack it adds to the defense of the ships docked here and of allied defenders. If the
        attackers' total attack is higher, they win: your docked ships are lost and they take part
        of the resources your warehouse does not protect. Otherwise all attackers are lost, and you
        lose fewer ships the clearer your lead.
      </p>
    </div>
    <p v-if="error" class="ui-error">{{ error }}</p>

    <template v-if="incomingAttacks.length > 0">
      <h3 class="ui-label mt-2">Incoming attacks</h3>
      <div
        v-for="report in incomingAttacks"
        :key="report.id"
        class="flex justify-between gap-3 rounded-lg border border-[#6b2f2c] bg-[#2a1214] px-3 py-2.5 text-ui-red"
      >
        <span>Hostile fleet inbound, {{ incomingComposition(report) }}</span>
        <span class="ui-num font-semibold">{{ arrivesIn(report) }}</span>
      </div>
    </template>

    <template v-if="hostedGarrisons.length > 0">
      <h3 class="ui-label mt-2">Allied defenders</h3>
      <div
        v-for="garrison in hostedGarrisons"
        :key="garrison.id"
        class="flex justify-between gap-3 rounded-lg border border-ui-line px-3 py-2.5"
      >
        <span>{{ garrison.ownerName }}: {{ fleetSummary(garrison.fleet) }}</span>
        <span class="text-ui-muted">{{ garrisonStatus[garrison.status] }}</span>
      </div>
    </template>

    <template v-if="sentGarrisons.length > 0">
      <h3 class="ui-label mt-2">Support sent</h3>
      <div
        v-for="garrison in sentGarrisons"
        :key="garrison.id"
        class="flex items-center justify-between gap-3 rounded-lg border border-ui-line px-3 py-2.5"
      >
        <span>
          {{ fleetSummary(garrison.fleet) }} at {{ garrison.hostStationName }} ({{
            garrison.hostName
          }}), {{ garrisonStatus[garrison.status] }}
        </span>
        <button
          v-if="garrison.status === 'stationed'"
          type="button"
          class="ui-btn"
          @click="recall(garrison)"
        >
          Recall
        </button>
      </div>
    </template>

    <h3 class="ui-label mt-2">Upgrades</h3>
    <BuildSlots :station-id="stationId" @changed="load" />
    <p v-if="loading" class="animate-pulse text-ui-muted">Loading defense…</p>
    <UpgradeCard
      v-for="upgrade in upgrades"
      :key="upgrade.definition.key"
      :station-id="stationId"
      :item="upgrade"
      @error="error = $event"
      @changed="load"
    >
      <!-- Defense upgrades only carry `defense_score` effects. -->
      <template #default="{ maxed }">
        <div class="flex items-baseline gap-2 text-[13px] text-ui-soft">
          <span>Defense score</span>
          <span class="ui-num text-rose-200">+{{ upgrade.effects[0]?.value ?? 0 }}</span>
          <template v-if="upgrade.nextLevelEffects?.[0] && !maxed">
            <span class="text-ui-dim">→</span>
            <span class="ui-num font-semibold text-ui-green"
              >+{{ upgrade.nextLevelEffects[0].value }}</span
            >
          </template>
        </div>
      </template>
    </UpgradeCard>
  </div>
</template>
