<script setup lang="ts">
import { computed, onMounted, watch } from 'vue';
import { WARP } from '@orions-frontier/game-config';
import { formatDuration } from '../../shared/lib/format';
import { useResearchStore } from '../research/index.js';
import { useStationStore } from '../station/index.js';

/** Warp checkbox of a departure dialog; hidden until Warp Drive is researched. */
const {
  flightHours,
  cost,
  stationId,
  reserved = 0,
  roundTrip,
  perHour = null,
} = defineProps<{
  /** One-way flight time without warp; null while unknown. */
  flightHours: number | null;
  /** Hydrogenium charged at departure. */
  cost: number;
  stationId: string;
  /** Hydrogenium the launch spends anyway (cargo, launch cost); warp must fit on top. */
  reserved?: number;
  /** The cost covers the way out and the way back. */
  roundTrip?: boolean;
  /** Hydrogenium per hour when the cost repeats every mining cycle. */
  perHour?: number | null;
}>();
const warp = defineModel<boolean>({ required: true });

const research = useResearchStore();
const stationStore = useStationStore();
const available = computed(
  () => (stationStore.state.details[stationId]?.resources?.resources.hydrogenium ?? 0) - reserved
);
const affordable = computed(() => available.value >= cost);
const long = computed(() => flightHours !== null && flightHours * 60 >= WARP.AUTO_MINUTES);

// Long flights warp by default; the player may untick. Short of fuel, the flight goes normally.
const decide = () => (warp.value = research.modifiers.warpDrive && affordable.value && long.value);
watch([long, affordable, () => research.modifiers.warpDrive], decide);
// Not `immediate`: set during the parent's render, the checkbox would not re-render.
onMounted(decide);
</script>

<template>
  <div v-if="research.modifiers.warpDrive" class="flex flex-col gap-1">
    <label class="flex items-start gap-2" :class="{ 'opacity-60': !affordable }">
      <input v-model="warp" type="checkbox" class="mt-1" :disabled="!affordable" />
      <span class="flex flex-col gap-0.5">
        <span class="text-ui-bright">
          Warp:
          <span class="ui-num">{{ formatDuration((flightHours ?? 0) / WARP.SPEED) }}</span> instead
          of <span class="ui-num">{{ formatDuration(flightHours ?? 0) }}</span
          >{{ roundTrip ? ' each way' : '' }}
        </span>
        <span class="text-xs text-ui-soft">
          <span class="ui-num">{{ cost.toLocaleString('en-US') }}</span> Hydrogenium
          <template v-if="perHour !== null">
            per cycle, about
            <span class="ui-num">{{ Math.round(perHour).toLocaleString('en-US') }}</span> per hour
          </template>
          <template v-else-if="roundTrip">for both ways</template>
        </span>
      </span>
    </label>
    <span v-if="!affordable" class="text-xs text-ui-amber">
      Not enough Hydrogenium ({{ Math.max(0, Math.floor(available)).toLocaleString('en-US') }}
      available): the ships fly at normal speed.
    </span>
  </div>
</template>
