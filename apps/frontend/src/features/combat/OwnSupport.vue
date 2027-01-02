<script setup lang="ts">
import { computed, ref } from 'vue';
import { useStationStore } from '../station/index.js';
import LaunchFleetModal from './LaunchFleetModal.vue';
import { readyFighters, readyText } from './fighters.js';

/** Calls in combat ships from the player's other stations to defend this one. */
const { stationId, urgent } = defineProps<{
  stationId: string;
  /** An attack is on its way here. */
  urgent: boolean;
}>();
const emit = defineEmits<{ sent: [] }>();
const stationStore = useStationStore();

/** This station, as the fleet window shows a target. */
const target = computed(() => {
  const station = stationStore.state.stations.find((s) => s.id === stationId);
  return (
    station && {
      ...station,
      allianceTag: null,
      ownerName: 'Your station',
      ownerType: 'player' as const,
      isOwn: true,
      scanned: true,
      coreProtected: null,
    }
  );
});

/** The other stations, nearest first: their ships arrive soonest. */
const origins = computed(() => {
  const host = target.value;
  if (!host) return [];
  return stationStore.state.stations
    .filter((s) => s.id !== stationId)
    .map((s) => {
      const detail = stationStore.state.details[s.id];
      return {
        id: s.id,
        name: s.name,
        distance: Math.hypot(s.x - host.x, s.y - host.y),
        fighters: readyFighters(detail),
        readyText: readyText(detail),
      };
    })
    .sort((a, b) => a.distance - b.distance);
});

const originId = ref<string | null>(null);
const origin = computed(() => origins.value.find((entry) => entry.id === originId.value));

function onLaunched() {
  if (originId.value) void stationStore.refreshStation(originId.value);
  originId.value = null;
  emit('sent');
}
</script>

<template>
  <template v-if="target && origins.length > 0">
    <h3 class="ui-label mt-2">Call in ships</h3>
    <div
      v-for="entry in origins"
      :key="entry.id"
      class="flex items-center justify-between gap-3 rounded-lg border border-ui-line px-3 py-2.5"
    >
      <div class="flex min-w-0 flex-col">
        <span class="break-words text-ui-bright">From {{ entry.name }}</span>
        <span class="text-xs text-ui-muted">
          {{ entry.readyText }} · {{ entry.distance.toFixed(0) }} u
        </span>
      </div>
      <button
        type="button"
        class="ui-btn shrink-0"
        :class="{ 'ui-btn-primary': urgent && entry.fighters.length > 0 }"
        :disabled="entry.fighters.length === 0"
        :aria-label="`Call in ships from ${entry.name}`"
        @click="originId = entry.id"
      >
        Call in
      </button>
    </div>
    <LaunchFleetModal
      v-if="origin"
      :station="target"
      :origin="origin"
      :distance="origin.distance"
      :fighters="origin.fighters"
      allied
      :last-scouting="null"
      :pact="null"
      @close="originId = null"
      @launched="onLaunched"
    />
  </template>
</template>
