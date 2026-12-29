<script setup lang="ts">
import { computed, onMounted, watch } from 'vue';
import { resources, WARP } from '@orions-frontier/game-config';
import { formatDuration } from '../../shared/lib/format';
import { useResearchStore } from '../research/index.js';
import { useStationStore } from '../station/index.js';

/** Warp checkbox of a departure dialog; hidden until Warp Drive is researched. */
const {
  flightHours,
  cost,
  stationId,
  reserved = 0,
  perHour = null,
} = defineProps<{
  /** One-way flight time without warp; null while unknown. */
  flightHours: number | null;
  /** Hydrogenium charged at departure. */
  cost: number;
  stationId: string;
  /** Hydrogenium the launch spends anyway (cargo, launch cost); warp must fit on top. */
  reserved?: number;
  /** Hydrogenium per hour when the cost repeats every mining cycle; shown instead of the cost. */
  perHour?: number | null;
}>();
const warp = defineModel<boolean>({ required: true });

const research = useResearchStore();
const stationStore = useStationStore();
const available = computed(
  () => (stationStore.state.details[stationId]?.resources?.resources.hydrogenium ?? 0) - reserved
);
const affordable = computed(() => available.value >= cost);
const fuel = computed(() => perHour ?? cost);
const formatFuel = (amount: number) => Math.round(amount).toLocaleString('en-US');
const long = computed(() => flightHours !== null && flightHours * 60 >= WARP.AUTO_MINUTES);

// Long flights warp by default; the player may untick. Short of fuel, the flight goes normally.
const decide = () => (warp.value = research.modifiers.warpDrive && affordable.value && long.value);
watch([long, affordable, () => research.modifiers.warpDrive], decide);
// Not `immediate`: set during the parent's render, the checkbox would not re-render.
onMounted(decide);
</script>

<template>
  <div v-if="research.modifiers.warpDrive" class="flex flex-col gap-1">
    <label
      class="flex flex-wrap items-center gap-x-2 gap-y-0.5"
      :class="{ 'opacity-60': !affordable }"
    >
      <input v-model="warp" type="checkbox" :disabled="!affordable" />
      <span class="text-ui-bright">Warp</span>
      <!-- One way, like the "Flight" figure of every window that offers warp. -->
      <span v-if="flightHours !== null" class="flex items-baseline gap-1.5 text-[13px]">
        <span class="text-ui-muted">Flight</span>
        <span class="ui-num text-ui-soft">{{ formatDuration(flightHours) }}</span>
        <span class="text-ui-dim" aria-label="becomes">→</span>
        <span class="ui-num text-ui-green">{{ formatDuration(flightHours / WARP.SPEED) }}</span>
      </span>
      <span v-if="fuel > 0" class="ml-auto flex items-center gap-1 text-[13px] text-ui-soft">
        <img
          :src="resources.hydrogenium.image"
          alt="Hydrogenium"
          title="Hydrogenium"
          class="h-4 w-4 object-contain"
        />
        <span class="ui-num">{{ formatFuel(fuel) }}{{ perHour === null ? '' : '/h' }}</span>
      </span>
    </label>
    <span v-if="!affordable" class="text-xs text-ui-amber">
      Needs {{ formatFuel(cost) }} Hydrogenium, {{ formatFuel(Math.max(0, available)) }} available
    </span>
  </div>
</template>
