<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { TRAVEL_SPEED_FACTOR, WARP, warpCost } from '@orions-frontier/game-config';
import type {
  AttackForecast,
  CombatScouting,
  StationSpacecraftWithDefinition,
  VisibleStation,
} from '@orions-frontier/shared';
import { apiClient, apiErrorMessage } from '../../shared/api/api-client';
import { formatClock, formatDuration } from '../../shared/lib/format';
import { live } from '../../shared/lib/live';
import { resourceName } from '../../shared/lib/resources';
import UiModal from '../../shared/ui/UiModal.vue';
import { hideBrokenImage, ShipAmountRow, WarpOption } from '../fleet/index.js';
import { useResearchStore } from '../research/index.js';
import { scoutingSummary } from './scouting.js';

/** Picks the fleet for an attack, or for support when the station is an alliance member's. */
const { station, origin, distance, fighters, allied, lastScouting, pact } = defineProps<{
  station: VisibleStation;
  origin: { id: string };
  distance: number;
  /** Fighters and bombers of the origin with at least one ready. */
  fighters: StationSpacecraftWithDefinition[];
  allied: boolean;
  lastScouting: CombatScouting | null;
  /** Label of a pact or NAP with the owner's alliance; attacking stays allowed. */
  pact: string | null;
}>();
const emit = defineEmits<{ close: []; launched: [] }>();
const research = useResearchStore();

const amounts = ref<Record<string, number>>({});
const ready = (entry: StationSpacecraftWithDefinition) => entry.amount - entry.lockedAmount;
const amountOf = (entry: StationSpacecraftWithDefinition) =>
  amounts.value[entry.definition.key] ?? 0;
const setAmount = (entry: StationSpacecraftWithDefinition, amount: number) =>
  (amounts.value[entry.definition.key] = Math.max(0, Math.floor(amount || 0)));
// Never go past the ready count, also when ships leave while the modal is open.
watch(
  [amounts, () => fighters],
  () => {
    for (const entry of fighters) {
      if (amountOf(entry) > ready(entry)) setAmount(entry, ready(entry));
    }
  },
  { deep: true }
);
const fleet = computed(() =>
  Object.fromEntries(
    fighters
      .filter((entry) => amountOf(entry) > 0)
      .map((entry) => [entry.definition.key, amountOf(entry)])
  )
);
const shipCount = computed(() =>
  Object.values(fleet.value).reduce((sum, amount) => sum + amount, 0)
);
const hasShips = computed(() => shipCount.value > 0);
const warp = ref(false);
const selected = computed(() => fighters.filter((entry) => fleet.value[entry.definition.key]));
// The fleet flies at its slowest ship; an attack prepays the way home, support stays open-ended.
const flightHours = computed(() => {
  const speed = Math.min(...selected.value.map((entry) => entry.definition.speed));
  return !Number.isFinite(speed)
    ? null
    : distance / (speed * TRAVEL_SPEED_FACTOR * research.modifiers.speed);
});
const formatStat = (value: number) =>
  value.toLocaleString('en-US', { maximumFractionDigits: value < 100 ? 1 : 0 });
/** Ship values with the account's research, as the server fights, flies and loots */
const shipStats = ({ definition }: StationSpacecraftWithDefinition) => ({
  Attack: definition.attack * research.modifiers.attack,
  Defense: definition.defense * research.modifiers.shipDefense,
  Speed: definition.speed * research.modifiers.speed,
  Cargo: definition.cargo * research.modifiers.cargo,
});

/** Defense does not count in an attack. */
const statLabels = computed(() =>
  allied
    ? (['Attack', 'Defense', 'Speed', 'Cargo'] as const)
    : (['Attack', 'Speed', 'Cargo'] as const)
);
const statsOf = (entry: StationSpacecraftWithDefinition) =>
  statLabels.value.map((label) => ({ label, value: formatStat(shipStats(entry)[label]) }));
const mainStat = computed(() => (allied ? 'Defense' : 'Attack'));
/** Sums over the chosen ships; the fleet flies at the speed of its slowest one. */
const fleetStats = computed(() => {
  const total = { Attack: 0, Defense: 0, Speed: 0, Cargo: 0 };
  for (const entry of selected.value) {
    const ship = shipStats(entry);
    total.Attack += ship.Attack * amountOf(entry);
    total.Defense += ship.Defense * amountOf(entry);
    total.Cargo += ship.Cargo * amountOf(entry);
    total.Speed = total.Speed === 0 ? ship.Speed : Math.min(total.Speed, ship.Speed);
  }
  return { ...total, Cargo: Math.floor(total.Cargo) };
});
/** One way at the chosen speed. */
const oneWayHours = computed(() => (flightHours.value ?? 0) / (warp.value ? WARP.SPEED : 1));
/** Local time after `hours`; moves with the game clock. */
const clockAfter = (hours: number) =>
  hasShips.value ? formatClock(live.now + hours * 3_600_000, live.now) : '—';
const warpFuel = computed(() =>
  warpCost(
    distance,
    selected.value.reduce(
      (sum, entry) => sum + (fleet.value[entry.definition.key] ?? 0) * entry.definition.crew,
      0
    ),
    allied ? 1 : 2
  )
);
const error = ref<string | null>(null);
const sending = ref(false);

const forecast = ref<AttackForecast | null>(null);
const forecastLoading = ref(false);
const chanceLabel = { high: 'High', medium: 'Medium', low: 'Low' } as const;
const chanceClass = { high: 'text-ui-green', medium: 'text-ui-amber', low: 'text-ui-red' } as const;
const chanceBox = {
  high: 'border-ui-green/35 bg-ui-green/10',
  medium: 'border-ui-amber/35 bg-ui-amber/10',
  low: 'border-ui-red/35 bg-ui-red/10',
} as const;
const chanceSteps = { high: 3, medium: 2, low: 1 } as const;
let forecastTimer: ReturnType<typeof setTimeout> | undefined;
let forecastRequest = 0;
// The server predicts from what the scanner sees, outside it from the last combat report; typing
// in the amounts waits for a short pause.
watch(
  () => [origin.id, station.id, fleet.value, lastScouting] as const,
  ([originId, targetId, selected, scouting]) => {
    clearTimeout(forecastTimer);
    const request = ++forecastRequest;
    if (allied || (!station.scanned && !scouting) || Object.keys(selected).length === 0) {
      forecast.value = null;
      forecastLoading.value = false;
      return;
    }
    // Keep the last forecast on screen while the next one loads, so the modal keeps its size.
    forecastLoading.value = true;
    forecastTimer = setTimeout(async () => {
      try {
        const result = await apiClient.post<AttackForecast>(
          `/stations/${originId}/attacks/forecast`,
          { targetStationId: targetId, fleet: selected }
        );
        if (request === forecastRequest) forecast.value = result;
      } catch {
        // No forecast is shown; launching the attack reports the actual problem.
        if (request === forecastRequest) forecast.value = null;
      } finally {
        if (request === forecastRequest) forecastLoading.value = false;
      }
    }, 300);
  }
);

const winChance = computed(() => {
  if (forecast.value) return chanceLabel[forecast.value.winChance];
  return hasShips.value && !forecastLoading.value ? 'Unknown' : '—';
});
const expectedLoot = computed(() => {
  if (!forecast.value) return '—';
  // Only the scanner sees the target's stock.
  return forecast.value.basis === 'last_report' ? 'Unknown' : 'None';
});

const sendLabel = computed(() => {
  if (sending.value) return 'Sending…';
  if (!hasShips.value) return allied ? 'Send support' : 'Launch attack';
  const ships = `${shipCount.value} ship${shipCount.value === 1 ? '' : 's'}`;
  return allied ? `Send ${ships}` : `Attack with ${ships}`;
});

async function send() {
  if (!hasShips.value) return;
  sending.value = true;
  error.value = null;
  try {
    await apiClient.post(`/stations/${origin.id}/${allied ? 'support' : 'attacks'}`, {
      targetStationId: station.id,
      fleet: fleet.value,
      warp: warp.value,
    });
    emit('launched');
  } catch (cause) {
    error.value = apiErrorMessage(
      cause,
      allied ? 'Support could not be sent' : 'Attack could not be launched'
    );
  } finally {
    sending.value = false;
  }
}
</script>

<template>
  <UiModal
    :title="allied ? `Support ${station.name}` : `Attack ${station.name}`"
    xwide
    @close="emit('close')"
  >
    <div class="grid gap-5 md:grid-cols-[minmax(0,1fr)_300px]">
      <section class="flex min-w-0 flex-col gap-3">
        <h3 class="ui-label">Your fleet</h3>
        <p v-if="fighters.length === 0" class="text-ui-soft">No fighter or bomber is ready.</p>
        <ShipAmountRow
          v-for="entry in fighters"
          :key="entry.definition.key"
          :model-value="amountOf(entry)"
          :ship-key="entry.definition.key"
          :name="entry.definition.name"
          :role="entry.definition.role"
          :image="entry.definition.image"
          :available="ready(entry)"
          :note="`${ready(entry)} ready`"
          :stats="statsOf(entry)"
          verb="send"
          @update:model-value="setAmount(entry, $event)"
        />

        <section class="ui-card gap-2">
          <h3 class="ui-label">Fleet total</h3>
          <dl class="flex flex-wrap items-end gap-x-7 gap-y-2">
            <div v-for="label in statLabels" :key="label">
              <dt class="text-xs text-ui-muted">{{ label }}</dt>
              <dd
                class="ui-num"
                :class="label === mainStat ? 'text-2xl text-rose-300' : 'text-lg text-ui-bright'"
              >
                {{ hasShips ? formatStat(fleetStats[label]) : '—' }}
              </dd>
            </div>
          </dl>
          <p class="text-xs text-ui-muted">Research included; speed is the slowest ship's.</p>
        </section>
      </section>

      <aside class="flex min-w-0 flex-col gap-3 self-start md:sticky md:top-0">
        <div class="flex items-center gap-3">
          <img
            src="/assets/map/station.webp"
            alt=""
            class="h-20 w-20 shrink-0 object-contain"
            @error="hideBrokenImage"
          />
          <div class="flex min-w-0 flex-col">
            <span class="text-base font-semibold break-words text-ui-bright">{{
              station.name
            }}</span>
            <span class="text-xs break-words text-ui-muted">
              <template v-if="station.allianceTag">[{{ station.allianceTag }}] </template
              >{{ station.ownerName }} · {{ station.ownerType === 'bot' ? 'Bot' : 'Player' }}
            </span>
            <span v-if="station.integrity !== null" class="text-xs text-ui-muted">
              Integrity <span class="ui-num">≤ {{ station.integrity }}</span>
            </span>
          </div>
        </div>
        <p v-if="pact" class="text-ui-amber">
          {{ pact }} with this alliance: an attack breaks your word, but no rule stops it.
        </p>
        <dl class="grid gap-2" :class="allied ? 'grid-cols-2' : 'grid-cols-3'">
          <div>
            <dt class="text-xs text-ui-muted">Flight</dt>
            <dd class="ui-num text-ui-bright">{{ formatDuration(oneWayHours) }}</dd>
          </div>
          <div>
            <dt class="text-xs text-ui-muted">Arrival</dt>
            <dd class="ui-num text-ui-bright">{{ clockAfter(oneWayHours) }}</dd>
          </div>
          <div v-if="!allied">
            <dt class="text-xs text-ui-muted">Back home</dt>
            <dd class="ui-num text-ui-bright">{{ clockAfter(2 * oneWayHours) }}</dd>
          </div>
        </dl>

        <WarpOption
          v-if="hasShips"
          v-model="warp"
          :flight-hours="flightHours"
          :cost="warpFuel"
          :station-id="origin.id"
          :round-trip="!allied"
        />

        <template v-if="!allied">
          <section
            class="ui-card transition-opacity"
            :class="[forecast && chanceBox[forecast.winChance], { 'opacity-60': forecastLoading }]"
          >
            <div class="flex items-end gap-4" aria-live="polite">
              <div>
                <h3 class="text-xs text-ui-muted">Win chance</h3>
                <p
                  class="text-2xl leading-tight font-semibold"
                  :class="forecast ? chanceClass[forecast.winChance] : 'text-ui-bright'"
                >
                  {{ winChance }}
                </p>
              </div>
              <div
                class="mb-2 grid flex-1 grid-cols-3 gap-1"
                :class="forecast && chanceClass[forecast.winChance]"
                aria-hidden="true"
              >
                <span
                  v-for="step in 3"
                  :key="step"
                  class="h-2 rounded-full"
                  :class="
                    forecast && step <= chanceSteps[forecast.winChance]
                      ? 'bg-current'
                      : 'bg-ui-line'
                  "
                />
              </div>
            </div>
            <p v-if="!station.scanned && !lastScouting" class="text-xs text-ui-muted">
              Win chance unknown: the station is outside your scanner, so the fleet flies blind.
              Survivors report what they saw.
            </p>
            <p v-else-if="station.scanned" class="text-xs text-ui-muted">
              Estimated from the scanned station defense; docked ships and research stay unseen.
            </p>
            <p v-else class="text-xs text-ui-muted">
              Outside your scanner: estimated from the last report. The target may have built up
              since, and its stock is unseen.
            </p>
            <p v-if="lastScouting" class="text-xs text-ui-muted">
              Last report: {{ scoutingSummary(lastScouting) }}
            </p>
          </section>

          <section
            class="ui-card gap-2 transition-opacity"
            :class="{ 'opacity-60': forecastLoading }"
            aria-live="polite"
          >
            <h3 class="ui-label">Expected loot</h3>
            <ul
              v-if="forecast && Object.keys(forecast.loot).length > 0"
              class="flex flex-col gap-1"
            >
              <li
                v-for="(range, key) in forecast.loot"
                :key="key"
                class="flex items-center gap-2 text-ui-soft"
              >
                <img
                  :src="`/assets/resources/${key}.png`"
                  alt=""
                  class="h-5 w-5 shrink-0 object-contain"
                  @error="hideBrokenImage"
                />
                {{ resourceName(key) }}
                <span class="ui-num ml-auto text-ui-bright">
                  {{ range.min.toLocaleString('en-US') }}–{{ range.max.toLocaleString('en-US') }}
                </span>
              </li>
            </ul>
            <p v-else class="text-base text-ui-bright">{{ expectedLoot }}</p>
          </section>
        </template>
      </aside>
    </div>

    <template #footer>
      <p v-if="error" class="ui-error mr-auto" role="alert">{{ error }}</p>
      <button type="button" class="ui-btn" @click="emit('close')">Cancel</button>
      <button
        type="button"
        :disabled="sending || !hasShips"
        :class="['ui-btn', allied ? 'ui-btn-primary' : 'ui-btn-danger']"
        @click="send"
      >
        {{ sendLabel }}
      </button>
    </template>
  </UiModal>
</template>
