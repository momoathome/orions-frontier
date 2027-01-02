<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import type { AdminFreeSlot } from '@orions-frontier/shared';
import { formatCount } from './format.js';

/** Chooses a sector and one of its free slots; starts with the first slot and keeps a free choice. */
const { slots, sectorLabel } = defineProps<{
  slots: readonly (AdminFreeSlot & { distance?: number })[];
  sectorLabel: string;
}>();
const slotId = defineModel<string>({ required: true });

const sectorOf = (slot: { sectorX: number; sectorY: number }) => `${slot.sectorX}, ${slot.sectorY}`;
/** In the order of the slots. */
const sectors = computed(() => [...new Set(slots.map(sectorOf))]);
const sector = ref('');
const choices = computed(() =>
  slots
    .filter((slot) => sectorOf(slot) === sector.value)
    .map(({ id, x, y, distance }) => ({
      id,
      text:
        distance === undefined
          ? `${x}, ${y}`
          : `${x}, ${y}: ${formatCount(Math.round(distance))} units away`,
    }))
);
const chosen = computed(() => slots.find(({ id }) => id === slotId.value));
const mapLink = computed(
  () => chosen.value && { path: '/map', query: { x: chosen.value.x, y: chosen.value.y } }
);

watch(
  () => slots,
  () => {
    const kept = chosen.value ?? slots[0];
    sector.value = kept ? sectorOf(kept) : '';
    slotId.value = kept?.id ?? '';
  },
  { immediate: true }
);
watch(sector, () => {
  if (!choices.value.some(({ id }) => id === slotId.value)) {
    slotId.value = choices.value[0]?.id ?? '';
  }
});
</script>

<template>
  <div class="grid grid-cols-[1fr_2fr] gap-3">
    <label class="flex flex-col gap-1.5">
      <span class="text-[13px] text-ui-soft">{{ sectorLabel }}</span>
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
  <!-- In a new tab, so the window with what is typed stays. -->
  <router-link
    v-if="mapLink"
    :to="mapLink"
    target="_blank"
    rel="noopener"
    class="self-start text-[13px] text-ui-cyan hover:underline"
    >Show the slot on the map ›</router-link
  >
</template>
