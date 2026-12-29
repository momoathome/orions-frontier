<script setup lang="ts">
import { computed } from 'vue';
import { getSpacecraft } from '@orions-frontier/game-config';
import type { CombatScouting } from '@orions-frontier/shared';
import { hideBrokenImage } from '../fleet/index.js';

/** What the last surviving attackers saw at the target: station defense and docked ships. */
const { scouting } = defineProps<{ scouting: CombatScouting }>();
const ships = computed(() =>
  Object.entries(scouting.dockedShips).map(([key, amount]) => ({
    key,
    amount,
    name: getSpacecraft(key)?.name ?? key,
    image: getSpacecraft(key)?.image ?? null,
  }))
);
</script>

<template>
  <div class="flex flex-col gap-1.5">
    <p class="flex justify-between text-[13px] text-ui-soft">
      Station defense <span class="ui-num text-ui-bright">{{ scouting.stationDefense }}</span>
    </p>
    <p v-if="ships.length === 0" class="text-[13px] text-ui-soft">No docked ships</p>
    <ul v-else class="grid grid-cols-4 gap-1.5 low:grid-cols-7" aria-label="Docked ships">
      <li
        v-for="ship in ships"
        :key="ship.key"
        class="relative h-10 overflow-hidden rounded-md border border-ui-line-strong bg-ui-bg low:h-8"
        :title="`${ship.amount}× ${ship.name}`"
      >
        <img
          v-if="ship.image"
          :src="ship.image"
          alt=""
          class="h-full w-full object-cover opacity-70"
          @error="hideBrokenImage"
        />
        <span class="sr-only">{{ ship.name }}</span>
        <span
          class="ui-num absolute right-1 bottom-0 text-xs text-white text-shadow-[0_0_4px_#000,0_0_2px_#000]"
          >{{ ship.amount }}</span
        >
      </li>
    </ul>
  </div>
</template>
