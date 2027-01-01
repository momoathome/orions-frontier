<script setup lang="ts">
import { computed, ref } from 'vue';
import type { LogbookEntryType } from '@orions-frontier/shared';
import LoadMoreButton from '../../shared/ui/LoadMoreButton.vue';
import UiModal from '../../shared/ui/UiModal.vue';
import { CombatReportDetail } from '../combat/index.js';
import { useStationStore } from '../station/index.js';
import { useLogbookStore } from './store.js';

/** Entries on the left, the chosen combat report on the right, so several battles read in a row. */
const { stationId } = defineProps<{ stationId: string }>();
const emit = defineEmits<{ close: [] }>();
const logbook = useLogbookStore();
const stationStore = useStationStore();
// The store keeps the logbook current; reload once on open for entries no event announces.
const loaded = ref(false);
void logbook.refreshLogbook().then(() => (loaded.value = true));

const TYPE_STYLE: Record<LogbookEntryType, { label: string; dot: string }> = {
  building_completed: { label: 'Building', dot: 'bg-cyan-400' },
  defense_completed: { label: 'Defense', dot: 'bg-sky-400' },
  spacecraft_completed: { label: 'Shipyard', dot: 'bg-indigo-400' },
  miners_assigned: { label: 'Mining', dot: 'bg-yellow-300' },
  warp_skipped: { label: 'Warp', dot: 'bg-fuchsia-400' },
  storage_full: { label: 'Mining', dot: 'bg-yellow-300' },
  transport_delivered: { label: 'Transport', dot: 'bg-sky-300' },
  research_completed: { label: 'Research', dot: 'bg-green-400' },
  queue_job_dropped: { label: 'Queue', dot: 'bg-slate-400' },
  world_mission_completed: { label: 'Mission', dot: 'bg-amber-300' },
  colony_established: { label: 'Colony', dot: 'bg-amber-400' },
  combat_resolved: { label: 'Attack', dot: 'bg-rose-400' },
  combat_defended: { label: 'Defense', dot: 'bg-rose-500' },
  loot_delivered: { label: 'Loot', dot: 'bg-orange-400' },
  alliance: { label: 'Alliance', dot: 'bg-violet-400' },
  onboarding_chapter_completed: { label: 'Briefing', dot: 'bg-emerald-400' },
  achievement_unlocked: { label: 'Award', dot: 'bg-ui-amber' },
  station_changed_by_operator: { label: 'Operator', dot: 'bg-slate-300' },
  operator_grant: { label: 'Operator', dot: 'bg-slate-300' },
  contract_collected: { label: 'Relay', dot: 'bg-teal-300' },
  flight_ended_by_operator: { label: 'Operator', dot: 'bg-slate-300' },
};

const FILTERS = {
  all: { label: 'All', types: null },
  combat: { label: 'Combat', types: ['combat_resolved', 'combat_defended', 'loot_delivered'] },
  construction: {
    label: 'Construction',
    types: ['building_completed', 'defense_completed', 'queue_job_dropped'],
  },
  fleet: {
    label: 'Fleet',
    types: [
      'spacecraft_completed',
      'miners_assigned',
      'warp_skipped',
      'storage_full',
      'transport_delivered',
    ],
  },
  research: { label: 'Research', types: ['research_completed'] },
  missions: { label: 'Missions', types: ['world_mission_completed', 'colony_established'] },
} satisfies Record<string, { label: string; types: LogbookEntryType[] | null }>;
type Filter = keyof typeof FILTERS;
const filter = ref<Filter>('all');
const picked = ref<string | null>(null);
/** The newest battle until the player picks one; null without any battle. */
const shown = computed(
  () => picked.value ?? logbook.state.logbook.find((entry) => entry.combatId)?.combatId ?? null
);

const timeline = computed(() =>
  logbook.state.logbook
    .filter((entry) => {
      const types: readonly LogbookEntryType[] | null = FILTERS[filter.value].types;
      return types === null || types.includes(entry.type);
    })
    .map((entry) => ({
      ...entry,
      style: TYPE_STYLE[entry.type],
      otherStation: entry.stationId !== null && entry.stationId !== stationId,
      time: new Date(entry.occurredAt).toLocaleString(undefined, {
        day: '2-digit',
        month: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
      }),
    }))
);
</script>

<template>
  <UiModal title="Logbook" :size="shown ? 'xl' : 'md'" steady flush @close="emit('close')">
    <div class="logbook" :class="{ split: shown, reading: picked }">
      <div class="entries flex min-h-0 min-w-0 flex-col gap-3 px-5 py-4 low:py-2.5">
        <nav class="flex shrink-0 flex-wrap gap-1" aria-label="Logbook filter">
          <button
            v-for="(option, key) in FILTERS"
            :key="key"
            type="button"
            class="ui-tab"
            :class="{ 'ui-tab-active': filter === key }"
            :aria-pressed="filter === key"
            @click="filter = key"
          >
            {{ option.label }}
          </button>
        </nav>
        <p v-if="loaded && timeline.length === 0" class="m-auto text-ui-muted">No entries yet</p>
        <ol v-else class="-mx-2 min-h-0 flex-1 overflow-y-auto">
          <li v-for="entry in timeline" :key="entry.id" class="border-b border-ui-line/60">
            <component
              :is="entry.combatId ? 'button' : 'div'"
              :type="entry.combatId ? 'button' : undefined"
              class="flex w-full flex-col gap-0.5 rounded-md px-2 py-2 text-left"
              :class="{
                'cursor-pointer hover:bg-ui-card': entry.combatId,
                'bg-ui-cyan/10 hover:bg-ui-cyan/10': entry.combatId && entry.combatId === shown,
              }"
              :aria-pressed="entry.combatId ? entry.combatId === shown : undefined"
              @click="entry.combatId && (picked = entry.combatId)"
            >
              <span class="flex items-center gap-2 text-xs text-ui-muted">
                <span class="h-2 w-2 shrink-0 rounded-full" :class="entry.style.dot" />
                <span>{{ entry.style.label }}</span>
                <span v-if="entry.otherStation" class="truncate">
                  · {{ stationStore.stationName(entry.stationId ?? '') }}
                </span>
                <time class="ui-num ml-auto shrink-0" :datetime="entry.occurredAt">
                  {{ entry.time }}
                </time>
              </span>
              <span class="flex items-baseline justify-between gap-3 pl-4 text-ui-text">
                {{ entry.summary }}
                <span v-if="entry.combatId" class="shrink-0 text-xs text-ui-cyan">Report ›</span>
              </span>
            </component>
          </li>
        </ol>
        <LoadMoreButton v-if="logbook.hasOlderLogbook()" :load="logbook.loadOlderLogbook" />
      </div>

      <section v-if="shown" class="reading-pane" aria-label="Combat report">
        <button type="button" class="ui-btn back h-9 self-start px-3" @click="picked = null">
          ← All entries
        </button>
        <CombatReportDetail :combat-id="shown" />
      </section>
    </div>
  </UiModal>
</template>

<style scoped>
.logbook {
  flex: 1;
  min-height: 0;
  display: grid;
  grid-template: minmax(0, 1fr) / minmax(0, 1fr);
}
.split {
  grid-template-columns: minmax(300px, 3fr) minmax(0, 7fr);
}
.reading-pane {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 16px 20px;
  overflow-y: auto;
  border-left: 1px solid var(--color-ui-line);
  background: color-mix(in srgb, var(--color-ui-card) 35%, transparent);
}
.back {
  display: none;
}
@media (max-height: 720px) {
  .reading-pane {
    padding-block: 10px;
  }
}
/* No room for both: the report replaces the entries once one is picked. */
@container window (max-width: 1000px) {
  .split {
    grid-template-columns: minmax(0, 1fr);
  }
  .split:not(.reading) .reading-pane,
  .reading .entries {
    display: none;
  }
  .reading-pane {
    border-left: 0;
  }
  .back {
    display: inline-flex;
  }
}
</style>
