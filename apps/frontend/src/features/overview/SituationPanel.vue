<script setup lang="ts">
import { computed } from 'vue';
import { useLogbookStore } from '../logbook/index.js';
import { BriefingCard } from '../onboarding/index.js';
import { useStationStore, type StationSection } from '../station/index.js';
import { formatAgo } from '../../shared/lib/format.js';
import { live } from '../../shared/lib/live.js';

// Station status, alerts and queues live in the HUD's station switcher; this column keeps the
// briefing and what happened while the player was away.
const { activeStationId } = defineProps<{ activeStationId: string }>();
const emit = defineEmits<{
  open: [stationId: string, section: StationSection | null];
  logbook: [];
  alliance: [];
}>();
const stationStore = useStationStore();
const logbook = useLogbookStore();

const now = computed(() => live.now);
const recent = computed(() => logbook.unseenLogbook.slice(0, 4));
const multiStation = computed(() => stationStore.state.stations.length > 1);
</script>

<template>
  <aside
    class="flex w-80 shrink-0 flex-col gap-6 overflow-y-auto border-r border-ui-line bg-ui-panel p-4 text-left text-sm text-ui-text"
    aria-label="Situation overview"
  >
    <BriefingCard
      @show="(section) => emit('open', activeStationId, section)"
      @alliance="emit('alliance')"
    />

    <section class="flex flex-col gap-2">
      <h2 class="ui-label">Since your last visit</h2>
      <p v-if="recent.length === 0" class="text-[13px] text-ui-dim">Nothing new.</p>
      <ul v-else class="flex flex-col gap-2">
        <li v-for="entry in recent" :key="entry.id" class="flex flex-col">
          <span class="text-[13px] text-ui-text">{{ entry.summary }}</span>
          <span class="text-xs text-ui-dim">
            {{ formatAgo(Date.parse(entry.occurredAt), now) }}
            <template v-if="multiStation && entry.stationId">
              at {{ stationStore.stationName(entry.stationId) }}
            </template>
          </span>
        </li>
      </ul>
      <button
        type="button"
        class="self-start text-[13px] text-ui-cyan hover:text-ui-bright"
        @click="emit('logbook')"
      >
        Open logbook<template v-if="recent.length > 0">
          ({{ logbook.unseenLogbook.length }} new)</template
        >
      </button>
    </section>
  </aside>
</template>
