<script setup lang="ts">
import { computed, ref, useId, watch } from 'vue';
import type { CrewPlaces, StationSpacecraftWithDefinition } from '@orions-frontier/shared';
import ShipSilhouette from '../../shared/ui/ShipSilhouette.vue';
import BuildForm from './BuildForm.vue';
import { hideBrokenImage, roleThemes, type ShipStat } from './spacecraft-utils';

/** One ship of the fleet list: a row that opens in place, with building first and the stats below. */
const { ship, open, statMaxima } = defineProps<{
  stationId: string;
  ship: StationSpacecraftWithDefinition;
  open: boolean;
  /** Crew places of the building this ship belongs in. */
  crew: CrewPlaces;
  buildTimeFactor: number;
  /** Highest value of each stat in the fleet, the full length of its bar. */
  statMaxima: Record<ShipStat, number>;
}>();
const emit = defineEmits<{ toggle: [] }>();

const bodyId = useId();
// The content stays until the card has folded, so it closes as smoothly as it opens.
const folding = ref(false);
watch(
  () => open,
  (now) => (folding.value = !now)
);
function onFolded(event: TransitionEvent) {
  const body = event.currentTarget;
  if (body instanceof HTMLElement && body.getAnimations().length === 0) folding.value = false;
}
const theme = computed(() => roleThemes[ship.definition.role]);
const stats = computed(() => {
  const { attack, defense, speed, cargo, miningRate, role } = ship.definition;
  return [
    {
      key: 'attack' as const,
      label: 'Attack',
      value: attack,
      show: attack > 0 || role === 'fighter',
    },
    { key: 'defense' as const, label: 'Defense', value: defense, show: true },
    { key: 'speed' as const, label: 'Speed', value: speed, show: true },
    { key: 'cargo' as const, label: 'Cargo', value: cargo, show: cargo > 0 },
    { key: 'miningRate' as const, label: 'Mining', value: miningRate, show: miningRate > 0 },
  ]
    .filter((stat) => stat.show)
    .map((stat) => ({
      ...stat,
      percent: Math.min(100, Math.round((stat.value / statMaxima[stat.key]) * 100)),
    }));
});
</script>

<template>
  <li
    class="overflow-hidden rounded-lg border transition-colors"
    :class="
      open
        ? 'border-ui-line-strong bg-ui-card'
        : 'border-transparent hover:border-ui-line hover:bg-ui-card/60'
    "
  >
    <h3>
      <button
        type="button"
        class="ui-fold-head group relative flex w-full items-end px-3.5 py-2 text-left focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ui-cyan"
        :class="open && ship.definition.image ? 'h-36 low:h-24' : 'h-[54px]'"
        :aria-expanded="open"
        :aria-controls="bodyId"
        @click="emit('toggle')"
      >
        <Transition name="ui-picture">
          <span v-if="open && ship.definition.image" class="absolute inset-0 overflow-hidden">
            <img
              :src="ship.definition.image"
              alt=""
              class="size-full object-cover"
              @error="hideBrokenImage"
            />
            <!-- Keeps the text readable on any picture. -->
            <span
              class="absolute inset-0 bg-linear-to-t from-ui-card from-10% via-ui-card/70 via-35% to-transparent to-75%"
            />
          </span>
        </Transition>
        <!-- Makes room for the name while the large picture comes in. -->
        <span
          class="ui-fold-thumb flex shrink-0 gap-3 self-end overflow-hidden"
          :class="{
            'w-0 opacity-0': open,
            'w-[92px]': !open && ship.definition.image,
            'w-4': !open && !ship.definition.image,
          }"
        >
          <span class="h-[38px] w-1 shrink-0 rounded-full" :class="theme.topBar" />
          <img
            v-if="ship.definition.image"
            :src="ship.definition.image"
            alt=""
            class="h-9 w-16 shrink-0 self-center rounded object-cover"
            :class="ship.amount > 0 ? '' : 'opacity-40'"
            @error="hideBrokenImage"
          />
        </span>
        <span class="relative flex min-w-0 flex-1 flex-col">
          <span class="flex min-w-0 items-center gap-1.5 font-semibold text-ui-bright">
            <ShipSilhouette :ship-key="ship.definition.key" class="text-ui-soft" />
            <span class="truncate" :class="{ 'text-base': open }">{{ ship.definition.name }}</span>
          </span>
          <span
            class="text-xs font-normal capitalize"
            :class="open ? theme.badgeText : 'text-ui-muted'"
            >{{ ship.definition.role
            }}<template v-if="ship.blockers.length > 0">, locked</template></span
          >
        </span>
        <span class="relative mx-3 flex shrink-0 flex-col items-end">
          <span class="ui-num font-semibold" :class="ship.amount > 0 ? theme.amount : 'text-ui-dim'"
            >×{{ ship.amount }}</span
          >
          <span class="ui-num text-xs font-normal" :class="open ? 'text-ui-soft' : 'text-ui-muted'"
            >{{ ship.amount - ship.lockedAmount }} idle</span
          >
        </span>
        <svg
          viewBox="0 0 16 16"
          aria-hidden="true"
          class="ui-fold-arrow relative mb-[11px] size-4 shrink-0 fill-none stroke-current stroke-[1.5] text-ui-muted group-hover:text-ui-bright"
          :class="{ 'rotate-180': open }"
        >
          <path d="m4 6 4 4 4-4" />
        </svg>
      </button>
    </h3>

    <div
      :id="bodyId"
      class="ui-fold"
      :class="{ 'ui-fold-open': open }"
      :inert="!open"
      @transitionend.self="onFolded"
    >
      <div class="min-h-0 overflow-hidden">
        <div v-if="open || folding" class="flex flex-col gap-3 px-3.5 pt-2 pb-3.5">
          <BuildForm
            :station-id="stationId"
            :ship="ship"
            :crew="crew"
            :build-time-factor="buildTimeFactor"
          />
          <dl class="grid grid-cols-2 gap-x-5 gap-y-2.5 border-t border-ui-line pt-3 text-[13px]">
            <div class="flex items-baseline justify-between">
              <dt class="text-ui-muted">Busy</dt>
              <dd class="ui-num text-ui-text">{{ ship.lockedAmount }}</dd>
            </div>
            <div class="flex items-baseline justify-between">
              <dt class="text-ui-muted">Crew each</dt>
              <dd class="ui-num text-ui-text">{{ ship.definition.crew }}</dd>
            </div>
            <div v-for="stat in stats" :key="stat.key" class="flex flex-col gap-1">
              <div class="flex items-baseline justify-between">
                <dt class="text-ui-muted">{{ stat.label }}</dt>
                <dd
                  class="ui-num font-semibold"
                  :class="stat.value > 0 ? theme.statValue : 'text-ui-dim'"
                >
                  {{ stat.value }}
                </dd>
              </div>
              <div class="h-1 overflow-hidden rounded-full bg-ui-line">
                <div
                  class="ui-stat-bar h-full rounded-full opacity-70"
                  :class="theme.topBar"
                  :style="{ width: `${stat.percent}%` }"
                />
              </div>
            </div>
          </dl>
        </div>
      </div>
    </div>
  </li>
</template>
