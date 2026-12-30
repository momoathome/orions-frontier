<script setup lang="ts">
import { computed, ref } from 'vue';
import { forecastStorage } from '../mining/index.js';
import { useResearchStore } from '../research/index.js';
import { useStationStore } from '../station/index.js';
import { upcoming, type UpcomingEvent } from './attention.js';
import SituationIcon from './SituationIcon.vue';
import { useOverviewStore } from './store.js';
import { summarizeStationTrips } from './trips.js';
import { formatCountdown } from '../../shared/lib/format.js';
import { live } from '../../shared/lib/live.js';
import { queuedJobName } from '../../shared/lib/queue.js';

/** What finishes or arrives next at any station, docked below the scrolling column. */
const emit = defineEmits<{ open: [stationId: string] }>();
const stationStore = useStationStore();
const overview = useOverviewStore();
const research = useResearchStore();

const SHOWN = 3;
/** A storage that fills later than this is no news yet. */
const STORAGE_HOURS = 24;
const expanded = ref(false);

function stationEvents(id: string, ownIds: string[]): UpcomingEvent[] {
  const list: UpcomingEvent[] = [];
  const detail = stationStore.state.details[id];
  for (const job of detail?.buildSlots?.running ?? [])
    list.push({
      key: `build:${id}:${job.key}`,
      at: Date.parse(job.endsAt),
      title: `${queuedJobName(job)} ${job.targetLevel}`,
      stationId: id,
      tone: 'build',
    });
  for (const ship of detail?.fleet?.spacecrafts ?? [])
    for (const order of ship.buildOrders)
      list.push({
        key: `ship:${order.id}`,
        at: Date.parse(order.endsAt),
        title: order.amount > 1 ? `${ship.definition.name} ×${order.amount}` : ship.definition.name,
        stationId: id,
        tone: 'build',
      });
  for (const mission of summarizeStationTrips(overview.state.trips, id, ownIds, live.now).missions)
    list.push({
      key: `fleet:${id}:${mission.purpose}`,
      at: mission.nextAt,
      title: mission.count > 1 ? `${mission.title} ×${mission.count}` : mission.title,
      stationId: id,
      tone: 'fleet',
    });
  if (detail?.resources && detail.income) {
    const soonest = forecastStorage(
      detail.resources,
      detail.income,
      research.modifiers.visibleResources
    )
      .filter((entry) => entry.hoursToFull !== null && entry.hoursToFull <= STORAGE_HOURS)
      .sort((a, b) => (a.hoursToFull ?? 0) - (b.hoursToFull ?? 0))[0];
    if (soonest?.hoursToFull != null)
      list.push({
        key: `storage:${id}`,
        at: live.now + soonest.hoursToFull * 3_600_000,
        title: `${soonest.name} storage full`,
        stationId: id,
        tone: 'storage',
      });
  }
  return list;
}

const events = computed(() => {
  const ids = stationStore.state.stations.map((s) => s.id);
  const studies = research.running.map((tech): UpcomingEvent => ({
    key: `research:${tech.definition.key}`,
    at: Date.parse(tech.completesAt ?? ''),
    title: `${tech.definition.name} ${tech.level + 1}`,
    stationId: null,
    tone: 'research',
  }));
  return upcoming([...studies, ...ids.flatMap((id) => stationEvents(id, ids))], live.now);
});
const visible = computed(() => (expanded.value ? events.value : events.value.slice(0, SHOWN)));

const COLOR: Record<UpcomingEvent['tone'], string> = {
  build: 'text-ui-cyan',
  research: 'text-ui-purple',
  fleet: 'text-ui-blue',
  storage: 'text-ui-amber',
};
const until = (at: number) => {
  const minutes = Math.max(1, Math.ceil((at - live.now) / 60_000));
  return minutes < 60
    ? `${minutes}m`
    : `${Math.floor(minutes / 60)}h ${String(minutes % 60).padStart(2, '0')}m`;
};
function open({ stationId }: UpcomingEvent) {
  if (stationId) emit('open', stationId);
  else research.openView();
}
</script>

<template>
  <section
    class="flex shrink-0 flex-col gap-1 border-t border-ui-line-strong bg-ui-card px-3.5 py-3"
    aria-label="Coming up"
  >
    <div class="flex items-center gap-2 text-ui-muted">
      <SituationIcon name="clock" />
      <h2 class="flex-1 text-sm font-semibold text-ui-bright">Coming up</h2>
      <button
        v-if="events.length > SHOWN"
        type="button"
        class="text-xs text-ui-cyan hover:text-ui-bright"
        :aria-expanded="expanded"
        @click="expanded = !expanded"
      >
        {{ expanded ? 'Show less' : `+${events.length - SHOWN} more` }}
      </button>
    </div>
    <p v-if="events.length === 0" class="text-[13px] text-ui-muted">
      Nothing is being built, researched or flown.
    </p>
    <ol v-else class="-mx-1.5 max-h-[40dvh] overflow-y-auto">
      <li v-for="event in visible" :key="event.key">
        <button
          type="button"
          class="flex min-h-[26px] w-full items-center gap-2 rounded-md px-1.5 text-left hover:bg-[#13203a]"
          :title="formatCountdown(event.at, live.now)"
          @click="open(event)"
        >
          <SituationIcon :name="event.tone" :class="COLOR[event.tone]" />
          <span class="max-w-[65%] shrink-0 truncate text-[13px] text-ui-text">{{
            event.title
          }}</span>
          <span class="min-w-0 flex-1 truncate text-xs text-ui-muted">{{
            event.stationId ? stationStore.stationName(event.stationId) : ''
          }}</span>
          <span class="ui-num shrink-0 text-xs text-ui-text">{{ until(event.at) }}</span>
        </button>
      </li>
    </ol>
  </section>
</template>
