<script setup lang="ts">
import { ref, computed, onMounted, watch } from 'vue';
import { apiClient, apiErrorMessage } from '../../shared/api/api-client';
import { formatDuration, formatRate } from '../../shared/lib/format';
import { resourceName } from '../../shared/lib/resources';
import UiModal from '../../shared/ui/UiModal.vue';
import {
  canMineAsteroid,
  MASSIVE_ASTEROID_MINERS,
  requireSpacecraft,
  resources,
  WARP,
  warpCost,
} from '@orions-frontier/game-config';
import type {
  AsteroidKind,
  AsteroidSize,
  AsteroidVein,
  MiningPreview,
  StationSpacecraftWithDefinition,
} from '@orions-frontier/shared';
import { FleetPlan, planWindow, ShipPickCard, WarpOption } from '../fleet/index.js';
import { useResearchStore } from '../research/index.js';
import { useStationStore } from '../station/index.js';
import { joinedDepletionHours, yieldPerVein } from './miner-groups';

const {
  title,
  asteroidId,
  asteroidSize,
  asteroidKind,
  stationId,
  veins,
  currentExtractionPerHour,
  currentYieldPerHour,
} = defineProps<{
  title: string;
  asteroidId: string;
  asteroidSize: AsteroidSize;
  asteroidKind: AsteroidKind;
  stationId: string;
  /** What is left per resource; null while it is unknown outside the scanner. */
  veins: readonly AsteroidVein[] | null;
  /** What the miners already there take per hour, other players' included. */
  currentExtractionPerHour: number;
  /** What the player's own of them deliver per hour with research, as the panel's Yield shows it. */
  currentYieldPerHour: number;
}>();

const emit = defineEmits<{ close: []; done: []; changed: [] }>();

const largeMinerNames = MASSIVE_ASTEROID_MINERS.map((key) => requireSpacecraft(key).name).join(
  ', '
);
const crew = computed(() => (asteroidKind === 'asteroid' ? 'miner' : 'salvager'));

const stationStore = useStationStore();
const research = useResearchStore();
/** Idle miners of the station that can work this asteroid; null until the fleet has loaded. */
const miners = computed(() => {
  const fleet = stationStore.state.details[stationId]?.fleet;
  return fleet
    ? fleet.spacecrafts.filter(
        (s) =>
          s.amount - s.lockedAmount > 0 &&
          canMineAsteroid(s.definition.key, asteroidSize, asteroidKind)
      )
    : null;
});
const emptyTitle = computed(() => {
  if (asteroidKind !== 'asteroid') return 'No idle salvagers at this station';
  return asteroidSize === 'massive'
    ? 'No idle large miners at this station'
    : 'No idle miners at this station';
});

const idle = (ship: StationSpacecraftWithDefinition) => ship.amount - ship.lockedAmount;
const amounts = ref<Record<string, number>>({});
const amountOf = (ship: StationSpacecraftWithDefinition) => amounts.value[ship.definition.key] ?? 0;
const formatNumber = (value: number) =>
  new Intl.NumberFormat('en-US', { maximumFractionDigits: 1 }).format(value);
/** Ship values with the account's research, as the server mines and flies. */
const statsOf = ({ definition }: StationSpacecraftWithDefinition) => [
  { label: 'Cargo', value: formatNumber(definition.cargo * research.modifiers.cargo) },
  { label: 'Speed', value: formatNumber(definition.speed * research.modifiers.speed) },
  { label: 'Mining', value: formatNumber(definition.miningRate * research.modifiers.miningRate) },
];

// Fresh idle counts for the modal; start with one of the first type so the forecast shows at once.
onMounted(() => void stationStore.refreshStation(stationId));
watch(
  miners,
  (list) => {
    if (!list) return;
    const first = list[0];
    if (first && Object.keys(amounts.value).length === 0) amounts.value[first.definition.key] = 1;
    // Never go past the idle count, also when ships leave while the modal is open.
    for (const ship of list) {
      if (amountOf(ship) > idle(ship)) amounts.value[ship.definition.key] = idle(ship);
    }
  },
  { immediate: true }
);

// The preselected miner is no input worth protecting.
const edited = ref(false);
const pick = (ship: StationSpacecraftWithDefinition, amount: number) => {
  amounts.value[ship.definition.key] = amount;
  edited.value = true;
};
const selectAll = () => {
  for (const ship of miners.value ?? []) pick(ship, idle(ship));
};
const clear = () => {
  for (const ship of miners.value ?? []) pick(ship, 0);
};

const selected = computed(() => (miners.value ?? []).filter((ship) => amountOf(ship) > 0));
const total = computed(() => selected.value.reduce((sum, ship) => sum + amountOf(ship), 0));

const warp = ref(false);
const previews = ref<{ ship: StationSpacecraftWithDefinition; preview: MiningPreview }[]>([]);
// Whether the shown forecast is the warped one; the warp option needs the normal flight time.
const previewWarp = ref(false);
const previewLoading = ref(false);
const previewError = ref<string | null>(null);

let previewRequest = 0;
watch(
  [() => selected.value.map((ship) => `${ship.definition.key}:${amountOf(ship)}`).join(), warp],
  async ([, withWarp]) => {
    const requestId = ++previewRequest;
    previewError.value = null;
    const ships = selected.value;
    // Keep the last forecast on screen while the next one loads, so the modal keeps its size.
    if (ships.length === 0) {
      previews.value = [];
      previewLoading.value = false;
      return;
    }
    previewLoading.value = true;
    try {
      // One forecast per ship type; each type flies its own cycle.
      const results = await Promise.all(
        ships.map(async (ship) => ({
          ship,
          preview: await apiClient.get<MiningPreview>(`/asteroids/${asteroidId}/mining-preview`, {
            params: {
              stationId,
              spacecraftKey: ship.definition.key,
              minerCount: amountOf(ship),
              warp: withWarp,
            },
          }),
        }))
      );
      if (requestId === previewRequest) {
        previews.value = results;
        previewWarp.value = withWarp;
      }
    } catch (error) {
      if (requestId === previewRequest) {
        previewError.value = apiErrorMessage(error, 'Preview unavailable');
      }
    } finally {
      if (requestId === previewRequest) previewLoading.value = false;
    }
  },
  { flush: 'post', immediate: true }
);

const unwarped = (preview: MiningPreview) =>
  preview.oneWayTravelHours * (previewWarp.value ? WARP.SPEED : 1);
/** Times of the slowest type, deliveries of all, and when the asteroid empties with everyone on it. */
const forecast = computed(() => {
  const list = previews.value;
  const slowest = list.reduce<MiningPreview | null>(
    (max, { preview }) => (max && max.roundTripHours >= preview.roundTripHours ? max : preview),
    null
  );
  if (!slowest) return null;
  const remaining = slowest.remainingAmount;
  const hours = list.flatMap(({ preview }) =>
    preview.estimatedDepletionHours === null ? [] : [preview.estimatedDepletionHours]
  );
  // Alone, the new types together empty it at the sum of their rates.
  const ownHours =
    remaining === null || hours.length < list.length
      ? null
      : 1 / hours.reduce((sum, h) => sum + 1 / h, 0);
  const delivery = list.reduce((sum, { preview }) => sum + preview.totalDeliveryPerHour, 0);
  return {
    slowest,
    delivery,
    total: currentYieldPerHour + delivery,
    currentDepletion:
      remaining === null || currentExtractionPerHour <= 0
        ? null
        : remaining / currentExtractionPerHour,
    depletion:
      remaining === null || ownHours === null
        ? null
        : joinedDepletionHours(remaining, ownHours, currentExtractionPerHour),
  };
});
/** The yield per resource, before and after these ships join. */
const resourceYields = computed(() => {
  const left = veins?.filter((vein) => vein.remainingAmount > 0) ?? [];
  const after = forecast.value && yieldPerVein(left, forecast.value.total);
  return yieldPerVein(left, currentYieldPerHour).map(({ vein, perHour }, index) => ({
    key: vein.resourceKey,
    before: perHour,
    after: after?.[index]?.perHour ?? null,
  }));
});
const phases = computed(() => {
  const slowest = forecast.value?.slowest;
  return slowest
    ? [
        { label: 'Flight', hours: slowest.oneWayTravelHours },
        { label: 'Mining', hours: slowest.miningHours },
        { label: 'Round trip', hours: slowest.roundTripHours },
      ]
    : [];
});
const normalFlightHours = computed(() =>
  forecast.value ? unwarped(forecast.value.slowest) : null
);
// Every cycle prepays both legs for the whole group.
const fuelOf = (ship: StationSpacecraftWithDefinition, distance: number) =>
  warpCost(distance, ship.definition.crew * amountOf(ship), 2);
const warpFuel = computed(() => {
  const distance = previews.value[0]?.preview.distance ?? 0;
  return selected.value.reduce((sum, ship) => sum + fuelOf(ship, distance), 0);
});
// The fuel comes due once per warped cycle: both legs at warp speed plus the mining time.
const warpFuelPerHour = computed(() =>
  previews.value.length === 0
    ? null
    : previews.value.reduce(
        (sum, { ship, preview }) =>
          sum +
          fuelOf(ship, preview.distance) /
            ((2 * unwarped(preview)) / WARP.SPEED + preview.miningHours),
        0
      )
);

const assigning = ref(false);
const assignError = ref<string | null>(null);
const submitLabel = computed(() => {
  if (assigning.value) return 'Assigning…';
  if (total.value === 0) return 'Assign';
  return `Assign ${total.value} ${crew.value}${total.value === 1 ? '' : 's'}`;
});

async function submit() {
  assigning.value = true;
  assignError.value = null;
  try {
    const assignments = selected.value.map((ship) =>
      apiClient.post(`/asteroids/${asteroidId}/assignments`, {
        stationId,
        spacecraftKey: ship.definition.key,
        assignedAmount: amountOf(ship),
        warp: warp.value,
      })
    );
    const failed = (await Promise.allSettled(assignments)).find(
      (result): result is PromiseRejectedResult => result.status === 'rejected'
    );
    if (!failed) {
      emit('done');
      return;
    }
    assignError.value = apiErrorMessage(failed.reason, 'Assignment failed');
    // Some types may be out already; reload so the modal shows who is still idle.
    amounts.value = {};
    void stationStore.refreshStation(stationId);
    emit('changed');
  } finally {
    assigning.value = false;
  }
}
</script>

<template>
  <UiModal
    :title="title"
    v-bind="miners && miners.length > 0 ? planWindow(miners.length) : { size: 'sm' }"
    flush
    :dirty="edited && total > 0"
    @close="emit('close')"
  >
    <span v-if="miners === null" class="ui-late px-5 py-4 text-ui-muted">Loading hangar…</span>
    <div v-else-if="miners.length === 0" class="flex flex-col gap-1 px-5 py-4">
      <span class="font-semibold text-ui-bright">{{ emptyTitle }}</span>
      <span class="text-ui-soft">
        <template v-if="asteroidKind === 'asteroid'">
          <template v-if="asteroidSize === 'massive'"
            >Massive asteroids can only be mined by {{ largeMinerNames }}. </template
          >Build miners in the Shipyard (Fleet) or recall some from another asteroid.
        </template>
        <template v-else
          >Only salvagers recover debris and wrecks. Build them in the Shipyard (Fleet).</template
        >
      </span>
    </div>

    <FleetPlan
      v-else
      label="Idle at the station"
      :types="miners.length"
      :picked="total > 0"
      @all="selectAll"
      @clear="clear"
    >
      <ShipPickCard
        v-for="ship in miners"
        :key="ship.definition.key"
        :model-value="amountOf(ship)"
        :ship-key="ship.definition.key"
        :name="ship.definition.name"
        :role="ship.definition.role"
        :image="ship.definition.image"
        :available="idle(ship)"
        :note="`${idle(ship)} idle`"
        :stats="statsOf(ship)"
        verb="assign"
        @update:model-value="pick(ship, $event)"
      />

      <template #aside>
        <div class="flex flex-col gap-2.5">
          <h3 class="font-semibold text-ui-soft">Forecast</h3>
          <p v-if="previewError" class="text-ui-red">{{ previewError }}</p>
          <dl
            v-else-if="forecast"
            class="grid grid-cols-2 gap-x-4 gap-y-2.5 transition-opacity"
            :class="{ 'opacity-60': previewLoading }"
            :aria-busy="previewLoading"
          >
            <div v-for="phase in phases" :key="phase.label">
              <dt class="text-xs text-ui-muted">{{ phase.label }}</dt>
              <dd class="ui-num text-base text-ui-bright">{{ formatDuration(phase.hours) }}</dd>
            </div>
            <div>
              <dt class="text-xs text-ui-muted">Empty in</dt>
              <dd class="flex flex-wrap items-baseline gap-x-2 text-base">
                <template v-if="forecast.currentDepletion !== null">
                  <span class="ui-num text-ui-soft">{{
                    formatDuration(forecast.currentDepletion)
                  }}</span>
                  <span class="text-ui-dim" aria-label="becomes">→</span>
                </template>
                <span class="ui-num text-ui-amber">{{
                  forecast.depletion === null ? 'Unknown' : formatDuration(forecast.depletion)
                }}</span>
              </dd>
            </div>
          </dl>
          <p v-else-if="previewLoading" class="ui-late text-ui-muted">Calculating…</p>
          <p v-else class="text-ui-soft">Pick {{ crew }}s to see their forecast.</p>
          <p v-if="previews.length > 1" class="text-[13px] text-ui-muted">
            Times of the slowest type; delivery of all of them.
          </p>
        </div>

        <WarpOption
          v-model="warp"
          :flight-hours="normalFlightHours"
          :cost="warpFuel"
          :station-id="stationId"
          :per-hour="warpFuelPerHour"
        />
      </template>
    </FleetPlan>

    <template v-if="miners && miners.length > 0">
      <p
        v-if="veins === null"
        class="shrink-0 border-t border-ui-line px-5 py-2.5 text-[13px] text-ui-muted"
      >
        Composition unknown. Your first cargo home shows what is in it.
      </p>
      <ul v-else-if="resourceYields.length > 0" class="yields" aria-label="Your yield per resource">
        <li
          v-for="item in resourceYields"
          :key="item.key"
          class="bg-ui-panel px-5 py-2.5 low:py-1.5"
        >
          <span class="flex items-center gap-1.5 text-[13px] text-ui-soft">
            <img :src="resources[item.key].image" alt="" class="h-4 w-4 shrink-0 object-contain" />
            {{ resourceName(item.key) }}
          </span>
          <div class="ui-num text-[17px] leading-snug text-ui-bright">
            {{ item.after === null ? '—' : `${formatRate(item.after)}/h` }}
          </div>
          <div
            v-if="currentYieldPerHour > 0"
            class="ui-num flex flex-wrap items-baseline gap-x-1.5 text-[13px]"
          >
            <span class="text-xs text-ui-muted">now {{ formatRate(item.before) }}</span>
            <span v-if="item.after !== null" class="text-ui-green"
              >+{{ formatRate(item.after - item.before) }}</span
            >
          </div>
        </li>
      </ul>
    </template>

    <template #footer>
      <!-- Own yield of the whole target, as the panel shows it, before and after these ships join. -->
      <dl v-if="miners && miners.length > 0" class="mr-auto" aria-live="polite">
        <dt class="text-xs text-ui-muted">Your yield here</dt>
        <dd class="flex flex-wrap items-baseline gap-x-2">
          <template v-if="currentYieldPerHour > 0">
            <span class="ui-num text-lg text-ui-soft"
              >~{{ formatRate(currentYieldPerHour) }}/h</span
            >
            <span class="text-ui-dim" aria-label="becomes">→</span>
          </template>
          <span class="ui-num text-[26px] leading-tight text-ui-cyan">{{
            forecast ? `~${formatRate(forecast.total)}/h` : '—'
          }}</span>
          <span v-if="forecast && currentYieldPerHour > 0" class="text-[13px] text-ui-muted">
            <span class="ui-num text-ui-green">+{{ formatRate(forecast.delivery) }}/h</span> from
            these {{ crew }}s
          </span>
        </dd>
      </dl>
      <p v-if="assignError" class="ui-error" role="alert">{{ assignError }}</p>
      <button type="button" class="ui-btn" @click="emit('close')">Cancel</button>
      <button
        v-if="miners && miners.length > 0"
        type="button"
        :disabled="assigning || total === 0"
        class="ui-btn ui-btn-primary h-11 px-5"
        @click="submit"
      >
        {{ submitLabel }}
      </button>
    </template>
  </UiModal>
</template>

<style scoped>
/* One cell per resource above the total; the gaps are the dividing lines. */
.yields {
  flex-shrink: 0;
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
  gap: 1px;
  border-top: 1px solid var(--color-ui-line);
  background: var(--color-ui-line);
}
@container window (max-width: 600px) {
  .yields {
    grid-template-columns: 1fr 1fr;
  }
  .yields > :last-child:nth-child(odd) {
    grid-column: 1 / -1;
  }
}
</style>
