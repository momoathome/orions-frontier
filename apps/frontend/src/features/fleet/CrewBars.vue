<script setup lang="ts">
import { computed } from 'vue';
import { getBuilding } from '@orions-frontier/game-config';
import type { StationSpacecraftsResponse } from '@orions-frontier/shared';

/** How full the Dock (civilian ships) and the Hangar (warships) of a station are. */
const { fleet } = defineProps<{ fleet: StationSpacecraftsResponse }>();

const bars = computed(() =>
  (['dock', 'hangar'] as const).map((key) => {
    const { used, capacity } = fleet[key];
    // What the damaged building no longer carries in flight stays docked.
    const crewOf = (pick: 'amount' | 'lockedAmount') =>
      fleet.spacecrafts.reduce(
        (sum, ship) =>
          ship.definition.crewBuilding === key ? sum + ship[pick] * ship.definition.crew : sum,
        0
      );
    const away = crewOf('lockedAmount');
    const grounded = Math.max(0, crewOf('amount') - Math.max(away, capacity));
    const percent = capacity > 0 ? Math.min(100, (used / capacity) * 100) : 0;
    return {
      key,
      name: getBuilding(key).name,
      used,
      capacity,
      percent,
      free: Math.max(0, capacity - used),
      tight: percent >= 90,
      grounded,
      canFly: Math.max(0, capacity - away),
    };
  })
);
</script>

<template>
  <div class="grid grid-cols-2 gap-x-5 text-xs text-ui-muted">
    <div v-for="bar in bars" :key="bar.key" class="flex flex-col gap-1.5">
      <div class="flex justify-between gap-3">
        <span
          >{{ bar.name }}
          <span class="ui-num text-ui-text">{{ bar.used }}/{{ bar.capacity }}</span></span
        >
        <span :class="{ 'text-ui-amber': bar.tight }"
          ><span class="ui-num" :class="{ 'text-ui-text': !bar.tight }">{{ bar.free }}</span>
          free</span
        >
      </div>
      <div class="ui-bar">
        <div
          class="h-full rounded-full"
          :class="bar.tight ? 'bg-ui-amber' : 'bg-ui-cyan'"
          :style="{ width: `${bar.percent}%` }"
        />
      </div>
      <p v-if="bar.grounded > 0" class="text-ui-amber" role="status">
        <span class="ui-num">{{ bar.grounded }}</span> crew grounded: ships with up to
        <span class="ui-num">{{ bar.canFly }}</span> crew can start. Repair the {{ bar.name }} to
        fly with all.
      </p>
    </div>
  </div>
</template>
