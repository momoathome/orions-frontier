<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { TRAVEL_SPEED_FACTOR, warpCost } from '@orions-frontier/game-config';
import type { AttackForecast, VisibleStation } from '@orions-frontier/shared';
import { apiClient, apiErrorMessage } from '../../shared/api/api-client';
import { resourceName } from '../../shared/lib/resources';
import { WarpOption } from '../fleet/index.js';
import { useResearchStore } from '../research/index.js';
import { useStationStore } from '../station/index.js';
import { scoutingSummary } from './scouting.js';
import { useCombatStore } from './store.js';
import PanelShell from '../../shared/ui/PanelShell.vue';

const { origin, station, allied } = defineProps<{
  station: VisibleStation;
  origin: { id: string; x: number; y: number } | null;
  /** An alliance member's station: attacks are blocked, the same ships can defend it instead. */
  allied: boolean;
}>();

const emit = defineEmits<{ close: []; launched: [] }>();
const stationStore = useStationStore();
const combat = useCombatStore();

// Reports come newest first: the latest wave that brought something back from this target.
const lastScouting = computed(
  () =>
    combat.state.combats.find(
      (report) => report.defenderStationId === station.id && report.scouting !== null
    )?.scouting ?? null
);

const distance = computed(() =>
  origin ? Math.hypot(station.x - origin.x, station.y - origin.y) : null
);

const fighters = computed(() =>
  (origin ? (stationStore.state.details[origin.id]?.fleet?.spacecrafts ?? []) : []).filter(
    (entry) =>
      (entry.definition.role === 'fighter' || entry.definition.role === 'bomber') &&
      entry.amount > entry.lockedAmount
  )
);
const amounts = ref<Record<string, number>>({});
const fleet = computed(() =>
  Object.fromEntries(Object.entries(amounts.value).filter(([, amount]) => amount > 0))
);
const hasShips = computed(() => Object.keys(fleet.value).length > 0);
const research = useResearchStore();
const warp = ref(false);
const selected = computed(() =>
  fighters.value.filter((entry) => fleet.value[entry.definition.key])
);
// The fleet flies at its slowest ship; an attack prepays the way home, support stays open-ended.
const flightHours = computed(() => {
  const speed = Math.min(...selected.value.map((entry) => entry.definition.speed));
  return distance.value === null || !Number.isFinite(speed)
    ? null
    : distance.value / (speed * TRAVEL_SPEED_FACTOR * research.modifiers.speed);
});
const warpFuel = computed(() =>
  warpCost(
    distance.value ?? 0,
    selected.value.reduce(
      (sum, entry) => sum + (fleet.value[entry.definition.key] ?? 0) * entry.definition.crew,
      0
    ),
    allied ? 1 : 2
  )
);
const feedback = ref<string | null>(null);
const sending = ref(false);

// Separate sources: a fresh array would reset the amounts on every station data refresh.
watch([() => origin?.id, () => station.id], () => {
  amounts.value = {};
  feedback.value = null;
});

const forecast = ref<AttackForecast | null>(null);
const chanceLabel = { high: 'High', medium: 'Medium', low: 'Low' } as const;
const chanceClass = { high: 'text-ui-green', medium: 'text-ui-amber', low: 'text-ui-red' } as const;
let forecastTimer: ReturnType<typeof setTimeout> | undefined;
let forecastRequest = 0;
// The server predicts from what the scanner sees, outside it from the last combat report; typing
// in the amounts waits for a short pause.
watch(
  () => [origin?.id, station.id, fleet.value, lastScouting.value] as const,
  ([originId, targetId, selected, scouting]) => {
    clearTimeout(forecastTimer);
    const request = ++forecastRequest;
    forecast.value = null;
    if (
      !originId ||
      allied ||
      (!station.scanned && !scouting) ||
      Object.keys(selected).length === 0
    ) {
      return;
    }
    forecastTimer = setTimeout(async () => {
      try {
        const result = await apiClient.post<AttackForecast>(
          `/stations/${originId}/attacks/forecast`,
          { targetStationId: targetId, fleet: selected }
        );
        if (request === forecastRequest) forecast.value = result;
      } catch {
        // No forecast is shown; launching the attack reports the actual problem.
      }
    }, 300);
  }
);

const sendLabel = computed(() => {
  if (sending.value) return 'Sending…';
  return allied ? 'Send support' : 'Launch attack';
});

async function send() {
  if (!origin || !hasShips.value) return;
  sending.value = true;
  feedback.value = null;
  const support = allied;
  try {
    await apiClient.post(`/stations/${origin.id}/${support ? 'support' : 'attacks'}`, {
      targetStationId: station.id,
      fleet: fleet.value,
      warp: warp.value,
    });
    feedback.value = support ? 'Support fleet sent.' : 'Attack launched.';
    amounts.value = {};
    emit('launched');
  } catch (error) {
    feedback.value = apiErrorMessage(
      error,
      support ? 'Support could not be sent' : 'Attack could not be launched'
    );
  } finally {
    sending.value = false;
  }
}
</script>

<template>
  <PanelShell label="Target station" :title="station.name" @close="emit('close')">
    <div class="flex flex-1 flex-col gap-5 overflow-y-auto px-[18px] py-4">
      <dl class="grid grid-cols-3 gap-2 text-xs text-ui-muted">
        <div class="flex flex-col gap-0.5">
          <dt>Coordinates</dt>
          <dd class="ui-num text-sm text-ui-text">{{ station.x }} / {{ station.y }}</dd>
        </div>
        <div v-if="distance !== null" class="flex flex-col gap-0.5">
          <dt>Distance</dt>
          <dd class="ui-num text-sm text-ui-text">{{ distance.toFixed(0) }} u</dd>
        </div>
        <div v-if="station.integrity !== null" class="flex flex-col gap-0.5">
          <dt>Integrity</dt>
          <dd class="ui-num text-sm text-ui-text">
            {{ station.isOwn ? station.integrity : `≤ ${station.integrity}` }}%
          </dd>
        </div>
      </dl>

      <section class="flex flex-col gap-3">
        <h3 class="ui-label">{{ allied ? 'Support' : 'Attack' }}</h3>
        <p v-if="allied" class="text-xs text-ui-muted">
          Alliance member: your ships defend this station until you recall them. They count as yours
          and fight with your research.
        </p>
        <p v-else-if="lastScouting" class="text-xs text-ui-muted">
          Last report: {{ scoutingSummary(lastScouting) }}
        </p>
        <template v-if="fighters.length > 0">
          <label
            v-for="fighter in fighters"
            :key="fighter.definition.key"
            class="flex items-center justify-between gap-3"
          >
            <span class="flex flex-col">
              <span class="text-ui-bright">{{ fighter.definition.name }}</span>
              <span class="text-xs text-ui-muted">
                {{ fighter.definition.role }} ({{ fighter.amount - fighter.lockedAmount }} ready)
              </span>
            </span>
            <input
              v-model.number="amounts[fighter.definition.key]"
              type="number"
              min="0"
              :max="fighter.amount - fighter.lockedAmount"
              :aria-label="`${fighter.definition.name} to send`"
              class="ui-input ui-num w-24"
            />
          </label>
        </template>
        <p v-else class="text-ui-soft">
          No fighter or bomber is ready. Build them in the Shipyard (Fleet).
        </p>
        <p
          v-if="!allied && !station.scanned && !lastScouting && hasShips"
          class="text-sm text-ui-soft"
        >
          Win chance unknown: the station is outside your scanner, so the fleet flies blind.
          Survivors report what they saw.
        </p>
        <dl v-if="forecast" class="flex flex-col gap-1 text-sm" aria-live="polite">
          <div class="flex justify-between">
            <dt class="text-ui-soft">Win chance</dt>
            <dd :class="chanceClass[forecast.winChance]">{{ chanceLabel[forecast.winChance] }}</dd>
          </div>
          <div v-for="(range, key) in forecast.loot" :key="key" class="flex justify-between">
            <dt class="text-ui-soft">Expected {{ resourceName(key) }}</dt>
            <dd class="ui-num text-ui-bright">
              {{ range.min.toLocaleString('en-US') }}–{{ range.max.toLocaleString('en-US') }}
            </dd>
          </div>
          <p v-if="forecast.basis === 'last_report'" class="text-xs text-ui-muted">
            Outside your scanner: estimated from the last report. The target may have built up
            since, and its stock is unseen.
          </p>
          <p v-else class="text-xs text-ui-muted">
            Estimated from the scanned station defense; docked ships and research stay unseen.
          </p>
        </dl>
        <WarpOption
          v-if="origin && hasShips"
          v-model="warp"
          :flight-hours="flightHours"
          :cost="warpFuel"
          :station-id="origin.id"
          :round-trip="!allied"
        />
        <p v-if="feedback" class="text-ui-soft">{{ feedback }}</p>
      </section>
    </div>

    <div v-if="fighters.length > 0" class="border-t border-ui-line px-[18px] py-4">
      <button
        type="button"
        :disabled="sending || !hasShips"
        :class="['ui-btn w-full', allied ? 'ui-btn-primary' : 'ui-btn-danger']"
        @click="send"
      >
        {{ sendLabel }}
      </button>
    </div>
  </PanelShell>
</template>
