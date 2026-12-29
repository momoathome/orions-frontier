<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import { useRouter, type LocationQuery } from 'vue-router';
import type {
  AdminPlayerFilters,
  AdminPlayerPage,
  AdminPlayerSearch,
  AdminPlayerSort,
} from '@orions-frontier/shared';
import { apiClient } from '../../shared/api/api-client.js';
import { debounced } from '../../shared/lib/debounce.js';
import { traitFilter } from './balancing.js';
import { formatCount, formatDateTime, formatDay, lastVisitLabel, missionLabel } from './format.js';
import { useLoader } from './loader.js';
import LoadPanel from './LoadPanel.vue';
import PagerBar from './PagerBar.vue';
import {
  lastList,
  parsePlayerQuery,
  playerPath,
  searchInHistory,
  toPlayerQuery,
  type PlayerListQuery,
} from './players-query.js';

const { query } = defineProps<{ query: LocationQuery }>();
const router = useRouter();
const PAGE_SIZE = 50;

const list = computed(() => parsePlayerQuery(query));
const typed = ref(searchInHistory());
const searched = ref(searchInHistory());
// Every address of the list has its own search text, so "back" brings it along.
watch(
  () => query,
  () => {
    typed.value = searchInHistory();
    searched.value = typed.value;
  }
);
const players = useLoader(
  () => ({ list: list.value, text: searched.value }),
  ({ list: { sort, descending, filters, page }, text }) => {
    const search: AdminPlayerSearch = {
      text,
      sort,
      descending,
      filters,
      limit: PAGE_SIZE,
      offset: (page - 1) * PAGE_SIZE,
    };
    return apiClient.post<AdminPlayerPage>('/admin/players/search', search);
  }
);

const linkTo = (change: Partial<PlayerListQuery>) => ({
  path: '/admin/players',
  query: toPlayerQuery({ ...list.value, page: 1, ...change }),
  state: { search: typed.value.trim() },
});
watch(
  [list, searched],
  () => {
    lastList.value = { ...linkTo({ page: list.value.page }), state: { search: searched.value } };
  },
  { immediate: true }
);
const openPage = (page: number) => router.push(linkTo({ page }));

const applySearch = debounced(() => {
  // A search starts on the first page; the new address brings the text with it.
  if (list.value.page > 1) {
    void router.replace(linkTo({}));
    return;
  }
  searched.value = typed.value.trim();
  window.history.replaceState({ ...window.history.state, search: searched.value }, '');
}, 300);
onBeforeUnmount(applySearch.cancel);

const READY_FILTERS: readonly { label: string; filters: AdminPlayerFilters; meaning: string }[] = [
  {
    label: 'New this week',
    filters: { signedUpWithin: 7 },
    meaning: 'Signed up today or on the 6 days before.',
  },
  {
    label: 'Gone for 7 days',
    filters: { situation: 'gone' },
    meaning: 'The last visit, or the signup if they never came back, is more than 7 days ago.',
  },
  {
    label: 'Stuck in the beginner missions',
    filters: { situation: 'stuck' },
    meaning:
      'Beginner missions neither finished nor hidden, and none claimed for at least 3 days. Players who left are included.',
  },
  {
    label: 'Attacked and gone',
    filters: { situation: 'attacked' },
    meaning:
      'Gone for 7 days, and a battle was fought at one of their stations at most 7 days before or after the last visit.',
  },
];
const readyFilters = computed(() =>
  READY_FILTERS.map(({ label, filters, meaning }) => {
    const active = JSON.stringify(filters) === JSON.stringify(list.value.filters);
    return { label, meaning, active, to: linkTo({ filters: active ? {} : filters }) };
  })
);

const meanings = computed(() => {
  const { situation, trait } = list.value.filters;
  return [
    ...READY_FILTERS.filter(({ filters }) => situation && filters.situation === situation).map(
      (ready) => ready.meaning
    ),
    ...(trait ? [traitFilter(trait).meaning] : []),
  ];
});

/** What is filtered now, each to be taken away on its own. */
const activeFilters = computed(() => {
  const { filters } = list.value;
  const without = (key: keyof AdminPlayerFilters) =>
    linkTo({ filters: { ...filters, [key]: undefined } });
  const { situation, signedUpWithin, signupWeek, activeWithin, mission, trait } = filters;
  return [
    ...(situation
      ? [
          {
            label: READY_FILTERS.find((ready) => ready.filters.situation === situation)?.label,
            to: without('situation'),
          },
        ]
      : []),
    ...(signedUpWithin
      ? [{ label: `Signed up in the last ${signedUpWithin} days`, to: without('signedUpWithin') }]
      : []),
    ...(signupWeek
      ? [
          {
            label: `Signed up in the week from ${formatDay(signupWeek)}`,
            to: without('signupWeek'),
          },
        ]
      : []),
    ...(activeWithin
      ? [
          {
            label: activeWithin === 1 ? 'Active today' : `Active in the last ${activeWithin} days`,
            to: without('activeWithin'),
          },
        ]
      : []),
    ...(mission ? [{ label: `Mission: ${missionLabel(mission)}`, to: without('mission') }] : []),
    ...(trait ? [{ label: traitFilter(trait).label, to: without('trait') }] : []),
  ];
});

const COLUMNS: readonly { key: AdminPlayerSort; label: string; numeric: boolean }[] = [
  { key: 'name', label: 'Name', numeric: false },
  { key: 'signedUpAt', label: 'Signed up', numeric: false },
  { key: 'lastVisitAt', label: 'Last visit', numeric: false },
  { key: 'activeDays', label: 'Active days', numeric: true },
  { key: 'influence', label: 'Influence', numeric: true },
  { key: 'stations', label: 'Stations', numeric: true },
  { key: 'allianceTag', label: 'Alliance', numeric: false },
  { key: 'mission', label: 'Beginner mission', numeric: false },
];
const columns = computed(() =>
  COLUMNS.map(({ key, label, numeric }) => {
    const isSorted = list.value.sort === key;
    const { descending } = list.value;
    return {
      key,
      label,
      numeric,
      arrow: isSorted ? (descending ? '▼' : '▲') : '',
      ariaSort: isSorted
        ? descending
          ? ('descending' as const)
          : ('ascending' as const)
        : undefined,
      // Numbers and dates start with the highest, names with A.
      to: linkTo({ sort: key, descending: isSorted ? !descending : numeric || key.endsWith('At') }),
    };
  })
);

const rows = computed(() =>
  (players.state.data?.players ?? []).map((player) => ({
    ...player,
    to: playerPath(player.id),
    signedUp: formatDateTime(player.signedUpAt),
    lastVisit: lastVisitLabel(player.lastVisitAt),
    influenceText: player.influence === null ? '–' : formatCount(player.influence),
    missionText: missionLabel(player.mission),
  }))
);
const isNarrowed = computed(() => activeFilters.value.length > 0 || searched.value !== '');
const range = computed(() => {
  const start = (list.value.page - 1) * PAGE_SIZE;
  const total = players.state.data?.total ?? 0;
  const count = `${formatCount(total)} ${total === 1 ? 'player' : 'players'}`;
  return rows.value.length === 0 || total <= PAGE_SIZE
    ? count
    : `${start + 1}–${start + rows.value.length} of ${count}`;
});
/** An old link can name a page the list no longer has. */
const lastPage = computed(() => Math.ceil((players.state.data?.total ?? 0) / PAGE_SIZE));
const hasNext = computed(() => list.value.page * PAGE_SIZE < (players.state.data?.total ?? 0));
</script>

<template>
  <header class="flex flex-wrap items-center gap-x-6 gap-y-2">
    <h1 class="text-xl font-semibold text-ui-bright">Players</h1>
    <p v-if="players.state.data" class="ml-auto text-[13px] text-ui-muted">
      As of {{ formatDateTime(players.state.data.computedAt) }}, renewed every 5 minutes. Only open
      accounts, without bots.
    </p>
  </header>

  <div class="flex flex-wrap items-center gap-2">
    <input
      v-model="typed"
      type="search"
      class="ui-input w-72"
      placeholder="Name or email"
      aria-label="Search players by name or email"
      maxlength="255"
      @input="applySearch()"
    />
    <router-link
      v-for="filter in readyFilters"
      :key="filter.label"
      :to="filter.to"
      class="ui-tab flex items-center"
      :class="{ 'ui-tab-active': filter.active }"
      :title="filter.meaning"
      :aria-current="filter.active ? 'true' : undefined"
    >
      {{ filter.label }}
    </router-link>
  </div>
  <ul v-if="activeFilters.length > 0" class="flex flex-wrap gap-2" aria-label="Active filters">
    <li
      v-for="filter in activeFilters"
      :key="filter.label"
      class="flex items-center gap-2 rounded-md border border-ui-line-strong bg-ui-card py-1 pl-3 pr-1 text-[13px]"
    >
      {{ filter.label }}
      <router-link
        :to="filter.to"
        class="rounded px-2 py-0.5 text-ui-muted hover:bg-ui-line hover:text-ui-bright"
        :aria-label="`Remove filter: ${filter.label}`"
      >
        ✕
      </router-link>
    </li>
  </ul>

  <p v-for="meaning in meanings" :key="meaning" class="text-[13px] text-ui-muted">
    {{ meaning }}
  </p>

  <LoadPanel :loader="players">
    <div v-if="rows.length === 0" class="ui-card items-start text-ui-muted">
      <template v-if="lastPage > 0">
        <p>This list has only {{ range }}, so there is no page {{ list.page }}.</p>
        <button type="button" class="ui-btn" @click="openPage(lastPage)">
          Go to the last page
        </button>
      </template>
      <p v-else-if="isNarrowed">No player matches this search and these filters.</p>
      <p v-else>No players here yet.</p>
    </div>
    <div v-else class="flex flex-col gap-3">
      <div class="overflow-x-auto rounded-lg border border-ui-line bg-ui-card px-3.5 py-2">
        <table class="w-full border-collapse text-left text-[13px]">
          <thead class="text-xs text-ui-muted">
            <tr>
              <th
                v-for="column in columns"
                :key="column.key"
                class="whitespace-nowrap px-2 py-2 font-normal"
                :class="{ 'text-right': column.numeric }"
                scope="col"
                :aria-sort="column.ariaSort"
              >
                <router-link :to="column.to" class="hover:text-ui-bright">
                  {{ column.label }} <span aria-hidden="true">{{ column.arrow }}</span>
                </router-link>
              </th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="player in rows"
              :key="player.id"
              class="border-t border-ui-line hover:bg-ui-panel"
            >
              <th class="px-2 py-2 font-semibold" scope="row">
                <router-link :to="player.to" class="text-ui-cyan hover:underline">
                  {{ player.name }}
                </router-link>
                <span v-if="player.status === 'banned'" class="ml-1.5 font-normal text-ui-orange">
                  Locked
                </span>
              </th>
              <td class="whitespace-nowrap px-2 py-2">{{ player.signedUp }}</td>
              <td class="whitespace-nowrap px-2 py-2">{{ player.lastVisit }}</td>
              <td class="ui-num px-2 py-2 text-right">{{ player.activeDays }}</td>
              <td class="ui-num px-2 py-2 text-right text-ui-bright">{{ player.influenceText }}</td>
              <td class="ui-num px-2 py-2 text-right">{{ player.stations }}</td>
              <td class="px-2 py-2">{{ player.allianceTag ?? '–' }}</td>
              <td class="px-2 py-2">{{ player.missionText }}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <div class="flex items-center justify-between">
        <p class="text-[13px] text-ui-muted">{{ range }}. Active days are of the last 90.</p>
        <PagerBar
          :page="list.page"
          :has-next="hasNext"
          :busy="players.state.loading"
          @change="openPage"
        />
      </div>
    </div>
  </LoadPanel>
</template>
