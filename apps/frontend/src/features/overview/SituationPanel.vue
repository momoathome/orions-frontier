<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useCombatStore } from '../combat/index.js';
import { RelayCard, useContractStore } from '../contracts/index.js';
import { NotificationHint } from '../notifications/index.js';
import { BriefingCard } from '../onboarding/index.js';
import { useResearchStore } from '../research/index.js';
import { useStationStore, type StationSection } from '../station/index.js';
import {
  attackedStations,
  stationsByTasks,
  type StationStatus,
  type StationTask,
} from './attention.js';
import { attentionPrefs } from './attention-prefs.js';
import AwaySummary from './AwaySummary.vue';
import ComingUp from './ComingUp.vue';
import SituationIcon, { type SituationIconName } from './SituationIcon.vue';
import type { AlertTone } from './store.js';
import { formatCountdown } from '../../shared/lib/format.js';
import { live } from '../../shared/lib/live.js';

// The map stays the main screen; this column says only where the player is needed and what is next.
const { activeStationId } = defineProps<{ activeStationId: string }>();
const emit = defineEmits<{
  open: [stationId: string, section: StationSection | null];
  logbook: [];
  alliance: [];
  frontier: [];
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
const combat = useCombatStore();
const contracts = useContractStore();
const research = useResearchStore();

const status = computed<StationStatus[]>(() =>
  stationStore.state.stations.map((s) => {
    const slots = stationStore.state.details[s.id]?.buildSlots;
    return {
      id: s.id,
      name: s.name,
      attacks: combat.state.combats
        .filter((report) => report.status === 'traveling' && report.defenderStationId === s.id)
        .map((report) => Date.parse(report.arrivesAt))
        .sort((a, b) => a - b),
      idleMiners: stationStore.stationFleet(s.id).idleMiners,
      storage: stationStore.stationStorage(s.id),
      freeBuildSlots: slots ? Math.max(0, slots.total - slots.used) : 0,
    };
  })
);
const attacked = computed(() => attackedStations(status.value));
const attackCount = computed(() => attacked.value.reduce((sum, s) => sum + s.attacks.length, 0));
const stations = computed(() => stationsByTasks(status.value));

const freeResearchSlots = computed(() => {
  const value = research.state.research;
  // A free slot only matters while something can be started.
  const orderable = value?.technologies.some((t) => t.next && t.blockers.length === 0) ?? false;
  return orderable ? Math.max(0, (value?.slots ?? 0) - research.running.length) : 0;
});

/** "2 attacks, last 9:41": the big countdown shows the first one. */
function waves(attacks: number[]): string {
  const last = attacks.at(-1);
  if (attacks.length < 2 || last === undefined) return '1 attack';
  return `${attacks.length} attacks, last ${formatCountdown(last, live.now)}`;
}

const LONG_WAIT_MS = 30 * 60 * 1_000;
/** Attacked before, or waiting for something longer than anyone watches a tab. */
const wouldMissNews = computed(() => {
  const ids = status.value.map((s) => s.id);
  return (
    combat.state.combats.some((report) => ids.includes(report.defenderStationId)) ||
    research.running.some((t) => Date.parse(t.completesAt ?? '') - live.now > LONG_WAIT_MS)
  );
});

const TASK_COLOR: Record<StationTask['key'], string> = {
  idle: 'text-ui-amber',
  storage: 'text-ui-amber',
  build: 'text-ui-cyan',
};
const RAIL_COLOR: Record<AlertTone, string> = {
  danger: 'bg-[#2a1214] text-ui-red',
  warning: 'bg-[#1d170b] text-ui-amber',
  info: 'bg-[#0c2026] text-ui-cyan',
};
/** The folded column: one icon per urgency with the number of attacks or tasks. */
const collapsedIcons = computed(() => {
  const tasks = stations.value.flatMap((entry) => entry.tasks);
  const warnings = tasks.filter((task) => task.key !== 'build');
  const builds = tasks.length - warnings.length;
  const icons: { tone: AlertTone; name: SituationIconName; count: number; title: string }[] = [
    { tone: 'danger', name: 'attack', count: attackCount.value, title: 'Under attack' },
    {
      tone: 'warning',
      name: warnings[0]?.key ?? 'idle',
      count: warnings.length,
      title: warnings[0]?.title ?? '',
    },
    {
      tone: 'info',
      name: builds > 0 ? 'build' : 'research',
      count: builds + (freeResearchSlots.value > 0 ? 1 : 0),
      title: builds > 0 ? 'Build slot free' : 'Research slot free',
    },
    {
      tone: 'info',
      name: 'relay',
      count: contracts.fulfilled.length,
      title: 'Contract fulfilled',
    },
  ];
  return icons.filter((icon) => icon.count > 0);
});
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
        :key="icon.name"
        type="button"
        class="relative flex h-9 w-9 items-center justify-center rounded-lg"
        :class="RAIL_COLOR[icon.tone]"
        :title="icon.title"
        @click="attentionPrefs.collapsed = false"
      >
        <SituationIcon :name="icon.name" />
        <span
          class="ui-num absolute -top-1 -right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-current px-1 text-[10px] font-bold"
          ><span class="text-ui-bg">{{ icon.count }}</span></span
        >
      </button>
    </aside>

    <Transition name="ui-side" @after-enter="expanded = true">
      <aside
        v-if="!attentionPrefs.collapsed"
        class="absolute inset-y-0 left-0 flex w-80 flex-col border-r border-ui-line bg-ui-panel text-left text-sm text-ui-text"
        aria-label="Overview"
      >
        <div class="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-3.5">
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

          <section v-if="attacked.length > 0" class="flex flex-col gap-2" aria-label="Under attack">
            <div
              class="flex items-center gap-2 border-b border-[#6b2f2c] pb-1.5 text-xs text-ui-red"
            >
              <SituationIcon name="attack" />
              <h2 class="flex-1 text-sm font-semibold">Under attack</h2>
              {{ attackCount }} {{ attackCount === 1 ? 'fleet' : 'fleets' }}
            </div>
            <button
              v-for="target in attacked"
              :key="target.id"
              type="button"
              class="group flex items-center gap-2.5 rounded-lg border border-[#6b2f2c] bg-[#2a1214] px-2.5 py-2 text-left transition-colors hover:border-ui-red"
              @click="emit('open', target.id, 'defense')"
            >
              <span class="flex min-w-0 flex-1 flex-col">
                <span class="truncate text-[13px] font-semibold text-ui-bright">{{
                  target.name
                }}</span>
                <span class="truncate text-xs text-ui-muted">{{ waves(target.attacks) }}</span>
              </span>
              <span class="ui-num shrink-0 text-[17px] font-semibold text-ui-red">{{
                formatCountdown(target.attacks[0] ?? 0, live.now)
              }}</span>
              <span class="shrink-0 text-xs text-ui-cyan group-hover:text-ui-bright">Defend →</span>
            </button>
          </section>

          <BriefingCard
            @show="(section) => emit('open', activeStationId, section)"
            @alliance="emit('alliance')"
            @frontier="emit('frontier')"
          />

          <RelayCard
            :active-station-id="activeStationId"
            @open="(id, section) => emit('open', id, section)"
          />

          <section class="flex flex-col gap-2" aria-label="Your stations">
            <div
              class="flex items-center gap-2 border-b border-ui-line-strong pb-1.5 text-ui-muted"
            >
              <SituationIcon name="station" />
              <h2 class="flex-1 text-sm font-semibold text-ui-bright">Your stations</h2>
              <span class="ui-num text-xs">{{ stations.length }}</span>
            </div>
            <div
              v-for="{ station, tasks } in stations"
              :key="station.id"
              class="shrink-0 overflow-hidden rounded-lg border bg-ui-card"
              :class="station.id === activeStationId ? 'border-[#2b8a99]' : 'border-ui-line-strong'"
            >
              <button
                type="button"
                class="group flex w-full items-center gap-2 px-2.5 py-2 text-left transition-colors"
                :class="
                  station.id === activeStationId
                    ? 'bg-[#10333c] hover:bg-[#144450]'
                    : 'bg-[#13203a] hover:bg-[#1a2c4d]'
                "
                title="Show on the map and open"
                @click="emit('open', station.id, 'overview')"
              >
                <span class="min-w-0 flex-1 truncate text-[13px] font-semibold text-ui-bright">{{
                  station.name
                }}</span>
                <span
                  v-if="station.id === activeStationId"
                  class="flex h-[22px] shrink-0 items-center rounded-[5px] bg-[#17434e] px-2 text-xs text-[#9ae8f2]"
                  >Current</span
                >
                <span
                  v-else
                  class="flex h-[22px] shrink-0 items-center gap-1.5 rounded-[5px] border border-ui-line-strong px-2 text-xs text-ui-cyan transition-colors group-hover:border-ui-cyan group-hover:text-ui-bright"
                  ><SituationIcon name="target" /> Go to</span
                >
              </button>
              <button
                v-for="task in tasks"
                :key="task.key"
                type="button"
                class="group flex min-h-8 w-full items-center gap-2.5 border-t border-ui-line px-2.5 py-1 text-left text-[13px] hover:bg-[#13203a]"
                @click="emit('open', station.id, task.section)"
              >
                <SituationIcon :name="task.key" :class="TASK_COLOR[task.key]" />
                <span class="min-w-0 flex-1 truncate">{{ task.title }}</span>
                <span class="shrink-0 text-xs text-ui-cyan group-hover:text-ui-bright"
                  >{{ task.action }} →</span
                >
              </button>
            </div>
            <button
              v-if="freeResearchSlots > 0"
              type="button"
              class="group flex min-h-8 items-center gap-2.5 rounded-lg border border-ui-line-strong bg-ui-card px-2.5 py-1 text-left text-[13px] hover:bg-[#13203a]"
              @click="research.openView()"
            >
              <SituationIcon name="research" class="text-ui-purple" />
              <span class="flex-1">{{
                freeResearchSlots === 1
                  ? 'Research slot free'
                  : `${freeResearchSlots} research slots free`
              }}</span>
              <span class="text-xs text-ui-cyan group-hover:text-ui-bright">Start →</span>
            </button>
          </section>

          <NotificationHint :relevant="wouldMissNews" />
        </div>

        <ComingUp @open="(id) => emit('open', id, 'overview')" />
      </aside>
    </Transition>
  </div>

  <AwaySummary
    @open="(stationId, section) => emit('open', stationId, section)"
    @logbook="emit('logbook')"
  />
</template>
