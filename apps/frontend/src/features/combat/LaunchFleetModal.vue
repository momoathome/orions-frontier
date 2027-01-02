<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { TRAVEL_SPEED_FACTOR, WARP, warpCost } from '@orions-frontier/game-config';
import { bombTargets } from '@orions-frontier/shared';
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
import {
  FleetPlan,
  hideBrokenImage,
  planWindow,
  ShipPickCard,
  WarpOption,
} from '../fleet/index.js';
import { useResearchStore } from '../research/index.js';
import { useStationStore } from '../station/index.js';
import {
  bombTargetEffect,
  bombTargetName,
  coreProtectionText,
  rangeText,
  useBombTarget,
} from './bomb-target.js';
import { useCombatStore } from './store.js';
import ScoutedShips from './ScoutedShips.vue';

/** Picks the fleet for an attack, or for support when the station is an own or an alliance member's. */
const { station, origin, distance, fighters, allied, lastScouting, pact } = defineProps<{
  station: Pick<
    VisibleStation,
    | 'id'
    | 'name'
    | 'allianceTag'
    | 'ownerName'
    | 'ownerType'
    | 'isOwn'
    | 'scanned'
    | 'integrity'
    | 'coreProtected'
  >;
  origin: { id: string };
  distance: number;
  /** Fighters and bombers of the origin with at least one ready. */
  fighters: StationSpacecraftWithDefinition[];
  /** Support instead of an attack. */
  allied: boolean;
  lastScouting: CombatScouting | null;
  /** Label of a pact or NAP with the owner's alliance; attacking stays allowed. */
  pact: string | null;
}>();
const emit = defineEmits<{ close: []; launched: [] }>();
const research = useResearchStore();
const stationStore = useStationStore();
const combat = useCombatStore();

const amounts = ref<Record<string, number>>({});
const ready = (entry: StationSpacecraftWithDefinition) => entry.amount - entry.lockedAmount;
const amountOf = (entry: StationSpacecraftWithDefinition) =>
  amounts.value[entry.definition.key] ?? 0;
const setAmount = (entry: StationSpacecraftWithDefinition, amount: number) =>
  (amounts.value[entry.definition.key] = Math.max(0, Math.floor(amount || 0)));
const selectAll = () => {
  for (const entry of fighters) setAmount(entry, ready(entry));
};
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
const { bombTarget, hasBombers, aim } = useBombTarget(() => (allied ? {} : fleet.value));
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
const mainStatClass = computed(() => ['text-[26px]', allied ? 'text-ui-cyan' : 'text-rose-300']);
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
/** Support that lands after the next known attack on the station: how much too late, in hours. */
const lateHours = computed(() => {
  if (!allied || !hasShips.value) return null;
  const attacks = combat.state.combats
    .filter((report) => report.defenderStationId === station.id && report.status === 'traveling')
    .map((report) => Date.parse(report.arrivesAt));
  if (attacks.length === 0) return null;
  const late = live.now + oneWayHours.value * 3_600_000 - Math.min(...attacks);
  return late > 0 ? late / 3_600_000 : null;
});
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
  () => [origin.id, station.id, fleet.value, lastScouting, aim.value] as const,
  ([originId, targetId, selected, scouting, aimed]) => {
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
          { targetStationId: targetId, fleet: selected, ...aimed }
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
const chanceBasis = computed(() => {
  if (station.scanned) {
    return 'Estimated from the scanned station defense; docked ships and research stay unseen.';
  }
  return lastScouting
    ? 'From your last report. The target may have built up since.'
    : 'The station is outside your scanner, so the fleet flies blind. Survivors report what they saw.';
});
const expectedLoot = computed(() => {
  // Only the scanner sees the target's stock.
  if (!station.scanned) return 'Unknown, the station is outside your scanner.';
  if (!hasShips.value) return 'Pick ships to see what they bring home.';
  return forecast.value ? 'None' : '—';
});

const DESTROYS = { no: 'No', possible: 'Possible', certain: 'Yes' } as const;

/** What the surviving bombers do; only the scanner sees the tiers this is estimated from. */
const siegeLines = computed(() => {
  const siege = forecast.value?.siege;
  if (!siege) return [];
  const { levelsLost, bombersPerLevel, destroysStation } = siege;
  return [
    {
      label: 'Levels lost',
      value: bombersPerLevel ? rangeText(levelsLost) : 'None left to lose',
    },
    ...(bombersPerLevel
      ? [{ label: 'Bombers for the first level', value: rangeText(bombersPerLevel) }]
      : []),
    ...(bombTarget.value === 'core' && station.coreProtected === false
      ? [{ label: 'Destroys the station', value: DESTROYS[destroysStation] }]
      : []),
  ];
});
const coreNote = computed(() => {
  if (station.coreProtected) return 'the integrity is 50% or more, so it stops at level 1.';
  const reason =
    station.integrity === 100 ? 'no building ever was above level 1' : 'the integrity is below 50%';
  return `${reason}, so a strong enough hit destroys the station.`;
});
const siegeNote = computed(() => {
  if (!station.scanned) return 'The station is outside your scanner, so the result is unknown.';
  if (forecast.value && !forecast.value.siege) return 'Only bombers that survive a won battle hit.';
  return 'If the attack wins. Earlier damage and a stronger defense than scanned are not included.';
});

const title = computed(() => {
  if (!allied) return `Attack ${station.name}`;
  return station.isOwn ? `Call ships to ${station.name}` : `Support ${station.name}`;
});
const sendLabel = computed(() => {
  if (sending.value) return 'Sending…';
  if (!hasShips.value) {
    if (!allied) return 'Launch attack';
    return station.isOwn ? 'Call in ships' : 'Send support';
  }
  const ships = `${shipCount.value} ship${shipCount.value === 1 ? '' : 's'}`;
  if (!allied) return `Attack with ${ships}`;
  return station.isOwn ? `Call in ${ships}` : `Send ${ships}`;
});

async function send() {
  if (!hasShips.value) return;
  sending.value = true;
  error.value = null;
  try {
    await apiClient.post(`/stations/${origin.id}/${allied ? 'support' : 'attacks'}`, {
      targetStationId: station.id,
      fleet: fleet.value,
      ...aim.value,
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
    :title="title"
    v-bind="planWindow(fighters.length)"
    flush
    :dirty="hasShips"
    @close="emit('close')"
  >
    <template #subtitle>
      <p class="text-[13px] text-ui-muted">from {{ stationStore.stationName(origin.id) }}</p>
    </template>

    <p v-if="fighters.length === 0" class="px-5 py-4 text-ui-soft">
      No fighter or bomber is ready.
    </p>
    <FleetPlan
      v-else
      label="Your fleet"
      :types="fighters.length"
      :picked="hasShips"
      @all="selectAll"
      @clear="amounts = {}"
    >
      <ShipPickCard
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

      <template #aside>
        <div class="flex items-center gap-3">
          <img
            src="/assets/map/station.webp"
            alt=""
            class="h-12 w-12 shrink-0 object-contain low:h-11 low:w-11"
            @error="hideBrokenImage"
          />
          <div class="flex min-w-0 flex-col">
            <span class="text-base font-semibold break-words text-ui-bright">{{
              station.name
            }}</span>
            <span class="text-[13px] break-words text-ui-muted">
              <template v-if="station.allianceTag">[{{ station.allianceTag }}] </template
              >{{ station.ownerName }}
              <template v-if="!station.isOwn">
                · {{ station.ownerType === 'bot' ? 'Bot' : 'Player' }}
              </template>
              <template v-if="station.integrity !== null">
                · Integrity
                <span class="ui-num">{{ station.isOwn ? '' : '≤ ' }}{{ station.integrity }}%</span>
              </template>
            </span>
          </div>
        </div>
        <p v-if="pact" class="text-ui-amber">
          {{ pact }} with this alliance: an attack breaks your word, but no rule stops it.
        </p>
        <dl class="grid grid-cols-3 gap-2">
          <div>
            <dt class="text-xs text-ui-muted">Flight</dt>
            <dd class="ui-num text-base text-ui-bright">
              {{ hasShips ? formatDuration(oneWayHours) : '—' }}
            </dd>
          </div>
          <div>
            <dt class="text-xs text-ui-muted">Arrival</dt>
            <dd class="ui-num text-base text-ui-bright">{{ clockAfter(oneWayHours) }}</dd>
          </div>
          <div v-if="!allied">
            <dt class="text-xs text-ui-muted">Back home</dt>
            <dd class="ui-num text-base text-ui-bright">{{ clockAfter(2 * oneWayHours) }}</dd>
          </div>
        </dl>
        <p v-if="lateHours !== null" class="text-ui-amber" role="status">
          Too late for the next attack: it lands {{ formatDuration(lateHours) }} before this fleet.
        </p>

        <template v-if="!allied">
          <section
            data-verdict
            class="ui-card transition low:gap-1.5 low:py-2.5"
            :class="[forecast && chanceBox[forecast.winChance], { 'opacity-60': forecastLoading }]"
          >
            <div aria-live="polite">
              <h3 class="font-semibold text-ui-soft">Win chance</h3>
              <div class="flex items-center gap-3.5">
                <p
                  class="text-[26px] leading-tight font-semibold"
                  :class="forecast ? chanceClass[forecast.winChance] : 'text-ui-bright'"
                >
                  {{ winChance }}
                </p>
                <div
                  class="grid flex-1 grid-cols-3 gap-1"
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
                        : 'bg-ui-line-strong'
                    "
                  />
                </div>
              </div>
            </div>
            <p class="text-[13px] text-ui-muted">{{ chanceBasis }}</p>
            <ScoutedShips v-if="lastScouting" :scouting="lastScouting" />
          </section>

          <section v-if="hasBombers" class="flex flex-col gap-1.5" data-bomb-target>
            <label class="flex items-center justify-between gap-3">
              <span class="font-semibold text-ui-soft">Bomber target</span>
              <select v-model="bombTarget" class="ui-input w-44">
                <option v-for="target in bombTargets" :key="target" :value="target">
                  {{ bombTargetName(target) }}
                </option>
              </select>
            </label>
            <p class="text-[13px] text-ui-soft">
              {{ bombTargetEffect(bombTarget) }}
            </p>
            <p
              v-if="bombTarget === 'core' && station.coreProtected !== null"
              class="text-[13px]"
              :class="station.coreProtected ? 'text-ui-soft' : 'text-ui-amber'"
              data-core-protection
            >
              <span class="font-semibold">{{ coreProtectionText(station.coreProtected) }}:</span>
              {{ coreNote }}
            </p>
            <div
              class="flex flex-col gap-1 transition-opacity"
              :class="{ 'opacity-60': forecastLoading }"
              aria-live="polite"
            >
              <dl v-if="siegeLines.length > 0" class="flex flex-col gap-1">
                <div
                  v-for="line in siegeLines"
                  :key="line.label"
                  class="flex justify-between gap-3"
                >
                  <dt class="text-ui-soft">{{ line.label }}</dt>
                  <dd class="ui-num text-ui-bright">{{ line.value }}</dd>
                </div>
              </dl>
              <p class="text-[13px] text-ui-muted">{{ siegeNote }}</p>
            </div>
          </section>

          <section
            class="flex flex-col gap-1.5 transition-opacity"
            :class="{ 'opacity-60': forecastLoading }"
            aria-live="polite"
          >
            <h3 class="font-semibold text-ui-soft">Expected loot</h3>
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
            <p v-else class="text-[13px] text-ui-muted">{{ expectedLoot }}</p>
          </section>
        </template>

        <WarpOption
          v-if="hasShips"
          v-model="warp"
          :flight-hours="flightHours"
          :cost="warpFuel"
          :station-id="origin.id"
        />
      </template>
    </FleetPlan>

    <template #footer>
      <div v-if="fighters.length > 0" role="group" aria-label="Fleet total" class="mr-auto">
        <dl class="flex items-end gap-x-6">
          <div v-for="label in statLabels" :key="label" :class="{ '-order-1': label === mainStat }">
            <dt class="text-xs text-ui-muted">{{ label }}</dt>
            <dd
              class="ui-num leading-tight"
              :class="label === mainStat ? mainStatClass : 'text-lg text-ui-bright'"
              :title="
                label === 'Speed' ? 'The fleet flies at the speed of its slowest ship' : undefined
              "
            >
              {{ hasShips ? formatStat(fleetStats[label]) : '—' }}
            </dd>
          </div>
        </dl>
      </div>
      <p v-if="error" class="ui-error" role="alert">{{ error }}</p>
      <button type="button" class="ui-btn" @click="emit('close')">Cancel</button>
      <button
        type="button"
        :disabled="sending || !hasShips"
        class="ui-btn h-11 px-5"
        :class="allied ? 'ui-btn-primary' : 'ui-btn-attack'"
        @click="send"
      >
        {{ sendLabel }}
      </button>
    </template>
  </UiModal>
</template>
