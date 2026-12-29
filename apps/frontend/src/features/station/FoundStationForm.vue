<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import type { SlotMapResponse, SlotView } from '@orions-frontier/shared';
import { ApiError, apiClient, apiErrorMessage } from '../../shared/api/api-client';
import { mapBounds, pickInitialSlot, sectorBounds } from '../../shared/lib/slot-map';

const emit = defineEmits<{ feedback: [] }>();

const name = ref('Frontier Station');
const error = ref<string | null>(null);
const creating = ref(false);
const map = ref<SlotMapResponse | null>(null);
const selectedId = ref<string | null>(null);

/** World radius per size, as on the map: large reads at a glance, massive stands out. */
const ROCK_RADIUS = { small: 25, medium: 35, large: 75, massive: 110 } as const;

const viewBox = computed(() => {
  if (!map.value) return '0 0 1 1';
  const { x, y, width, height } = mapBounds(map.value);
  return `${x} ${y} ${width} ${height}`;
});
const selected = computed(() => map.value?.slots.find((slot) => slot.id === selectedId.value));
const freeCount = computed(
  () => map.value?.slots.filter((slot) => slot.state === 'free').length ?? 0
);
const legend = [
  { dot: 'bg-ui-cyan', label: 'Selected' },
  { dot: 'bg-ui-green', label: 'Free' },
  { dot: 'bg-ui-muted', label: 'Taken' },
  { dot: 'bg-ui-amber', label: 'Colony on its way' },
  { dot: 'bg-ui-dim', label: 'Asteroid' },
  { dot: 'bg-ui-text', label: 'Massive asteroid' },
];
const slotLabel = (slot: SlotView) =>
  slot.station
    ? `${slot.station.name} (${slot.station.ownerType})`
    : `Free slot in sector ${slot.sectorX}, ${slot.sectorY}`;

async function loadMap() {
  map.value = await apiClient.get<SlotMapResponse>('/world/spawn-slots');
  selectedId.value = pickInitialSlot(map.value, selectedId.value);
}

async function create() {
  creating.value = true;
  error.value = null;
  try {
    await apiClient.post('/stations', { name: name.value, slotId: selectedId.value ?? undefined });
    // The map boots from the station list; a fresh start is the simplest way in.
    window.location.reload();
  } catch (cause) {
    error.value = apiErrorMessage(cause, 'Station creation failed');
    // Someone took the slot first: show the current slots again.
    if (cause instanceof ApiError && cause.status === 409) await loadMap().catch(() => undefined);
  } finally {
    creating.value = false;
  }
}

onMounted(() =>
  loadMap().catch((cause: unknown) => {
    error.value = apiErrorMessage(cause, 'The map could not be loaded');
  })
);
</script>

<template>
  <div class="absolute inset-0 z-30 flex overflow-auto bg-ui-bg p-4">
    <div class="m-auto flex w-full max-w-2xl flex-col items-center gap-3">
      <form class="ui-card w-full gap-4 p-6" @submit.prevent="create">
        <h1 class="text-xl font-semibold text-ui-bright">Found your first station</h1>
        <p class="text-ui-soft">Pick a free slot.</p>
        <svg
          v-if="map"
          :viewBox="viewBox"
          class="aspect-square w-full rounded border border-ui-line bg-ui-panel"
          role="group"
          aria-label="Station slots"
        >
          <rect
            v-for="sector in map.sectors"
            :key="`${sector.sectorX},${sector.sectorY}`"
            v-bind="sectorBounds(sector, map.sectorSize)"
            class="fill-none stroke-ui-line"
            stroke-width="20"
          />
          <circle
            v-for="(rock, index) in map.asteroids"
            :key="index"
            :cx="rock.x"
            :cy="rock.y"
            :r="ROCK_RADIUS[rock.size]"
            :class="rock.size === 'massive' ? 'fill-ui-text' : 'fill-ui-dim'"
          />
          <g v-for="slot in map.slots" :key="slot.id">
            <circle
              v-if="slot.state === 'free'"
              :cx="slot.x"
              :cy="slot.y"
              :r="slot.id === selectedId ? 260 : 170"
              :class="slot.id === selectedId ? 'fill-ui-cyan' : 'fill-ui-green'"
              class="cursor-pointer"
              role="button"
              tabindex="0"
              :aria-label="slotLabel(slot)"
              :aria-pressed="slot.id === selectedId"
              @click="selectedId = slot.id"
              @keydown.enter.prevent="selectedId = slot.id"
              @keydown.space.prevent="selectedId = slot.id"
            />
            <circle
              v-else
              :cx="slot.x"
              :cy="slot.y"
              r="150"
              :class="slot.state === 'reserved' ? 'fill-ui-amber' : 'fill-ui-muted'"
            >
              <title>{{ slot.state === 'reserved' ? 'Colony on its way' : slotLabel(slot) }}</title>
            </circle>
          </g>
        </svg>
        <ul class="flex flex-wrap gap-x-4 gap-y-1 text-xs text-ui-muted" aria-label="Legend">
          <li v-for="item in legend" :key="item.label" class="flex items-center gap-1.5">
            <span class="size-2.5 rounded-full" :class="item.dot" aria-hidden="true" />
            {{ item.label }}
          </li>
        </ul>
        <p class="text-sm text-ui-muted">
          {{ freeCount }} free slots.
          <span v-if="selected"
            >Selected: sector {{ selected.sectorX }}, {{ selected.sectorY }}.</span
          >
        </p>
        <label class="flex flex-col gap-1 text-sm text-ui-muted">
          Station name
          <input v-model.trim="name" required maxlength="128" class="ui-input" />
        </label>
        <p v-if="error" class="text-ui-red" role="alert">{{ error }}</p>
        <button type="submit" :disabled="creating || !selectedId" class="ui-btn ui-btn-primary">
          {{ creating ? 'Founding…' : 'Start here' }}
        </button>
      </form>
      <button
        type="button"
        class="rounded px-4 py-3 text-[13px] text-ui-muted hover:text-ui-text hover:underline focus-visible:outline-2 focus-visible:outline-ui-cyan"
        @click="emit('feedback')"
      >
        Feedback
      </button>
    </div>
  </div>
</template>
