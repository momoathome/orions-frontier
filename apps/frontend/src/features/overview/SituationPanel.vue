<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useCombatStore } from '../combat/index.js';
import { forecastStorage } from '../mining/index.js';
import { NotificationHint } from '../notifications/index.js';
import { BriefingCard } from '../onboarding/index.js';
import { useResearchStore } from '../research/index.js';
import { useStationStore, type StationSection } from '../station/index.js';
import { attentionItems, upcoming, type StationStatus, type UpcomingEvent } from './attention.js';
import { HORIZONS, attentionPrefs } from './attention-prefs.js';
import AwaySummary from './AwaySummary.vue';
import { useOverviewStore, type AlertTone } from './store.js';
import { summarizeStationTrips } from './trips.js';
import { formatCountdown } from '../../shared/lib/format.js';
import { live } from '../../shared/lib/live.js';
import { queuedJobName } from '../../shared/lib/queue.js';

// The map stays the main screen; this column says only where the player is needed and what is next.
const { activeStationId } = defineProps<{ activeStationId: string }>();
const emit = defineEmits<{
  open: [stationId: string, section: StationSection | null];
  logbook: [];
  alliance: [];
}>();
defineSlots<{ default?: () => unknown }>();

/** False while the column still slides in: until then the map keeps its width. */
const expanded = ref(!attentionPrefs.collapsed);
watch(
  () => attentionPrefs.collapsed,
  (collapsed) => {
    if (collapsed) expanded.value = false;
  }
);
const stationStore = useStationStore();
const overview = useOverviewStore();
const combat = useCombatStore();
const research = useResearchStore();

const now = computed(() => live.now);
const stations = computed(() => stationStore.state.stations);
const ids = computed(() => stations.value.map((s) => s.id));
const attacks = computed(() =>
  combat.state.combats.filter(
    (report) => report.status === 'traveling' && ids.value.includes(report.defenderStationId)
  )
);

const status = computed<StationStatus[]>(() =>
  stations.value.map((s) => {
    const slots = stationStore.state.details[s.id]?.buildSlots;
    const arrivals = attacks.value
      .filter((report) => report.defenderStationId === s.id)
      .map((report) => Date.parse(report.arrivesAt));
    return {
      id: s.id,
      name: s.name,
      attackAt: arrivals.length > 0 ? Math.min(...arrivals) : null,
      attacks: arrivals.length,
      idleMiners: stationStore.stationFleet(s.id).idleMiners,
      storage: stationStore.stationStorage(s.id),
      freeBuildSlots: slots ? Math.max(0, slots.total - slots.used) : 0,
    };
  })
);

const researchSlots = computed(() => {
  const value = research.state.research;
  const slots = value?.slots ?? 0;
  const running = research.running.length;
  // A free slot only matters while something can be started.
  const orderable = value?.technologies.some((t) => t.next && t.blockers.length === 0) ?? false;
  return { slots, running, free: orderable ? Math.max(0, slots - running) : 0 };
});

const LONG_WAIT_MS = 30 * 60 * 1_000;
/** Attacked before, or waiting for something longer than anyone watches a tab. */
const wouldMissNews = computed(
  () =>
    combat.state.combats.some((report) => ids.value.includes(report.defenderStationId)) ||
    research.running.some((t) => Date.parse(t.completesAt ?? '') - now.value > LONG_WAIT_MS)
);

const items = computed(() => attentionItems(status.value, researchSlots.value, now.value));

const TONE: Record<AlertTone, { row: string; icon: string; text: string }> = {
  danger: {
    row: 'border-[#4a2226] bg-[#1c0f13] shadow-[inset_3px_0_0_var(--color-ui-red)]',
    icon: 'bg-[#2a1214] text-ui-red',
    text: 'text-ui-red',
  },
  warning: {
    row: 'border-[#3a2e14] bg-[#141109] shadow-[inset_3px_0_0_var(--color-ui-amber)]',
    icon: 'bg-[#1d170b] text-ui-amber',
    text: 'text-ui-amber',
  },
  info: {
    row: 'border-[#18414a] bg-[#0b161d] shadow-[inset_3px_0_0_var(--color-ui-cyan)]',
    icon: 'bg-[#0c2026] text-ui-cyan',
    text: 'text-ui-cyan',
  },
};
const ICON = {
  attack: 'M6 2v5M6 9.5v.5',
  idle: 'M2 10l5-5M5 3c2-1 4 0 5 2M8 2l2 2',
  storage: 'M2 3h8v7H2zM2 6h8',
  build: 'M2 10h8M3 10V5l3-3 3 3v5',
  research: 'M4.5 2h3M5 2v3L2.5 10h7L7 5V2',
};

function act(item: { stationId: string | null; section: StationSection | null }) {
  if (item.stationId) emit('open', item.stationId, item.section);
  else research.openView();
}

const events = computed<UpcomingEvent[]>(() => {
  const list: UpcomingEvent[] = [];
  for (const report of attacks.value)
    list.push({
      key: `attack:${report.id}`,
      at: Date.parse(report.arrivesAt),
      title: 'Attack lands',
      stationId: report.defenderStationId,
      tone: 'attack',
    });
  for (const tech of research.running)
    list.push({
      key: `research:${tech.definition.key}`,
      at: Date.parse(tech.completesAt ?? ''),
      title: `${tech.definition.name} ${tech.level + 1}`,
      stationId: null,
      tone: 'research',
    });
  for (const s of stations.value) {
    const detail = stationStore.state.details[s.id];
    for (const job of detail?.buildSlots?.running ?? [])
      list.push({
        key: `build:${s.id}:${job.key}`,
        at: Date.parse(job.endsAt),
        title: `${queuedJobName(job)} ${job.targetLevel}`,
        stationId: s.id,
        tone: 'build',
      });
    for (const ship of detail?.fleet?.spacecrafts ?? [])
      for (const order of ship.buildOrders)
        list.push({
          key: `ship:${order.id}`,
          at: Date.parse(order.endsAt),
          title:
            order.amount > 1 ? `${ship.definition.name} ×${order.amount}` : ship.definition.name,
          stationId: s.id,
          tone: 'build',
        });
    const { missions } = summarizeStationTrips(overview.state.trips, s.id, ids.value, now.value);
    for (const mission of missions)
      list.push({
        key: `fleet:${s.id}:${mission.purpose}`,
        at: mission.nextAt,
        title: mission.count > 1 ? `${mission.title} ×${mission.count}` : mission.title,
        stationId: s.id,
        tone: 'fleet',
      });
    if (detail?.resources && detail.income) {
      const soonest = forecastStorage(
        detail.resources,
        detail.income,
        research.modifiers.visibleResources
      )
        .filter((entry) => entry.hoursToFull !== null)
        .sort((a, b) => (a.hoursToFull ?? 0) - (b.hoursToFull ?? 0))[0];
      if (soonest?.hoursToFull != null)
        list.push({
          key: `storage:${s.id}`,
          at: now.value + soonest.hoursToFull * 3_600_000,
          title: `${soonest.name} storage full`,
          stationId: s.id,
          tone: 'storage',
        });
    }
  }
  return list.filter((event) => Number.isFinite(event.at));
});
const soon = computed(() => upcoming(events.value, now.value, attentionPrefs.horizon, 6));
const EVENT_DOT: Record<UpcomingEvent['tone'], string> = {
  attack: 'bg-ui-red',
  build: 'bg-ui-cyan',
  research: 'bg-ui-purple',
  fleet: 'bg-ui-blue',
  storage: 'bg-ui-amber',
};
const until = (at: number) => {
  const minutes = Math.max(1, Math.ceil((at - now.value) / 60_000));
  return minutes < 60
    ? `${minutes}m`
    : `${Math.floor(minutes / 60)}h ${String(minutes % 60).padStart(2, '0')}m`;
};
const where = (stationId: string | null) =>
  stationId ? stationStore.stationName(stationId) : 'Account';

const empire = computed(() =>
  status.value.map((s) => {
    const slots = stationStore.state.details[s.id]?.buildSlots;
    const miners = (stationStore.state.details[s.id]?.fleet?.spacecrafts ?? [])
      .filter((ship) => ship.definition.role === 'miner' && ship.definition.miningRate > 0)
      .reduce((sum, ship) => sum + ship.amount, 0);
    return {
      ...s,
      slots: Array.from({ length: slots?.total ?? 0 }, (_, index) => index < (slots?.used ?? 0)),
      slotTitle: slots ? `${slots.used} of ${slots.total} build slots busy` : 'Build slots',
      miners: `${miners - s.idleMiners}/${miners}`,
      fill: Math.round(Math.min(1, s.storage.fill) * 100),
    };
  })
);

const collapsedIcons = computed(() =>
  (['danger', 'warning', 'info'] as const).flatMap((tone) => {
    const group = items.value.filter((item) => item.tone === tone);
    return group[0]
      ? [{ tone, count: group.length, path: ICON[group[0].key], title: group[0].title }]
      : [];
  })
);
</script>

<template>
  <!-- The map gets its new width in one step, hidden under the moving column; resizing it on every
       frame would stutter. -->
  <div
    class="relative z-30 shrink-0"
    :class="attentionPrefs.collapsed || !expanded ? 'w-14' : 'w-80'"
  >
    <aside
      v-if="attentionPrefs.collapsed || !expanded"
      :inert="!attentionPrefs.collapsed"
      class="absolute inset-y-0 left-0 flex w-14 flex-col items-center gap-2.5 border-r border-ui-line bg-ui-panel pt-3"
      aria-label="Overview"
    >
      <button
        type="button"
        class="ui-btn ui-btn-icon"
        aria-label="Expand overview"
        title="Expand overview"
        @click="attentionPrefs.collapsed = false"
      >
        »
      </button>
      <button
        v-for="icon in collapsedIcons"
        :key="icon.tone"
        type="button"
        class="relative flex h-9 w-9 items-center justify-center rounded-lg"
        :class="TONE[icon.tone].icon"
        :title="icon.title"
        @click="attentionPrefs.collapsed = false"
      >
        <svg
          class="h-3.5 w-3.5"
          viewBox="0 0 12 12"
          fill="none"
          stroke="currentColor"
          stroke-width="1.6"
          stroke-linecap="round"
          stroke-linejoin="round"
          aria-hidden="true"
        >
          <path :d="icon.path" />
        </svg>
        <span
          class="ui-num absolute -top-1 -right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-current px-1 text-[10px] font-bold"
          ><span class="text-ui-bg">{{ icon.count }}</span></span
        >
      </button>
    </aside>

    <Transition name="ui-side" @after-enter="expanded = true">
      <aside
        v-if="!attentionPrefs.collapsed"
        class="absolute inset-y-0 left-0 flex w-80 flex-col gap-5 overflow-y-auto border-r border-ui-line bg-ui-panel p-3.5 text-left text-sm text-ui-text"
        aria-label="Overview"
      >
        <div class="flex items-center gap-2">
          <!-- The map's search, from the map view. -->
          <slot />
          <button
            type="button"
            class="ui-btn ui-btn-icon h-8 w-8 shrink-0 text-base"
            aria-label="Collapse overview"
            title="Collapse overview"
            @click="attentionPrefs.collapsed = true"
          >
            «
          </button>
        </div>

        <BriefingCard
          @show="(section) => emit('open', activeStationId, section)"
          @alliance="emit('alliance')"
        />
        <NotificationHint :relevant="wouldMissNews" />

        <section class="flex flex-col gap-1.5" aria-label="Needs you now">
          <div class="flex items-center justify-between">
            <h2 class="ui-label">Needs you now</h2>
            <span v-if="items.length > 0" class="ui-num text-xs text-ui-muted">{{
              items.length
            }}</span>
          </div>
          <p
            v-if="items.length === 0"
            class="rounded-lg border border-dashed border-ui-line-strong px-3 py-2.5 text-[13px] text-ui-muted"
          >
            All quiet. Nothing needs you right now.
          </p>
          <button
            v-for="item in items"
            :key="item.key"
            type="button"
            class="flex items-center gap-2.5 rounded-lg border px-2.5 py-2 text-left transition hover:brightness-125 active:scale-[0.985]"
            :class="TONE[item.tone].row"
            @click="act(item)"
          >
            <span
              class="flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-md"
              :class="TONE[item.tone].icon"
            >
              <svg
                class="h-3 w-3"
                viewBox="0 0 12 12"
                fill="none"
                stroke="currentColor"
                stroke-width="1.6"
                stroke-linecap="round"
                stroke-linejoin="round"
                aria-hidden="true"
              >
                <path :d="ICON[item.key]" />
              </svg>
            </span>
            <span class="flex min-w-0 flex-1 flex-col">
              <span class="truncate text-[13px] font-semibold text-ui-bright">{{
                item.title
              }}</span>
              <span class="truncate text-xs text-ui-muted">{{ item.detail }}</span>
            </span>
            <span class="ui-num text-xs" :class="TONE[item.tone].text">{{ item.badge }}</span>
          </button>
        </section>

        <section class="flex flex-col gap-1.5" aria-label="Coming up">
          <div class="flex items-center justify-between">
            <h2 class="ui-label">Coming up</h2>
            <div class="flex gap-1" role="group" aria-label="Look ahead">
              <button
                v-for="hours in HORIZONS"
                :key="hours"
                type="button"
                class="ui-num h-[22px] rounded-[5px] border px-1.5 text-[11px] transition"
                :class="
                  attentionPrefs.horizon === hours
                    ? 'border-[#1f5b66] bg-[#0c2026] text-ui-cyan'
                    : 'border-ui-line-strong text-ui-muted hover:text-ui-text'
                "
                :aria-pressed="attentionPrefs.horizon === hours"
                @click="attentionPrefs.horizon = hours"
              >
                {{ hours }}h
              </button>
            </div>
          </div>
          <p v-if="soon.shown.length === 0" class="px-2 text-[13px] text-ui-dim">
            Nothing in the next {{ attentionPrefs.horizon }} h.
          </p>
          <ol class="flex flex-col">
            <li v-for="event in soon.shown" :key="event.key">
              <button
                type="button"
                class="flex w-full items-center gap-2.5 rounded-md px-2 py-1.5 text-left hover:bg-[#13203a]"
                :title="formatCountdown(event.at, now)"
                @click="act({ stationId: event.stationId, section: null })"
              >
                <span
                  class="ui-num w-14 shrink-0 text-xs"
                  :class="event.at - now <= 15 * 60_000 ? 'text-ui-bright' : 'text-ui-muted'"
                  >{{ until(event.at) }}</span
                >
                <span class="h-1.5 w-1.5 shrink-0 rounded-[2px]" :class="EVENT_DOT[event.tone]" />
                <span class="flex min-w-0 flex-1 flex-col">
                  <span class="truncate text-[13px] text-ui-text">{{ event.title }}</span>
                  <span class="truncate text-[11px] text-ui-dim">{{ where(event.stationId) }}</span>
                </span>
              </button>
            </li>
          </ol>
          <span v-if="soon.more > 0" class="px-2 text-xs text-ui-dim"
            >+{{ soon.more }} more in the next {{ attentionPrefs.horizon }} h</span
          >
        </section>

        <section class="flex flex-col gap-1" aria-label="Empire">
          <div class="flex items-center justify-between">
            <h2 class="ui-label">Empire</h2>
            <span class="text-xs text-ui-dim"
              >{{ empire.length }} {{ empire.length === 1 ? 'station' : 'stations' }}</span
            >
          </div>
          <div
            class="flex gap-2.5 px-2 text-[10px] tracking-[0.08em] text-ui-dim"
            aria-hidden="true"
          >
            <span class="flex-1">STATION</span><span class="w-9 text-center">BUILD</span
            ><span class="w-11 text-center">MINERS</span
            ><span class="w-11 text-right">STORAGE</span>
          </div>
          <button
            v-for="row in empire"
            :key="row.id"
            type="button"
            class="flex items-center gap-2.5 rounded-md px-2 py-1.5 text-left hover:bg-[#13203a]"
            :class="{ 'bg-[#122036]': row.id === activeStationId }"
            @click="emit('open', row.id, 'overview')"
          >
            <span
              class="h-[7px] w-[7px] shrink-0 rounded-full"
              :class="row.attackAt !== null ? 'bg-ui-red' : 'bg-ui-green'"
              :aria-label="row.attackAt !== null ? 'Under attack' : 'Quiet'"
            />
            <span class="min-w-0 flex-1 truncate text-[13px] text-ui-text">{{ row.name }}</span>
            <span class="flex w-9 justify-center gap-[3px]" :title="row.slotTitle">
              <span
                v-for="(busy, index) in row.slots"
                :key="index"
                class="h-1.5 w-1.5 rounded-[2px]"
                :class="busy ? 'bg-ui-cyan' : 'bg-ui-line-strong'"
              />
            </span>
            <span
              class="ui-num w-11 text-center text-xs"
              :class="row.idleMiners > 0 ? 'text-ui-amber' : 'text-ui-muted'"
              :title="`${row.miners} miners working`"
              >{{ row.miners }}</span
            >
            <span
              class="flex w-11 flex-col items-end gap-[3px]"
              :title="`Fullest storage ${row.fill}%`"
            >
              <span
                class="ui-num text-[11px]"
                :class="row.fill >= 90 ? 'text-ui-amber' : 'text-ui-muted'"
                >{{ row.fill }}%</span
              >
              <span class="h-[3px] w-11 overflow-hidden rounded-full bg-ui-line">
                <span
                  class="block h-full"
                  :class="row.fill >= 90 ? 'bg-ui-amber' : 'bg-ui-blue'"
                  :style="{ width: `${row.fill}%` }"
                />
              </span>
            </span>
          </button>
        </section>
      </aside>
    </Transition>
  </div>

  <AwaySummary
    @open="(stationId, section) => emit('open', stationId, section)"
    @logbook="emit('logbook')"
  />
</template>
