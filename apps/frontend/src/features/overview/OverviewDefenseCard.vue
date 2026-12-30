<script setup lang="ts">
import { computed } from 'vue';
import type { StationDefenseResponse } from '@orions-frontier/shared';
import OverviewCard from './OverviewCard.vue';
import OverviewTile from './OverviewTile.vue';
import { formatAmount, formatBlockers, formatCountdown } from '../../shared/lib/format.js';
import { live } from '../../shared/lib/live.js';
import LockIcon from '../../shared/ui/LockIcon.vue';

/** What an attack would meet, where that power comes from, and the level of each upgrade. */
const { defense, attacks } = defineProps<{
  /** Null until it has loaded. */
  defense: StationDefenseResponse | null;
  /** Arrival times of incoming attacks, soonest first. */
  attacks: number[];
}>();
const emit = defineEmits<{ open: [] }>();

const sources = computed(() => {
  const power = defense?.power;
  if (!power) return [];
  return [
    { label: 'Station', value: power.station, color: 'bg-ui-cyan' },
    { label: 'Docked ships', value: power.ships, color: 'bg-ui-blue' },
    { label: 'Allies', value: power.allies, color: 'bg-ui-purple' },
  ].filter((source) => source.value > 0);
});
</script>

<template>
  <OverviewCard
    title="Defense"
    link="Defense"
    :class="{ 'border-[#6b2f2c]': attacks.length > 0 }"
    @open="emit('open')"
  >
    <template #status>
      <span v-if="attacks[0]" class="truncate text-xs font-semibold text-ui-red"
        >{{ attacks.length === 1 ? 'Attack' : `${attacks.length} attacks, first` }} in
        <span class="ui-num">{{ formatCountdown(attacks[0], live.now) }}</span></span
      >
      <span v-else class="truncate text-xs font-semibold text-ui-green">No attack incoming</span>
    </template>
    <template v-if="defense">
      <div class="flex items-center justify-between gap-3 text-xs text-ui-muted">
        <span class="flex items-baseline gap-1.5"
          ><span class="ui-num text-[22px] leading-tight font-semibold text-ui-bright">{{
            formatAmount(defense.power.total)
          }}</span>
          power</span
        >
        <p v-if="sources.length === 0" class="text-ui-amber">Nothing defends this station</p>
        <ul v-else class="flex flex-wrap justify-end gap-x-3 gap-y-0.5">
          <li v-for="source in sources" :key="source.label" class="flex items-center gap-1.5">
            <span class="size-2 shrink-0 rounded-full" :class="source.color" />
            {{ source.label }}
            <span class="ui-num text-ui-text">{{ formatAmount(source.value) }}</span>
          </li>
        </ul>
      </div>
      <div v-if="sources.length > 1" class="flex h-1.5 gap-[3px]" aria-hidden="true">
        <span
          v-for="source in sources"
          :key="source.label"
          class="min-w-1 basis-0 rounded-full"
          :class="source.color"
          :style="{ flexGrow: source.value }"
        />
      </div>
      <ul class="grid grid-cols-2 gap-2">
        <OverviewTile
          v-for="{ definition, level, blockers } in defense.upgrades"
          :key="definition.key"
          class="*:h-[42px]"
          :image="definition.image"
          :name="definition.name"
          :dim="level === 0"
          :title="level === 0 && blockers.length > 0 ? formatBlockers(blockers) : undefined"
          @open="emit('open')"
        >
          <template v-if="level === 0 && blockers.length > 0"
            ><LockIcon /><span class="sr-only">Locked</span></template
          >
          <span v-else class="text-xs">Lv. {{ level }}</span>
        </OverviewTile>
      </ul>
    </template>
  </OverviewCard>
</template>
