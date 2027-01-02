<script setup lang="ts">
import { computed, ref } from 'vue';
import type { StationSpacecraftsResponse } from '@orions-frontier/shared';
import { useStationStore } from '../station/index.js';
import { fleetTiles } from './fleet-tiles.js';
import OverviewCard from './OverviewCard.vue';
import OverviewTile from './OverviewTile.vue';

/** The station's ships by type and how much of the crew quarters they fill. */
const { fleet } = defineProps<{ fleet: StationSpacecraftsResponse }>();
const emit = defineEmits<{ open: [] }>();

const stationStore = useStationStore();
const SHOWN = 4;
const expanded = ref(false);
const tiles = computed(() => fleetTiles(fleet.spacecrafts, stationStore.state.salvageInRange));
const visible = computed(() => (expanded.value ? tiles.value : tiles.value.slice(0, SHOWN)));
const total = computed(() => tiles.value.reduce((sum, tile) => sum + tile.amount, 0));
const crew = computed(() => {
  const { used, capacity } = fleet.hangar;
  const percent = capacity > 0 ? Math.min(100, (used / capacity) * 100) : 0;
  return { used, capacity, percent, free: Math.max(0, capacity - used), tight: percent >= 90 };
});
</script>

<template>
  <OverviewCard
    v-if="total === 0"
    title="Fleet"
    link="No ships yet, build one"
    @open="emit('open')"
  />
  <OverviewCard
    v-else
    :title="`Fleet · ${total} ${total === 1 ? 'ship' : 'ships'}`"
    link="Fleet"
    @open="emit('open')"
  >
    <ul class="grid grid-cols-2 gap-2">
      <OverviewTile
        v-for="tile in visible"
        :key="tile.key"
        class="*:h-14"
        :image="tile.image"
        :name="tile.name"
        @open="emit('open')"
      >
        <template #note>
          <span class="block text-[11px]" :class="tile.idle ? 'text-ui-amber' : 'text-ui-soft'">{{
            tile.note
          }}</span>
        </template>
        <span class="text-xl font-semibold">{{ tile.amount }}</span>
      </OverviewTile>
    </ul>
    <button
      v-if="tiles.length > SHOWN"
      type="button"
      class="self-start text-xs text-ui-cyan hover:text-ui-bright"
      :aria-expanded="expanded"
      @click="expanded = !expanded"
    >
      {{ expanded ? 'Show less' : `+${tiles.length - SHOWN} more` }}
    </button>
    <div class="flex flex-col gap-1.5 text-xs text-ui-muted">
      <div class="flex justify-between gap-3">
        <span
          >Crew <span class="ui-num text-ui-text">{{ crew.used }}/{{ crew.capacity }}</span></span
        >
        <span :class="{ 'text-ui-amber': crew.tight }"
          ><span class="ui-num" :class="{ 'text-ui-text': !crew.tight }">{{ crew.free }}</span>
          free</span
        >
      </div>
      <div class="ui-bar">
        <div
          class="h-full rounded-full"
          :class="crew.tight ? 'bg-ui-amber' : 'bg-ui-cyan'"
          :style="{ width: `${crew.percent}%` }"
        />
      </div>
    </div>
  </OverviewCard>
</template>
