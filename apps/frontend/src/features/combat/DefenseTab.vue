<script setup lang="ts">
import { computed, onUnmounted, ref } from 'vue';
import { getSpacecraft } from '@orions-frontier/game-config';
import type {
  CombatReport,
  Garrison,
  DefensePower,
  StationDefenseResponse,
  StationDefenseUpgradeWithDefinition,
} from '@orions-frontier/shared';
import { apiClient, apiErrorMessage } from '../../shared/api/api-client';
import { wsClient } from '../../shared/api/ws-client';
import { formatCountdown } from '../../shared/lib/format';
import { live } from '../../shared/lib/live.js';
import { BuildSlots, UpgradeCard, useStationStore } from '../station/index.js';
import OwnSupport from './OwnSupport.vue';
import { useCombatStore } from './store.js';

const { stationId } = defineProps<{ stationId: string }>();
const emit = defineEmits<{ fleetChange: [] }>();
const upgrades = ref<StationDefenseUpgradeWithDefinition[]>([]);
const loading = ref(true);
const error = ref<string | null>(null);
const combat = useCombatStore();
const stationStore = useStationStore();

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
// What an attack would meet now, computed on the server exactly as in a battle.
const power = ref<DefensePower | null>(null);
/** Leftover of bomber hits that the four upgrades share. */
const wear = ref<{ damage: number; toughness: number } | null>(null);

// Fleets this station sent to other stations, and fleets from elsewhere defending it.
const garrisons = ref<Garrison[]>([]);
const sentGarrisons = computed(() => garrisons.value.filter((g) => g.homeStationId === stationId));
const hostedGarrisons = computed(() =>
  garrisons.value.filter((g) => g.hostStationId === stationId && g.status !== 'returning')
);
const garrisonStatus = { outbound: 'en route', stationed: 'stationed', returning: 'returning' };
const statusText = ({ status, arrivesAt }: Garrison) =>
  arrivesAt
    ? `${garrisonStatus[status]}, ${formatCountdown(Date.parse(arrivesAt), live.now)}`
    : garrisonStatus[status];
const isOwnSupport = (garrison: Garrison) => garrison.ownerUserId === garrison.hostUserId;

function fleetSummary(fleet: Record<string, number>): string {
  return Object.entries(fleet)
    .map(([key, amount]) => `${amount}× ${getSpacecraft(key)?.name ?? key}`)
    .join(', ');
}

async function recall(garrison: Garrison): Promise<void> {
  try {
    await apiClient.post<Garrison[]>(`/garrisons/${garrison.id}/recall`);
    onFleetChange();
  } catch (cause) {
    error.value = apiErrorMessage(cause, 'Fleet could not be recalled');
  }
}

function onFleetChange(): void {
  void load();
  emit('fleetChange');
}

async function load(): Promise<void> {
  try {
    const [response, garrisonList] = await Promise.all([
      apiClient.get<StationDefenseResponse>(`/stations/${stationId}/defense`),
      apiClient.get<Garrison[]>('/me/garrisons'),
    ]);
    upgrades.value = response.upgrades;
    power.value = response.power;
    wear.value = response.damage > 0 ? response : null;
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
  // known-limit: miners leaving or returning and allies' fleets arriving do not refresh the total;
  // add events for them if players rely on the live number.
  wsClient.on('transport_tick_completed', () => {
    // Bombers of an attack that just landed may have taken levels.
    if (garrisons.value.some((g) => g.status !== 'stationed') || incomingAttacks.value.length > 0)
      void load();
  }),
  wsClient.on('spacecraft_build_completed', () => void load()),
  wsClient.on('incoming_attack', () => void load()),
  wsClient.on('fleet_recalled', () => void load()),
  wsClient.onReconnected(() => void load()),
];
onUnmounted(() => {
  for (const off of unsubscribe) off();
});
</script>

<template>
  <div class="flex flex-col text-sm">
    <div class="flex min-h-0 flex-1 flex-col gap-2.5 overflow-y-auto px-[18px] py-3.5">
      <div class="ui-card flex-row items-center justify-between border-rose-400/15 bg-rose-500/5">
        <div class="flex items-center gap-2">
          <span class="ui-label text-rose-300/70">Total defense</span>
          <button
            type="button"
            class="flex h-6 w-6 items-center justify-center rounded-full border border-ui-line text-xs text-ui-soft transition-colors hover:border-ui-cyan hover:text-ui-bright"
            :class="{ 'border-ui-cyan text-ui-bright': scoreHelpOpen }"
            aria-label="What the total defense means"
            :aria-expanded="scoreHelpOpen"
            aria-controls="defense-score-help"
            @click="scoreHelpOpen = !scoreHelpOpen"
          >
            i
          </button>
        </div>
        <span class="ui-num text-[22px] font-semibold text-rose-200">{{
          power?.total ?? '–'
        }}</span>
      </div>
      <dl v-if="power" class="grid grid-cols-3 gap-2 text-center text-xs">
        <div class="rounded-lg border border-ui-line bg-ui-panel px-2 py-1.5">
          <dt class="text-ui-soft">Station</dt>
          <dd class="ui-num text-ui-bright">{{ power.station }}</dd>
        </div>
        <div class="rounded-lg border border-ui-line bg-ui-panel px-2 py-1.5">
          <dt class="text-ui-soft">Docked ships</dt>
          <dd class="ui-num text-ui-bright">{{ power.ships }}</dd>
        </div>
        <div class="rounded-lg border border-ui-line bg-ui-panel px-2 py-1.5">
          <dt class="text-ui-soft">Support</dt>
          <dd class="ui-num text-ui-bright">{{ power.allies }}</dd>
        </div>
      </dl>
      <div
        v-if="scoreHelpOpen"
        id="defense-score-help"
        class="flex flex-col gap-1.5 rounded-lg border border-ui-line bg-ui-panel p-3 text-[13px] text-ui-soft"
      >
        <p>
          What an attack would meet right now. <strong>Station</strong> is the upgrades below times
          Shield Technology; only bombers aimed at it take levels off.
          <strong>Docked ships</strong> is the defense of every ship at home, times Armor
          Technology; miners and fleets out flying do not count. <strong>Support</strong> is every
          fleet stationed here from your other stations or allies, with its owner's research.
        </p>
        <p>
          If the attackers' total attack is higher, they win: your docked ships are lost and they
          take part of the resources your warehouse does not protect. Otherwise all attackers are
          lost, and you lose fewer ships the clearer your lead.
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

      <OwnSupport
        :station-id="stationId"
        :urgent="incomingAttacks.length > 0"
        @sent="onFleetChange"
      />

      <template v-if="hostedGarrisons.length > 0">
        <h3 class="ui-label mt-2">Support here</h3>
        <div
          v-for="garrison in hostedGarrisons"
          :key="garrison.id"
          class="flex items-center justify-between gap-3 rounded-lg border border-ui-line px-3 py-2.5"
        >
          <span>
            {{
              isOwnSupport(garrison)
                ? stationStore.stationName(garrison.homeStationId)
                : garrison.ownerName
            }}: {{ fleetSummary(garrison.fleet) }}, {{ statusText(garrison) }}
          </span>
          <button
            v-if="isOwnSupport(garrison) && garrison.status !== 'returning'"
            type="button"
            class="ui-btn"
            @click="recall(garrison)"
          >
            Recall
          </button>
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
            {{ fleetSummary(garrison.fleet) }} at {{ garrison.hostStationName
            }}{{ isOwnSupport(garrison) ? '' : ` (${garrison.hostName})` }},
            {{ statusText(garrison) }}
          </span>
          <button
            v-if="garrison.status !== 'returning'"
            type="button"
            class="ui-btn"
            @click="recall(garrison)"
          >
            Recall
          </button>
        </div>
      </template>

      <h3 class="ui-label mt-2">Upgrades</h3>
      <p v-if="loading" class="animate-pulse text-ui-muted">Loading defense…</p>
      <p v-if="wear" class="text-[13px] text-ui-amber">
        <span class="ui-num">{{ wear.damage }} / {{ wear.toughness }}</span> damage until the
        highest upgrade loses a level, heals by itself
      </p>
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
    <BuildSlots :station-id="stationId" @changed="load" />
  </div>
</template>
