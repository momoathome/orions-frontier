<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, useTemplateRef } from 'vue';
import { resources } from '@orions-frontier/game-config';
import { resourceKeys, type ResourceKey } from '@orions-frontier/shared';
import { forecastStorage } from '../mining/index.js';
import { useResearchStore } from '../research/index.js';
import { useStationStore } from '../station/index.js';
import { pickStations, type StationFilter } from './station-list.js';
import { useOverviewStore, type Alert } from './store.js';
import { formatAmount, formatCountdown, formatWait } from '../../shared/lib/format.js';
import { live } from '../../shared/lib/live.js';
import { resourceColor } from '../../shared/lib/resources.js';

const { stationId } = defineProps<{ stationId: string }>();
const emit = defineEmits<{ open: [stationId: string] }>();
const stationStore = useStationStore();
const overview = useOverviewStore();
const research = useResearchStore();

const open = ref(false);
const query = ref('');
const filter = ref<StationFilter>('all');
const root = useTemplateRef<HTMLDivElement>('root');
const search = useTemplateRef<HTMLInputElement>('search');

// One column set for the trigger and every row, so the list lines up under the HUD.
// Kyber and Astatine stay hidden until Spectral scans reveal them or a station holds some.
const keys = computed(() =>
  resourceKeys.filter(
    (key) =>
      research.modifiers.visibleResources.includes(key) ||
      stationStore.state.stations.some(
        (s) => (stationStore.state.details[s.id]?.resources?.resources[key] ?? 0) > 0
      )
  )
);

/** Everything a column says, also what it has no room for. */
function cellTitle(cell: ReturnType<typeof cells>[number]): string {
  const { name, amount, capacity, rate, fullIn } = cell;
  const parts = [`${name}: ${formatAmount(amount)} of ${formatAmount(capacity)}`];
  if (rate > 0) parts.push(`+${formatAmount(Math.round(rate))}/h expected mining`);
  if (fullIn) parts.push(fullIn.wait ? `storage full in ${fullIn.wait}` : 'storage full');
  return parts.join(', ');
}

function cells(id: string) {
  const detail = stationStore.state.details[id];
  const summary = detail?.resources;
  if (!summary) return [];
  const forecast = detail.income ? forecastStorage(summary, detail.income, keys.value) : [];
  return keys.value.map((key: ResourceKey) => {
    const row = forecast.find((entry) => entry.key === key);
    const amount = summary.resources[key] ?? 0;
    const fill = summary.storageCapacity > 0 ? Math.min(1, amount / summary.storageCapacity) : 0;
    return {
      key,
      name: resources[key].name,
      image: resources[key].image,
      amount,
      capacity: summary.storageCapacity,
      // Expected mining income, the same figure as the Logistics tab.
      rate: detail.income?.perHour[key] ?? 0,
      fill,
      full: fill >= 0.9,
      /** When mining fills the storage; without a wait it is full already. */
      fullIn:
        row && (row.full || row.hoursToFull !== null)
          ? {
              wait: row.hoursToFull === null ? null : formatWait(row.hoursToFull),
              soon: row.full || row.fullSoon,
            }
          : null,
      barColor: fill >= 0.9 ? 'var(--color-ui-amber)' : resourceColor(key),
    };
  });
}

const BADGES = {
  attack: { path: 'M6 2v5M6 9.5v.5', style: 'border-[#6b2f2c] bg-[#2a1214] text-ui-red' },
  idle: {
    path: 'M2 10l5-5M5 3c2-1 4 0 5 2M8 2l2 2',
    style: 'border-[#5a4317] bg-[#1d170b] text-ui-amber',
  },
  upgrade: {
    path: 'M6 10V2M2.5 5.5L6 2l3.5 3.5',
    style: 'border-[#1f5b66] bg-[#0c2026] text-ui-cyan',
  },
} as const;
interface Badge {
  path: string;
  style: string;
  count: number | null;
  title: string;
}

const alertsByStation = computed(() => {
  const map = new Map<string, Alert[]>();
  for (const alert of overview.alerts)
    map.set(alert.stationId, [...(map.get(alert.stationId) ?? []), alert]);
  return map;
});

const rows = computed(() =>
  stationStore.state.stations.map((s) => {
    const alerts = alertsByStation.value.get(s.id) ?? [];
    const kind = (alert: Alert) => alert.key.split(':')[0];
    const { idleMiners, idleSalvagers } = stationStore.stationFleet(s.id);
    // Miners and salvagers share one badge, the row has no space for two; the tooltip tells both.
    const idle = alerts.filter((alert) => ['idle', 'salvage'].includes(kind(alert) ?? ''));
    const badges = alerts.flatMap((alert): Badge[] => {
      if (kind(alert) === 'attack') return [{ ...BADGES.attack, count: null, title: alert.title }];
      if (alert === idle[0])
        return [
          {
            ...BADGES.idle,
            count: idleMiners + idleSalvagers,
            title: idle.map(({ title }) => title).join(', '),
          },
        ];
      if (kind(alert) === 'upgrade')
        return [
          {
            ...BADGES.upgrade,
            count: stationStore.affordableUpgrades(s.id).length,
            title: alert.title,
          },
        ];
      // Storage warnings show on the resource itself.
      return [];
    });
    const slots = stationStore.state.details[s.id]?.buildSlots;
    const next = stationStore.stationQueue(s.id).nextEndsAt;
    return {
      id: s.id,
      name: s.name,
      tones: alerts.map((alert) => alert.tone),
      attacked: alerts.some((alert) => alert.tone === 'danger'),
      badges,
      freeSlot: !!slots && slots.used < slots.total,
      slots: slots ? `${slots.used}/${slots.total}` : '–',
      next: next ? formatCountdown(next, live.now) : 'free',
      cells: cells(s.id),
    };
  })
);
const shown = computed(() => pickStations(rows.value, query.value, filter.value));
const current = computed(() => rows.value.find((row) => row.id === stationId));
const position = computed(() => rows.value.findIndex((row) => row.id === stationId) + 1);
const attacked = computed(() => rows.value.find((row) => row.attacked));
const attentionCount = computed(() => rows.value.filter((row) => row.tones.length > 0).length);
const filters = computed<{ key: StationFilter; label: string; count: number }[]>(() => [
  { key: 'all', label: 'All', count: rows.value.length },
  { key: 'attention', label: 'Needs attention', count: attentionCount.value },
  {
    key: 'free-slot',
    label: 'Free build slot',
    count: rows.value.filter((r) => r.freeSlot).length,
  },
]);

async function toggle() {
  open.value = !open.value;
  if (open.value) {
    await nextTick();
    search.value?.focus();
  }
}
function pick(id: string) {
  open.value = false;
  emit('open', id);
}

// Pointer, not focus: Safari does not focus a clicked button, so focusout would close too early.
const closeOutside = (event: Event) => {
  if (!(event.target instanceof Node && root.value?.contains(event.target))) open.value = false;
};
const closeOnEscape = (event: KeyboardEvent) => {
  if (event.key === 'Escape') open.value = false;
};
onMounted(() => {
  document.addEventListener('pointerdown', closeOutside);
  document.addEventListener('keydown', closeOnEscape);
});
onUnmounted(() => {
  document.removeEventListener('pointerdown', closeOutside);
  document.removeEventListener('keydown', closeOnEscape);
});
</script>

<template>
  <div ref="root" class="relative flex min-w-0 max-w-[1100px] flex-1">
    <button
      type="button"
      class="flex h-[60px] w-full min-w-0 items-stretch rounded-[10px] border bg-ui-card text-left transition hover:border-ui-line-strong"
      :class="open ? 'border-[#1f5b66]' : 'border-ui-line'"
      aria-haspopup="true"
      :aria-expanded="open"
      aria-controls="station-switcher-list"
      @click="toggle"
    >
      <span class="flex w-[180px] shrink-0 items-center gap-2 border-r border-ui-line pr-3 pl-3.5">
        <span
          class="h-2 w-2 shrink-0 rounded-full"
          :class="live.reconnecting ? 'bg-ui-amber' : 'bg-ui-green'"
          :title="live.reconnecting ? 'Reconnecting' : 'Connected'"
        />
        <span class="flex min-w-0 flex-1 flex-col gap-0.5">
          <span class="truncate text-[15px] font-semibold text-ui-bright">{{
            stationStore.stationName(stationId)
          }}</span>
          <!-- Without live updates the rest may be out of date. -->
          <span v-if="live.reconnecting" class="truncate text-xs text-ui-amber" role="status"
            >Reconnecting…</span
          >
          <span v-else class="truncate text-xs text-ui-muted">
            <template v-if="rows.length > 1">{{ position }}/{{ rows.length }} · </template>
            <span v-if="attacked" class="text-ui-red">Attack: {{ attacked.name }}</span>
            <span v-else-if="attentionCount > 0" class="text-ui-amber"
              >{{ attentionCount }} with alerts</span
            >
            <template v-else>All quiet</template>
          </span>
        </span>
        <svg
          class="size-4 shrink-0 text-ui-muted transition-transform"
          :class="{ 'rotate-180': open }"
          viewBox="0 0 16 16"
          fill="none"
          stroke="currentColor"
          stroke-width="1.8"
          stroke-linecap="round"
          aria-hidden="true"
        >
          <path d="M4 6l4 4 4-4" />
        </svg>
      </span>
      <span data-resource-bar class="flex min-w-0 flex-1">
        <span
          v-for="cell in current?.cells ?? []"
          :key="cell.key"
          class="@container flex min-w-0 flex-1 basis-0 flex-col justify-center gap-1 px-2.5"
          :title="cellTitle(cell)"
        >
          <span class="flex min-w-0 items-center gap-1">
            <img :src="cell.image" :alt="cell.name" class="h-4 w-4 shrink-0 object-contain" />
            <!-- Only once the column fits the longest name, so names never truncate. -->
            <span
              class="hidden truncate text-[11px] text-ui-muted @[150px]:inline"
              aria-hidden="true"
              >{{ cell.name }}</span
            >
            <span
              v-if="cell.rate > 0"
              class="ui-num hidden shrink-0 text-[11px] text-ui-green @[46px]:inline"
              title="Expected mining income"
              >+{{ formatAmount(Math.round(cell.rate)) }}/h</span
            >
          </span>
          <span class="flex items-baseline gap-1 whitespace-nowrap">
            <span
              class="ui-num text-[15px] font-semibold"
              :class="cell.full ? 'text-ui-amber' : 'text-ui-bright'"
              >{{ formatAmount(cell.amount) }}</span
            >
            <!-- Only from the width of the longest value, "11.6M / 11.6M", so it never runs into the next one. -->
            <span
              class="ui-num hidden text-[11px] text-ui-dim"
              :class="cell.fullIn ? '@[170px]:inline' : '@[96px]:inline'"
              >/ {{ formatAmount(cell.capacity) }}</span
            >
            <!-- Matters more than the capacity, so it takes that place in a narrow column. -->
            <span
              v-if="cell.fullIn"
              class="ui-num ml-auto hidden text-[11px] @[90px]:inline"
              :class="cell.fullIn.soon ? 'text-ui-amber' : 'text-ui-muted'"
              ><span :class="{ 'hidden @[120px]:inline': cell.fullIn.wait }">full </span
              >{{ cell.fullIn.wait }}</span
            >
          </span>
          <span class="h-[3px] w-full overflow-hidden rounded-full bg-ui-line">
            <span
              class="block h-full rounded-full"
              :style="{ width: `${cell.fill * 100}%`, background: cell.barColor }"
            />
          </span>
        </span>
        <span v-if="!current?.cells.length" class="self-center px-4 text-sm text-ui-dim"
          >Loading resources…</span
        >
      </span>
    </button>

    <Transition name="ui-drop">
      <div
        v-if="open"
        id="station-switcher-list"
        class="absolute top-full right-0 left-0 z-50 mt-1 overflow-hidden rounded-xl border border-ui-line-strong bg-ui-card shadow-2xl shadow-black/60"
      >
        <div class="flex flex-wrap items-center gap-2 border-b border-ui-line px-3 py-2.5">
          <label
            class="flex h-[34px] w-60 items-center gap-2 rounded-lg border border-ui-line-strong bg-ui-panel px-2.5 text-ui-muted"
          >
            <svg
              class="size-3.5 shrink-0"
              viewBox="0 0 16 16"
              fill="none"
              stroke="currentColor"
              stroke-width="1.6"
              stroke-linecap="round"
              aria-hidden="true"
            >
              <circle cx="7" cy="7" r="4.5" />
              <path d="M10.5 10.5 14 14" />
            </svg>
            <span class="sr-only">Find station</span>
            <input
              ref="search"
              v-model="query"
              type="search"
              placeholder="Find station…"
              class="min-w-0 flex-1 bg-transparent text-[13px] text-ui-text outline-none placeholder:text-ui-dim"
            />
          </label>
          <button
            v-for="option in filters"
            :key="option.key"
            type="button"
            class="h-[34px] rounded-lg border px-3 text-[13px] font-semibold whitespace-nowrap transition"
            :class="
              filter === option.key
                ? 'border-[#1f5b66] bg-[#0c2026] text-ui-cyan'
                : 'border-ui-line-strong text-ui-soft hover:text-ui-bright'
            "
            :aria-pressed="filter === option.key"
            @click="filter = option.key"
          >
            {{ option.label }} <span class="ui-num font-medium opacity-80">{{ option.count }}</span>
          </button>
          <span class="ml-auto text-xs text-ui-dim">Most urgent first</span>
        </div>

        <ul
          class="max-h-[378px] overflow-y-auto [scrollbar-gutter:stable] [scrollbar-width:thin]"
          aria-label="Stations"
        >
          <li v-for="row in shown" :key="row.id">
            <button
              type="button"
              class="flex h-[54px] w-full items-stretch border-b border-ui-line text-left transition hover:bg-[#13203a]"
              :class="{
                'bg-[#122036] shadow-[inset_3px_0_0_var(--color-ui-cyan)]': row.id === stationId,
                'shadow-[inset_3px_0_0_var(--color-ui-red)]!': row.attacked,
              }"
              :aria-current="row.id === stationId ? 'true' : undefined"
              @click="pick(row.id)"
            >
              <span class="flex w-[180px] shrink-0 flex-col justify-center gap-1 pr-3 pl-3.5">
                <span class="flex min-w-0 items-center gap-1.5">
                  <span
                    class="h-[7px] w-[7px] shrink-0 rounded-full"
                    :class="row.attacked ? 'bg-ui-red' : 'bg-ui-green'"
                  />
                  <span class="truncate text-sm font-semibold text-ui-bright">{{ row.name }}</span>
                </span>
                <span class="flex items-center gap-1">
                  <span
                    class="ui-num flex flex-1 items-center gap-1 text-[11px] whitespace-nowrap"
                    :class="row.freeSlot ? 'text-ui-cyan' : 'text-ui-muted'"
                    title="Build slots in use · next completion"
                  >
                    <svg
                      class="size-[11px] shrink-0"
                      viewBox="0 0 12 12"
                      fill="none"
                      stroke="currentColor"
                      stroke-width="1.6"
                      stroke-linecap="round"
                      stroke-linejoin="round"
                      aria-hidden="true"
                    >
                      <path d="M2 10l5-5M6 2l4 4-2 2-4-4z" />
                    </svg>
                    {{ row.slots }} · {{ row.next }}
                  </span>
                  <span
                    v-for="badge in row.badges"
                    :key="badge.path"
                    class="flex h-4 shrink-0 items-center gap-0.5 rounded-[5px] border px-1 text-[11px] font-bold"
                    :class="badge.style"
                    :title="badge.title"
                  >
                    <svg
                      class="size-2.5"
                      viewBox="0 0 12 12"
                      fill="none"
                      stroke="currentColor"
                      stroke-width="1.8"
                      stroke-linecap="round"
                      stroke-linejoin="round"
                      aria-hidden="true"
                    >
                      <path :d="badge.path" />
                    </svg>
                    <span v-if="badge.count !== null" class="ui-num">{{ badge.count }}</span>
                    <span class="sr-only">{{ badge.title }}</span>
                  </span>
                </span>
              </span>
              <span
                v-for="cell in row.cells"
                :key="cell.key"
                class="flex min-w-0 flex-1 basis-0 flex-col justify-center gap-1.5 px-2.5"
                :title="
                  cell.full ? `${cell.name} storage ${Math.round(cell.fill * 100)}%` : cell.name
                "
              >
                <span class="flex items-baseline justify-between gap-1 whitespace-nowrap">
                  <span
                    class="ui-num text-[13px]"
                    :class="cell.full ? 'text-ui-amber' : 'text-ui-text'"
                    >{{ formatAmount(cell.amount) }}</span
                  >
                  <span v-if="cell.rate > 0" class="ui-num truncate text-[11px] text-ui-green"
                    >+{{ formatAmount(Math.round(cell.rate)) }}/h</span
                  >
                </span>
                <span class="h-[3px] w-full overflow-hidden rounded-full bg-ui-line">
                  <span
                    class="block h-full rounded-full"
                    :style="{ width: `${cell.fill * 100}%`, background: cell.barColor }"
                  />
                </span>
              </span>
            </button>
          </li>
          <li v-if="shown.length === 0" class="px-4 py-5 text-sm text-ui-dim">
            No station matches.
          </li>
        </ul>

        <div
          class="flex flex-wrap items-center justify-end gap-x-4 gap-y-1 border-t border-ui-line bg-ui-panel px-3.5 py-2.5 text-xs text-ui-muted"
        >
          <span class="flex items-center gap-1"
            ><span class="h-[3px] w-3 rounded-full bg-ui-amber" />Storage ≥ 90%</span
          >
          <span class="flex items-center gap-1 text-ui-amber"
            ><svg
              class="size-2.5"
              viewBox="0 0 12 12"
              fill="none"
              stroke="currentColor"
              stroke-width="1.8"
              stroke-linecap="round"
              aria-hidden="true"
            >
              <path :d="BADGES.idle.path" /></svg
            ><span class="text-ui-muted">Ships idle</span></span
          >
          <span class="flex items-center gap-1 text-ui-cyan"
            ><svg
              class="size-2.5"
              viewBox="0 0 12 12"
              fill="none"
              stroke="currentColor"
              stroke-width="1.8"
              stroke-linecap="round"
              aria-hidden="true"
            >
              <path :d="BADGES.upgrade.path" /></svg
            ><span class="text-ui-muted">Upgrade affordable</span></span
          >
          <span class="flex items-center gap-1 text-ui-red"
            ><svg
              class="size-2.5"
              viewBox="0 0 12 12"
              fill="none"
              stroke="currentColor"
              stroke-width="1.8"
              stroke-linecap="round"
              aria-hidden="true"
            >
              <path :d="BADGES.attack.path" /></svg
            ><span class="text-ui-muted">Attack</span></span
          >
        </div>
      </div>
    </Transition>
  </div>
</template>
