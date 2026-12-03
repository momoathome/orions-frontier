<script setup lang="ts">
import { ref, computed, onMounted, watch } from 'vue';
import { apiClient, apiErrorMessage } from '../../shared/api/api-client';
import { formatDuration } from '../../shared/lib/format';
import {
  canMineAsteroid,
  MASSIVE_ASTEROID_MINERS,
  requireSpacecraft,
  WARP,
  warpCost,
} from '@orions-frontier/game-config';
import type { AsteroidKind, AsteroidSize, MiningPreview } from '@orions-frontier/shared';
import { WarpOption } from '../fleet/index.js';
import { useStationStore } from '../station/index.js';

const { asteroidId, asteroidSize, asteroidKind, stationId } = defineProps<{
  asteroidId: string;
  asteroidSize: AsteroidSize;
  asteroidKind: AsteroidKind;
  stationId: string;
}>();

const emit = defineEmits<{
  cancel: [];
  done: [];
}>();

const largeMinerNames = MASSIVE_ASTEROID_MINERS.map((key) => requireSpacecraft(key).name).join(
  ', '
);

const stationStore = useStationStore();
/** Idle miners of the station; null until the overview has loaded its fleet. */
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
const selectedSpacecraftKey = ref('');
const assignAmount = ref(1);
const assignError = ref<string | null>(null);
const assigning = ref(false);
const previewLoading = ref(false);
const previewError = ref<string | null>(null);

const preview = ref<MiningPreview | null>(null);
const warp = ref(false);
// Whether the shown forecast is the warped one; the warp option needs the normal flight time.
const previewWarp = ref(false);
const normalFlightHours = computed(() =>
  preview.value ? preview.value.oneWayTravelHours * (previewWarp.value ? WARP.SPEED : 1) : null
);
// Every cycle prepays both legs for the whole group.
const warpFuel = computed(() =>
  warpCost(
    preview.value?.distance ?? 0,
    (selectedMiner.value?.definition.crew ?? 0) * assignAmount.value,
    2
  )
);
// The fuel comes due once per warped cycle: both legs at warp speed plus the mining time.
const warpFuelPerHour = computed(() =>
  preview.value && normalFlightHours.value !== null
    ? warpFuel.value / ((2 * normalFlightHours.value) / WARP.SPEED + preview.value.miningHours)
    : null
);

// Fresh idle counts for the form; keep a valid selection when they change.
onMounted(() => void stationStore.refreshStation(stationId));
watch(
  miners,
  (list) => {
    if (list && !list.some((m) => m.definition.key === selectedSpacecraftKey.value)) {
      selectedSpacecraftKey.value = list[0]?.definition.key ?? '';
    }
  },
  { immediate: true }
);

const selectedMiner = computed(
  () => miners.value?.find((m) => m.definition.key === selectedSpacecraftKey.value) ?? null
);
const availableAmount = computed(() =>
  selectedMiner.value ? selectedMiner.value.amount - selectedMiner.value.lockedAmount : 0
);

const submitLabel = computed(() => {
  if (assigning.value) return 'Assigning…';
  const crew = asteroidKind !== 'asteroid' ? 'salvager' : 'miner';
  return `Assign ${assignAmount.value} ${crew}${assignAmount.value === 1 ? '' : 's'}`;
});

// Never go past the idle count: no warning line, no failing preview, so the modal keeps its size.
watch([assignAmount, availableAmount], ([amount, available]) => {
  if (available > 0 && amount > available) assignAmount.value = available;
});

let previewRequest = 0;
watch(
  [selectedSpacecraftKey, assignAmount, warp],
  async ([spacecraftKey, minerCount, withWarp]) => {
    const requestId = ++previewRequest;
    previewError.value = null;
    // Keep the last forecast on screen while the next one loads, so the modal keeps its size.
    if (!spacecraftKey || minerCount < 1) {
      preview.value = null;
      previewLoading.value = false;
      return;
    }

    previewLoading.value = true;
    try {
      const response = await apiClient.get<MiningPreview>(
        `/asteroids/${asteroidId}/mining-preview`,
        { params: { stationId, spacecraftKey, minerCount, warp: withWarp } }
      );
      if (requestId === previewRequest) {
        preview.value = response;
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

function formatNumber(value: number): string {
  return new Intl.NumberFormat('en-US', { maximumFractionDigits: 1 }).format(value);
}

async function submit() {
  if (!selectedSpacecraftKey.value) return;
  if (assignAmount.value < 1 || assignAmount.value > availableAmount.value) {
    assignError.value = `Only ${availableAmount.value} ${selectedMiner.value?.definition.name ?? 'spacecraft'} available.`;
    return;
  }
  assigning.value = true;
  assignError.value = null;
  try {
    await apiClient.post(`/asteroids/${asteroidId}/assignments`, {
      stationId,
      spacecraftKey: selectedSpacecraftKey.value,
      assignedAmount: assignAmount.value,
      warp: warp.value,
    });
    emit('done');
  } catch (error) {
    assignError.value = apiErrorMessage(error, 'Assignment failed');
  } finally {
    assigning.value = false;
  }
}
</script>

<template>
  <div class="flex flex-col gap-4">
    <span v-if="miners === null" class="animate-pulse text-ui-muted">Loading hangar…</span>
    <div v-else-if="miners.length === 0" class="flex flex-col gap-1">
      <span class="font-semibold text-ui-bright">
        {{ emptyTitle }}
      </span>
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

    <template v-else>
      <label class="flex flex-col gap-1.5">
        <span class="text-xs text-ui-muted">Spacecraft</span>
        <select v-model="selectedSpacecraftKey" class="ui-input">
          <option v-for="m in miners" :key="m.definition.key" :value="m.definition.key">
            {{ m.definition.name }} ({{ m.amount - m.lockedAmount }} idle)
          </option>
        </select>
      </label>

      <div class="flex flex-col gap-1.5">
        <span class="text-xs text-ui-muted">Amount ({{ availableAmount }} available)</span>
        <div class="flex items-center gap-2">
          <button
            type="button"
            aria-label="Fewer miners"
            class="ui-btn ui-btn-icon h-10 w-10 text-base"
            :disabled="assignAmount <= 1"
            @click="assignAmount = Math.max(1, assignAmount - 1)"
          >
            −
          </button>
          <input
            v-model.number="assignAmount"
            type="number"
            min="1"
            step="1"
            :max="availableAmount"
            aria-label="Miner amount"
            class="ui-input ui-num w-20 text-center"
            @change="assignAmount = Math.max(1, Math.floor(assignAmount || 1))"
          />
          <button
            type="button"
            aria-label="More miners"
            class="ui-btn ui-btn-icon h-10 w-10 text-base"
            :disabled="assignAmount >= availableAmount"
            @click="assignAmount = assignAmount + 1"
          >
            +
          </button>
          <button
            type="button"
            class="ui-btn"
            :disabled="assignAmount >= availableAmount"
            @click="assignAmount = Math.max(1, availableAmount)"
          >
            Max
          </button>
        </div>
      </div>

      <section class="flex flex-col gap-2">
        <h3 class="ui-label">Forecast</h3>
        <span v-if="previewError" class="text-ui-red">{{ previewError }}</span>
        <dl
          v-else-if="preview"
          class="grid grid-cols-3 gap-2.5 transition-opacity"
          :class="{ 'opacity-60': previewLoading }"
          :aria-busy="previewLoading"
        >
          <div class="ui-card gap-0.5 p-3">
            <dt class="text-xs text-ui-muted">Flight</dt>
            <dd class="ui-num text-base text-ui-bright">
              {{ formatDuration(preview.oneWayTravelHours) }}
            </dd>
          </div>
          <div class="ui-card gap-0.5 p-3">
            <dt class="text-xs text-ui-muted">Mining</dt>
            <dd class="ui-num text-base text-ui-bright">
              {{ formatDuration(preview.miningHours) }}
            </dd>
          </div>
          <div class="ui-card gap-0.5 p-3">
            <dt class="text-xs text-ui-muted">Round trip</dt>
            <dd class="ui-num text-base text-ui-bright">
              {{ formatDuration(preview.roundTripHours) }}
            </dd>
          </div>
          <div class="ui-card col-span-2 gap-0.5 p-3">
            <dt class="text-xs text-ui-muted">Delivery</dt>
            <dd class="ui-num text-base font-semibold text-ui-cyan">
              {{ formatNumber(preview.totalDeliveryPerHour) }}/h
            </dd>
          </div>
          <div class="ui-card gap-0.5 p-3">
            <dt class="text-xs text-ui-muted">Depletion</dt>
            <dd class="ui-num text-base text-ui-amber">
              {{
                preview.estimatedDepletionHours === null
                  ? 'Unknown'
                  : formatDuration(preview.estimatedDepletionHours)
              }}
            </dd>
          </div>
        </dl>
        <span v-else-if="previewLoading" class="animate-pulse text-ui-muted">Calculating…</span>
      </section>

      <WarpOption
        v-model="warp"
        :flight-hours="normalFlightHours"
        :cost="warpFuel"
        :station-id="stationId"
        round-trip
        :per-hour="warpFuelPerHour"
      />

      <p v-if="assignError" class="text-ui-red">{{ assignError }}</p>
    </template>

    <div class="flex justify-end gap-2 border-t border-ui-line pt-4">
      <button type="button" class="ui-btn" @click="emit('cancel')">Cancel</button>
      <button
        v-if="miners && miners.length > 0"
        type="button"
        :disabled="assigning || !selectedSpacecraftKey || assignAmount > availableAmount"
        class="ui-btn ui-btn-primary"
        @click="submit"
      >
        {{ submitLabel }}
      </button>
    </div>
  </div>
</template>
