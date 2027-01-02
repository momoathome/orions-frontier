<script setup lang="ts">
import { computed, ref } from 'vue';
import type { StationSpacecraftsResponse } from '@orions-frontier/shared';
import { CrewBars } from '../fleet/index.js';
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
    <CrewBars :fleet="fleet" />
  </OverviewCard>
</template>
