<script setup lang="ts">
import { computed, ref } from 'vue';
import { resources } from '@orions-frontier/game-config';
import { formatAmount, formatCountdown, formatRate, formatWait } from '../../shared/lib/format';
import { resourceColor, resourceName } from '../../shared/lib/resources';
import { live } from '../../shared/lib/live.js';
import { useResearchStore } from '../research/index.js';
import { useStationStore } from '../station/index.js';
import AsteroidPanel from './AsteroidPanel.vue';
import { groupAssignments, nextHomecoming, phaseSummary } from './miner-groups';
import { sortSources, sourcePrefs } from './source-sort';
import { forecastStorage } from './storage-forecast';
import CostList from '../../shared/ui/CostList.vue';

const { stationId } = defineProps<{ stationId: string }>();
defineSlots<{ default?(): unknown }>();
const stationStore = useStationStore();
const research = useResearchStore();
/** The asteroid shown over the tab, with the window its button asked for. */
const selected = ref<{ id: string; startWith: 'assign' | 'recall' | null } | null>(null);
const SHOWN_SOURCES = 5;
const allArrivals = ref(false);
const allSources = ref(false);
const openSourceId = ref<string | null>(null);

const now = computed(() => live.now);
const detail = computed(() => stationStore.state.details[stationId] ?? null);
const income = computed(() => detail.value?.income ?? null);
const idleShips = computed(() => {
  const { idleMiners, idleSalvagers } = stationStore.stationFleet(stationId);
  return [
    { count: idleMiners, name: 'miner' },
    { count: idleSalvagers, name: 'salvager' },
  ].filter(({ count }) => count > 0);
});
const rows = computed(() => {
  const summary = detail.value?.resources;
  if (!summary || !income.value) return [];
  return forecastStorage(summary, income.value, research.modifiers.visibleResources);
});

const arrivals = computed(() =>
  (income.value?.arrivals ?? []).filter((arrival) => arrival.arrivesAt > now.value)
);
const sources = computed(() =>
  sortSources(income.value?.sources ?? [], sourcePrefs.order).map((source) => {
    const next = nextHomecoming(source.assignments, now.value);
    return {
      ...source,
      ships: groupAssignments(source.assignments, stationId)
        .filter((group) => group.activeAmount > 0)
        .sort(
          (a, b) =>
            b.activeAmount - a.activeAmount || a.spacecraftName.localeCompare(b.spacecraftName)
        )
        .map((group) => `${group.activeAmount}× ${group.spacecraftName}`)
        .join(', '),
      phases: phaseSummary(source.assignments, now.value, source.salvage),
      next: next
        ? `${next.estimated ? '~' : ''}${formatCountdown(next.arrivesAt, now.value)}`
        : '—',
    };
  })
);
/** "120 miners, 3 salvagers": the ships at work. */
const workingShips = computed(() => {
  const count = (salvage: boolean) =>
    sources.value.reduce((sum, s) => sum + (s.salvage === salvage ? s.miners : 0), 0);
  const miners = count(false);
  const salvagers = count(true);
  return [
    ...(miners > 0 || salvagers === 0 ? [`${miners} ${miners === 1 ? 'miner' : 'miners'}`] : []),
    ...(salvagers > 0 ? [`${salvagers} ${salvagers === 1 ? 'salvager' : 'salvagers'}`] : []),
  ].join(', ');
});

/** "+120/h"; warp can also burn more than the miners bring. */
function rateLabel(rate: number): { text: string; style: string } {
  if (rate === 0) return { text: '—', style: 'text-ui-dim' };
  return rate > 0
    ? { text: `+${formatRate(rate)}/h`, style: 'text-ui-cyan' }
    : { text: `−${formatRate(-rate)}/h`, style: 'text-ui-red' };
}

const SORT_LABELS = { depletion: 'Depleted first', rate: 'Highest rate' } as const;
function toggleSort() {
  sourcePrefs.order = sourcePrefs.order === 'depletion' ? 'rate' : 'depletion';
}
</script>

<template>
  <div class="relative flex min-h-0 flex-1 flex-col overflow-hidden text-sm">
    <div
      v-if="income"
      class="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-[18px] py-4"
      :inert="selected !== null"
    >
      <!-- What the station earns, and how long its storage keeps up. -->
      <section class="flex flex-col gap-2" aria-label="Income">
        <h3 class="ui-label">Expected income</h3>
        <ul class="flex flex-col gap-3">
          <li v-for="row in rows" :key="row.key" class="flex flex-col gap-1.5">
            <div class="flex items-center gap-2">
              <img :src="row.image" alt="" class="h-5 w-5 shrink-0 object-contain" />
              <span class="flex-1 text-ui-text">{{ row.name }}</span>
              <span class="ui-num font-semibold" :class="rateLabel(row.rate).style">{{
                rateLabel(row.rate).text
              }}</span>
            </div>
            <div class="ui-bar">
              <div
                class="h-full rounded-full"
                :style="{
                  width: `${row.fill * 100}%`,
                  background:
                    row.full || row.fullSoon ? 'var(--color-ui-amber)' : resourceColor(row.key),
                }"
              />
            </div>
            <div class="flex items-baseline justify-between gap-2 text-xs">
              <span class="ui-num text-ui-muted">
                {{ formatAmount(row.stock) }} / {{ formatAmount(row.capacity) }}
                <span v-if="row.inTransit > 0" class="text-ui-orange">
                  (+{{ formatAmount(row.inTransit) }} en route)</span
                >
              </span>
              <span v-if="row.full" class="font-semibold text-ui-red">Storage full</span>
              <span
                v-else-if="row.hoursToFull !== null"
                :class="row.fullSoon ? 'text-ui-amber' : 'text-ui-dim'"
              >
                Full in {{ formatWait(row.hoursToFull) }}
              </span>
            </div>
            <div
              v-if="row.warpFuel > 0"
              class="flex items-baseline justify-between gap-2 text-xs text-ui-muted"
            >
              <span
                >Mined <span class="ui-num text-ui-text">+{{ formatRate(row.mined) }}/h</span></span
              >
              <span title="While there is enough Hydrogenium; without it ships fly at normal speed"
                >Warp fuel
                <span class="ui-num text-ui-orange">−{{ formatRate(row.warpFuel) }}/h</span></span
              >
            </div>
          </li>
        </ul>
        <p v-if="income.unknownPerHour > 0" class="text-xs text-ui-muted">
          Plus ~{{ formatRate(income.unknownPerHour) }}/h from asteroids of unknown composition.
        </p>
      </section>

      <!-- The live part: cargo on its way home. -->
      <section class="flex flex-col gap-2" aria-label="Arriving cargo">
        <div class="flex items-center justify-between gap-2">
          <h3 class="ui-label">Arriving</h3>
          <button
            v-if="arrivals.length > 1"
            type="button"
            class="text-xs text-ui-cyan hover:text-ui-bright"
            :aria-expanded="allArrivals"
            @click="allArrivals = !allArrivals"
          >
            {{ allArrivals ? 'Show less' : `+${arrivals.length - 1} more` }}
          </button>
        </div>
        <ol v-if="arrivals.length > 0" class="flex flex-col gap-2">
          <li
            v-for="arrival in allArrivals ? arrivals : arrivals.slice(0, 1)"
            :key="arrival.tripId"
            class="grid grid-cols-[4.5rem_1fr] items-center gap-3 rounded-md border border-ui-line bg-ui-card px-3 py-2"
          >
            <span class="ui-num text-base font-semibold text-ui-bright">
              {{ formatCountdown(arrival.arrivesAt, now) }}
            </span>
            <div class="flex min-w-0 flex-col gap-1">
              <CostList :costs="arrival.cargo" aria-label="Cargo" />
              <span class="truncate text-xs text-ui-dim">
                {{ arrival.ships }} from {{ arrival.asteroidName }}
              </span>
            </div>
          </li>
        </ol>
        <p v-else class="text-[13px] text-ui-soft">
          No cargo on the way. Miners load cargo when they reach their asteroid.
        </p>
      </section>

      <!-- Freighters between own stations, given by the panel once researched. -->
      <slot />

      <!-- Where it comes from, and what runs out. -->
      <section class="flex flex-col gap-2" aria-label="Sources">
        <div class="flex items-center gap-2">
          <h3 class="ui-label">Sources ({{ workingShips }})</h3>
          <button
            v-if="sources.length > 1"
            type="button"
            class="ui-btn ml-auto h-7 shrink-0 gap-1.5 px-2 text-xs"
            title="Change the sort order"
            :aria-label="`Sorted by: ${SORT_LABELS[sourcePrefs.order]}. Change`"
            @click="toggleSort"
          >
            <svg
              class="size-3.5 text-ui-muted"
              viewBox="0 0 16 16"
              fill="none"
              stroke="currentColor"
              stroke-width="1.6"
              stroke-linecap="round"
              stroke-linejoin="round"
              aria-hidden="true"
            >
              <path d="M5 3v10M2.5 10.5L5 13l2.5-2.5M11 13V3M8.5 5.5L11 3l2.5 2.5" />
            </svg>
            {{ SORT_LABELS[sourcePrefs.order] }}
          </button>
        </div>
        <div v-if="idleShips.length > 0" class="flex flex-wrap gap-2">
          <span
            v-for="{ count, name } in idleShips"
            :key="name"
            class="rounded bg-[#2a200b] px-2 py-0.5 text-xs text-ui-amber"
          >
            {{ count }} {{ count === 1 ? name : `${name}s` }} idle
          </span>
        </div>
        <ul v-if="sources.length > 0" class="flex flex-col gap-2">
          <li
            v-for="source in allSources ? sources : sources.slice(0, SHOWN_SOURCES)"
            :key="source.asteroidId"
            class="rounded-lg border border-ui-line bg-ui-card transition hover:border-ui-cyan/40"
          >
            <button
              type="button"
              class="flex w-full flex-col gap-1 px-3 py-2 text-left"
              :aria-expanded="openSourceId === source.asteroidId"
              @click="openSourceId = openSourceId === source.asteroidId ? null : source.asteroidId"
            >
              <span class="flex w-full items-center gap-2">
                <span
                  class="h-2.5 w-2.5 shrink-0 rounded-full"
                  :style="{ background: resourceColor(source.primaryResourceKey) }"
                />
                <span class="min-w-0 flex-1 truncate font-semibold text-ui-bright">{{
                  source.asteroidName
                }}</span>
                <span
                  v-if="source.depletionHours !== null"
                  class="shrink-0 text-xs"
                  :class="source.depletionHours < 24 ? 'text-ui-amber' : 'text-ui-muted'"
                  >depleted in {{ formatWait(source.depletionHours) }}</span
                >
                <span class="ui-num min-w-16 shrink-0 text-right font-semibold text-ui-cyan"
                  >~{{ formatRate(source.perHour) }}/h</span
                >
              </span>
              <span
                class="flex w-full flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs"
              >
                <span class="text-ui-text">{{ source.ships }}</span>
                <span v-if="source.byResource.length === 0" class="text-ui-dim"
                  >Unknown composition</span
                >
                <span v-else class="ui-num flex flex-wrap gap-x-3 gap-y-1 text-ui-soft">
                  <span
                    v-for="entry in source.byResource"
                    :key="entry.resourceKey"
                    class="flex items-center gap-1"
                    :title="resourceName(entry.resourceKey)"
                  >
                    <img
                      :src="resources[entry.resourceKey].image"
                      :alt="resourceName(entry.resourceKey)"
                      class="h-4 w-4 object-contain"
                    />{{ formatRate(entry.perHour) }}/h
                  </span>
                </span>
              </span>
            </button>
            <div
              v-if="openSourceId === source.asteroidId"
              class="flex flex-col gap-2.5 border-t border-ui-line px-3 pt-2.5 pb-3"
            >
              <dl class="flex flex-col gap-1.5 text-xs text-ui-muted">
                <div class="flex justify-between gap-2">
                  <dt>Ships now</dt>
                  <dd class="text-ui-text">{{ source.phases }}</dd>
                </div>
                <div class="flex justify-between gap-2">
                  <dt>Next delivery</dt>
                  <dd class="ui-num text-ui-bright">{{ source.next }}</dd>
                </div>
                <div class="flex justify-between gap-2">
                  <dt>Warp fuel</dt>
                  <dd v-if="source.warpFuelPerHour > 0" class="ui-num text-ui-orange">
                    −{{ formatRate(source.warpFuelPerHour) }} Hydrogenium/h
                  </dd>
                  <dd v-else class="text-ui-text">No warp</dd>
                </div>
              </dl>
              <div class="flex gap-2">
                <button
                  type="button"
                  class="ui-btn ui-btn-primary h-9 flex-1 text-xs"
                  @click="selected = { id: source.asteroidId, startWith: 'assign' }"
                >
                  Assign more
                </button>
                <button
                  type="button"
                  class="ui-btn ui-btn-danger h-9 text-xs"
                  @click="selected = { id: source.asteroidId, startWith: 'recall' }"
                >
                  Recall
                </button>
                <button
                  type="button"
                  class="ui-btn h-9 text-xs"
                  @click="selected = { id: source.asteroidId, startWith: null }"
                >
                  Details
                </button>
              </div>
            </div>
          </li>
        </ul>
        <button
          v-if="sources.length > SHOWN_SOURCES"
          type="button"
          class="self-start text-xs text-ui-cyan hover:text-ui-bright"
          :aria-expanded="allSources"
          @click="allSources = !allSources"
        >
          {{ allSources ? 'Show less' : `+${sources.length - SHOWN_SOURCES} more` }}
        </button>
        <p v-if="sources.length === 0" class="text-[13px] text-ui-soft">
          No miners assigned. Select an asteroid on the map to start mining.
        </p>
      </section>
    </div>
    <p v-else class="animate-pulse px-[18px] py-4 text-ui-muted">Loading income…</p>

    <!-- Lies over the tab, so its buttons stay at the bottom and the list keeps its place. -->
    <div v-if="selected" class="absolute inset-0 *:w-full">
      <AsteroidPanel
        :key="selected.id"
        :asteroid-id="selected.id"
        :station-id="stationId"
        :start-with="selected.startWith"
        @close="selected = null"
        @refresh="stationStore.refreshStation(stationId)"
      />
    </div>
  </div>
</template>
