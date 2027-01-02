<script setup lang="ts">
import { computed, useTemplateRef } from 'vue';
import { useRouter, type LocationQuery } from 'vue-router';
import {
  AdminBotGoalSchema,
  adminBotGoals,
  AdminMissionStateSchema,
  BotProfileSchema,
  botProfiles,
  botStrengths,
  BotStrengthSchema,
  type AdminBot,
  type AdminBotPage,
  type AdminBotTarget,
} from '@orions-frontier/shared';
import { apiClient } from '../../shared/api/api-client.js';
import ActiveFilters from './ActiveFilters.vue';
import BotActions from './BotActions.vue';
import BotArrivals from './BotArrivals.vue';
import { formatDateTime, goalLabel, missionLabel, typeLabel } from './format.js';
import { useLoader } from './loader.js';
import { upgradeName } from './names.js';
import OwnerName from './OwnerName.vue';
import PagedPanel from './PagedPanel.vue';
import PlaceLink from './PlaceLink.vue';
import { botsLink, parseBotQuery, sectorPath, type BotFilters } from './world-query.js';

const { query } = defineProps<{ query: LocationQuery }>();
const router = useRouter();
const PAGE_SIZE = 50;
const NOUNS = ['bot', 'bots'] as const;

const shown = computed(() => parseBotQuery(query));
const PROFILES = botProfiles.map((key) => ({ key, label: typeLabel(key) }));
const STRENGTHS = botStrengths.map((key) => ({ key, label: typeLabel(key) }));
const GOALS = adminBotGoals.map((key) => ({ key, label: goalLabel(key) }));
const linkWith = (change: BotFilters) => botsLink({ ...shown.value.filters, ...change });
const profile = computed({
  get: () => shown.value.filters.profile ?? '',
  set: (value) => void router.push(linkWith({ profile: BotProfileSchema.safeParse(value).data })),
});
const strength = computed({
  get: () => shown.value.filters.strength ?? '',
  set: (value) => void router.push(linkWith({ strength: BotStrengthSchema.safeParse(value).data })),
});
const goal = computed({
  get: () => shown.value.filters.goal ?? '',
  set: (value) => void router.push(linkWith({ goal: AdminBotGoalSchema.safeParse(value).data })),
});
const openPage = (page: number) => router.push(botsLink(shown.value.filters, page));
const activeFilters = computed(() => {
  const { filters } = shown.value;
  return [
    ...(filters.profile
      ? [
          {
            label: `Profile: ${typeLabel(filters.profile)}`,
            to: linkWith({ profile: undefined }),
          },
        ]
      : []),
    ...(filters.strength
      ? [
          {
            label: `Strength: ${typeLabel(filters.strength)}`,
            to: linkWith({ strength: undefined }),
          },
        ]
      : []),
    ...(filters.goal
      ? [{ label: `Goal: ${goalLabel(filters.goal)}`, to: linkWith({ goal: undefined }) }]
      : []),
  ];
});

const list = useLoader(
  () => shown.value,
  ({ filters, page }) =>
    apiClient.get<AdminBotPage>('/admin/world/bots', {
      params: { ...filters, limit: PAGE_SIZE, offset: (page - 1) * PAGE_SIZE },
    })
);

const arrivals = useTemplateRef('arrivals');
function reloadAll() {
  void list.reload();
  arrivals.value?.reload();
}

const topicText = ({ kind, key, level }: NonNullable<AdminBotTarget['topic']>) => {
  if (kind === 'mission') {
    const mission = AdminMissionStateSchema.safeParse(key).data;
    return mission ? missionLabel(mission) : key;
  }
  return level === null ? upgradeName(kind, key) : `${upgradeName(kind, key)} ${level}`;
};
const describe = ({ goal: current, ...station }: AdminBot['stations'][number]) => ({
  ...station,
  sector: sectorPath(station.sectorId),
  goal: current && {
    label: goalLabel(current.type),
    target: current.target,
    place: current.target.name ?? (current.target.position && 'Show on the map'),
    topic: current.target.topic && topicText(current.target.topic),
    since: current.startedAt ? formatDateTime(current.startedAt) : '–',
    progress: current.lastProgressAt ? formatDateTime(current.lastProgressAt) : '–',
    blocked: current.blocked,
  },
});
const rows = computed(() =>
  (list.state.data?.bots ?? []).map(({ stations, lastAction, ...bot }) => ({
    ...bot,
    kindText: `${typeLabel(bot.profile)}, ${bot.strength}`,
    lastAction: lastAction && {
      action: typeLabel(lastAction.action),
      reason: lastAction.reason,
      at: formatDateTime(lastAction.at),
    },
    // One line per station, and one for a bot without any.
    rows: (stations.length > 0 ? stations : [null]).map((station) => station && describe(station)),
  }))
);
</script>

<template>
  <router-link to="/admin/world" class="self-start text-[13px] text-ui-muted hover:text-ui-text">
    ← World & bots
  </router-link>
  <h1 class="text-xl font-semibold text-ui-bright">Bots</h1>
  <BotArrivals ref="arrivals" @added="list.reload()" />
  <div class="flex flex-wrap items-center gap-x-5 gap-y-2 text-[13px] text-ui-muted">
    <label class="flex items-center gap-2">
      Profile
      <select v-model="profile" class="ui-input w-44">
        <option value="">All</option>
        <option v-for="option in PROFILES" :key="option.key" :value="option.key">
          {{ option.label }}
        </option>
      </select>
    </label>
    <label class="flex items-center gap-2">
      Strength
      <select v-model="strength" class="ui-input w-32">
        <option value="">All</option>
        <option v-for="option in STRENGTHS" :key="option.key" :value="option.key">
          {{ option.label }}
        </option>
      </select>
    </label>
    <label class="flex items-center gap-2">
      Goal of the home station
      <select v-model="goal" class="ui-input w-52">
        <option value="">All</option>
        <option v-for="option in GOALS" :key="option.key" :value="option.key">
          {{ option.label }}
        </option>
      </select>
    </label>
  </div>
  <ActiveFilters :filters="activeFilters" />
  <p class="text-[13px] text-ui-muted">
    As of now, most blocked first, then the longest without progress. “Blocked” counts decisions in
    a row; at 5 the bot drops the goal.
  </p>
  <PagedPanel
    :loader="list"
    :page="shown.page"
    :page-size="PAGE_SIZE"
    :nouns="NOUNS"
    empty-text="No bots."
    @page="openPage"
  >
    <table class="w-full border-collapse text-left text-[13px]">
      <thead class="text-xs text-ui-muted">
        <tr>
          <th class="px-2 py-2 font-normal" scope="col">Bot</th>
          <th class="px-2 py-2 font-normal" scope="col">Last action</th>
          <th class="px-2 py-2 font-normal" scope="col">Station</th>
          <th class="px-2 py-2 font-normal" scope="col">Goal</th>
          <th class="px-2 py-2 font-normal" scope="col">Since</th>
          <th class="px-2 py-2 font-normal" scope="col">Last progress</th>
          <th class="px-2 py-2 text-right font-normal" scope="col">Blocked</th>
        </tr>
      </thead>
      <tbody v-for="bot in rows" :key="bot.id" class="border-t border-ui-line align-top">
        <tr v-for="(station, index) in bot.rows" :key="index">
          <th
            v-if="index === 0"
            class="px-2 py-2 font-semibold"
            scope="rowgroup"
            :rowspan="bot.rows.length"
          >
            {{ bot.name }} <span class="font-normal text-ui-muted">(bot)</span>
            <span class="block font-normal text-ui-muted">{{ bot.kindText }}</span>
            <BotActions
              :bot="bot"
              :busy="list.state.loading"
              @changed="reloadAll"
              @stale="list.refresh()"
            />
          </th>
          <td v-if="index === 0" class="min-w-48 px-2 py-2" :rowspan="bot.rows.length">
            <template v-if="bot.lastAction">
              {{ bot.lastAction.action }}
              <span class="block text-ui-soft wrap-anywhere">{{ bot.lastAction.reason }}</span>
              <span class="block text-xs text-ui-muted">{{ bot.lastAction.at }}</span>
            </template>
            <span v-else class="text-ui-muted">None yet</span>
          </td>
          <template v-if="station">
            <td class="px-2 py-2">
              <PlaceLink :name="station.name" :x="station.x" :y="station.y" />
              <router-link
                :to="station.sector"
                class="block text-xs text-ui-muted hover:text-ui-text"
              >
                Rename or move ›
              </router-link>
            </td>
            <template v-if="station.goal">
              <td class="px-2 py-2">
                {{ station.goal.label }}
                <span v-if="station.goal.topic" class="block text-ui-soft">
                  {{ station.goal.topic }}
                </span>
                <span v-if="station.goal.place" class="block text-ui-soft">
                  <PlaceLink
                    v-if="station.goal.target.position"
                    :name="station.goal.place"
                    v-bind="station.goal.target.position"
                  />
                  <template v-else>{{ station.goal.place }}</template>
                  <template v-if="station.goal.target.owner">
                    of <OwnerName :owner="station.goal.target.owner" />
                  </template>
                </span>
              </td>
              <td class="whitespace-nowrap px-2 py-2">{{ station.goal.since }}</td>
              <td class="whitespace-nowrap px-2 py-2">{{ station.goal.progress }}</td>
              <td
                class="ui-num px-2 py-2 text-right"
                :class="{ 'text-ui-orange': station.goal.blocked > 0 }"
              >
                {{ station.goal.blocked }}
              </td>
            </template>
            <td v-else class="px-2 py-2 text-ui-muted" colspan="4">No goal</td>
          </template>
          <td v-else class="px-2 py-2 text-ui-muted" colspan="5">No station</td>
        </tr>
      </tbody>
    </table>
  </PagedPanel>
</template>
