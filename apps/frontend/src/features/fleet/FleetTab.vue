<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, useTemplateRef, watch, watchEffect } from 'vue';
import type { SpacecraftRole } from '@orions-frontier/shared';
import type { ShipStat } from './spacecraft-utils';
import CrewBars from './CrewBars.vue';
import ProductionDock from './ProductionDock.vue';
import ShipCard from './ShipCard.vue';
import { useStationStore } from '../station/index.js';

const { stationId } = defineProps<{ stationId: string }>();
const stationStore = useStationStore();

// The station store keeps the fleet current; opening the tab reloads it in case a refresh failed.
watch(
  () => stationId,
  (id) => void stationStore.refreshStation(id),
  { immediate: true }
);
const response = computed(() => stationStore.state.details[stationId]?.fleet ?? null);
// Locked designs stay hidden until research and buildings unlock them; owned ships always show.
const fleet = computed(() =>
  (response.value?.spacecrafts ?? []).filter((e) => e.blockers.length === 0 || e.amount > 0)
);
const roleFilter = ref<SpacecraftRole | 'all'>('all');
const uniqueRoles = computed(() => [...new Set(fleet.value.map((e) => e.definition.role))]);
const filteredFleet = computed(() =>
  roleFilter.value === 'all'
    ? fleet.value
    : fleet.value.filter((e) => e.definition.role === roleFilter.value)
);

/** The player's choice, null for all closed; until there is one, a single ship stands open. */
const chosenKey = ref<string | null>();
const openKey = computed(() => {
  if (chosenKey.value !== undefined) return chosenKey.value;
  return fleet.value.length === 1 ? (fleet.value[0]?.definition.key ?? null) : null;
});

const list = useTemplateRef<HTMLElement>('list');
const EDGE = 14;
/** A little longer than the cards take to fold (`--ui-fold`). */
const FOLLOW_MS = 360;
let frame = 0;
onBeforeUnmount(() => {
  cancelAnimationFrame(frame);
});

function toggle(key: string) {
  const opens = openKey.value !== key;
  chosenKey.value = opens ? key : null;
  cancelAnimationFrame(frame);
  if (opens) follow(key);
}

/**
 * Scrolls along while one card grows and another one shrinks: the clicked head stays under the
 * pointer and gives way only as far as its card needs room. A card taller than the list ends with
 * its top in sight, where building is. Not scrollIntoView: that could scroll the map as well.
 */
function follow(key: string) {
  const area = list.value;
  const card = area?.querySelector(`[data-ship="${key}"]`);
  if (!area || !card) return;
  const offset = () => card.getBoundingClientRect().top - area.getBoundingClientRect().top;
  const start = offset();
  const begin = performance.now();
  const step = () => {
    const progress = Math.min(1, (performance.now() - begin) / FOLLOW_MS);
    const room = area.clientHeight - EDGE - card.getBoundingClientRect().height;
    const wanted =
      start < EDGE ? start + (EDGE - start) * progress : Math.min(start, Math.max(EDGE, room));
    area.scrollTop += offset() - wanted;
    if (progress < 1) frame = requestAnimationFrame(step);
  };
  frame = requestAnimationFrame(step);
}

// A link to a ship elsewhere leads here: open its card and bring it into sight. A design this
// station cannot build yet has no card, then the list just opens.
watchEffect(
  () => {
    const key = stationStore.state.focusShip;
    if (!key || !list.value) return;
    stationStore.state.focusShip = null;
    if (!fleet.value.some((e) => e.definition.key === key)) return;
    roleFilter.value = 'all';
    chosenKey.value = key;
    cancelAnimationFrame(frame);
    void nextTick(() => {
      follow(key);
    });
  },
  { flush: 'post' }
);

function setFilter(role: SpacecraftRole | 'all') {
  roleFilter.value = role;
  if (openKey.value && !filteredFleet.value.some((e) => e.definition.key === openKey.value))
    chosenKey.value = null;
}

// Relative to the player's own fleet, so a ship that dominates in a stat always looks dominant.
const statMaxima = computed<Record<ShipStat, number>>(() => {
  const highest = (stat: ShipStat) => Math.max(1, ...fleet.value.map((e) => e.definition[stat]));
  return {
    attack: highest('attack'),
    defense: highest('defense'),
    speed: highest('speed'),
    cargo: highest('cargo'),
    miningRate: highest('miningRate'),
  };
});
</script>

<template>
  <div v-if="!response" class="flex flex-1 items-center justify-center">
    <p class="animate-pulse text-ui-muted">Loading fleet…</p>
  </div>

  <div v-else-if="fleet.length === 0" class="flex flex-1 items-center justify-center">
    <p class="text-ui-soft">No spacecraft available at this station.</p>
  </div>

  <div v-else class="flex flex-1 flex-col overflow-hidden text-sm">
    <!-- Role filter -->
    <div
      class="flex shrink-0 flex-wrap items-center gap-1 border-b border-ui-line px-[18px] py-2.5"
    >
      <button
        v-for="role in ['all' as const, ...uniqueRoles]"
        :key="role"
        type="button"
        class="ui-tab px-2.5 capitalize"
        :class="{ 'ui-tab-active': roleFilter === role }"
        @click="setFilter(role)"
      >
        {{ role }}
      </button>
    </div>

    <CrewBars :fleet="response" class="shrink-0 border-b border-ui-line px-[18px] py-2.5" />

    <!-- The list places its cards itself, so the browser must not correct the scroll position too. -->
    <div ref="list" class="min-h-0 flex-1 overflow-y-auto px-[18px] py-3.5 [overflow-anchor:none]">
      <ul class="flex flex-col gap-1" aria-label="Spacecraft">
        <ShipCard
          v-for="entry in filteredFleet"
          :key="entry.definition.key"
          :data-ship="entry.definition.key"
          :station-id="stationId"
          :ship="entry"
          :open="openKey === entry.definition.key"
          :crew="response[entry.definition.crewBuilding]"
          :build-time-factor="response.buildTimeFactor"
          :stat-maxima="statMaxima"
          @toggle="toggle(entry.definition.key)"
        />
        <li v-if="filteredFleet.length === 0" class="py-4 text-center text-ui-soft">
          No spacecraft of this role.
        </li>
      </ul>
    </div>

    <ProductionDock :station-id="stationId" />
  </div>
</template>
