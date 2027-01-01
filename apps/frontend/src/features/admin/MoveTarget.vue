<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import type { AdminMoveTargets } from '@orions-frontier/shared';
import { apiClient } from '../../shared/api/api-client.js';
import { formatCount, formatDateTime } from './format.js';
import { useLoader } from './loader.js';
import LoadPanel from './LoadPanel.vue';

/** Chooses the sector and the free slot a station moves to; empty while no move is possible. */
const { stationId, failures } = defineProps<{
  stationId: string;
  /** Each refused attempt loads the slots again: one may be taken by now. */
  failures: number;
}>();
const slotId = defineModel<string>({ required: true });

const targets = useLoader(
  () => `${stationId}:${failures}`,
  () => apiClient.get<AdminMoveTargets>(`/admin/stations/${stationId}/move-targets`)
);
const slots = computed(() => targets.state.data?.slots ?? []);
const sectorOf = (slot: { sectorX: number; sectorY: number }) => `${slot.sectorX}, ${slot.sectorY}`;
/** Nearest first, like the slots. */
const sectors = computed(() => [...new Set(slots.value.map(sectorOf))]);
const sector = ref('');
const choices = computed(() =>
  slots.value
    .filter((slot) => sectorOf(slot) === sector.value)
    .map(({ id, x, y, distance }) => ({
      id,
      text: `${x}, ${y}: ${formatCount(Math.round(distance))} units away`,
    }))
);
const chosen = computed(() => slots.value.find(({ id }) => id === slotId.value));
const mapLink = computed(
  () => chosen.value && { path: '/map', query: { x: chosen.value.x, y: chosen.value.y } }
);

watch(
  () => targets.state.data,
  (data) => {
    if (!data) return;
    const kept = data.blockedUntil ? undefined : (chosen.value ?? data.slots[0]);
    sector.value = kept ? sectorOf(kept) : '';
    slotId.value = kept?.id ?? '';
  }
);
watch(sector, () => {
  if (!choices.value.some(({ id }) => id === slotId.value)) {
    slotId.value = choices.value[0]?.id ?? '';
  }
});
</script>

<template>
  <LoadPanel v-slot="{ data }" :loader="targets" missing="This station no longer stands.">
    <p v-if="data.blockedUntil" class="text-ui-orange" role="status">
      An attack on or from this station is under way. Its last known flight lands on
      {{ formatDateTime(data.blockedUntil) }}; try again after that.
    </p>
    <p v-else-if="data.slots.length === 0" class="text-ui-orange" role="status">
      There is no free slot this station can move to.
    </p>
    <div v-else class="flex flex-col gap-4">
      <div class="grid grid-cols-[1fr_2fr] gap-3">
        <label class="flex flex-col gap-1.5">
          <span class="text-[13px] text-ui-soft">Sector, nearest first</span>
          <select v-model="sector" class="ui-input">
            <option v-for="name in sectors" :key="name" :value="name">{{ name }}</option>
          </select>
        </label>
        <label class="flex flex-col gap-1.5">
          <span class="text-[13px] text-ui-soft">Free slot</span>
          <select v-model="slotId" class="ui-input">
            <option v-for="choice in choices" :key="choice.id" :value="choice.id">
              {{ choice.text }}
            </option>
          </select>
        </label>
      </div>
      <p class="text-[13px] text-ui-soft">
        Mining groups that will end: {{ data.miningGroups }}.
        <!-- In a new tab, so the window with what is typed stays. -->
        <router-link
          v-if="mapLink"
          :to="mapLink"
          target="_blank"
          rel="noopener"
          class="text-ui-cyan hover:underline"
          >Show the slot on the map ›</router-link
        >
      </p>
    </div>
  </LoadPanel>
</template>
