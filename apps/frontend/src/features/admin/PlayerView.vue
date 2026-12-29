<script setup lang="ts">
import { computed } from 'vue';
import type { LocationQuery } from 'vue-router';
import type { AdminPlayer } from '@orions-frontier/shared';
import { apiClient } from '../../shared/api/api-client.js';
import {
  formatCount,
  formatDateTime,
  lastVisitLabel,
  missionLabel,
  statusLabel,
} from './format.js';
import { useLoader } from './loader.js';
import LoadPanel from './LoadPanel.vue';
import PlayerAccount from './PlayerAccount.vue';
import PlayerEmpire from './PlayerEmpire.vue';
import PlayerHistory from './PlayerHistory.vue';
import PlayerProgress from './PlayerProgress.vue';
import { lastList, playerPath } from './players-query.js';

const { id, tab = 'progress' } = defineProps<{
  id: string;
  tab?: string;
  query: LocationQuery;
}>();

const TABS = [
  { key: 'progress', label: 'Progress', view: PlayerProgress },
  { key: 'empire', label: 'Empire', view: PlayerEmpire },
  { key: 'history', label: 'History', view: PlayerHistory },
  { key: 'account', label: 'Account', view: PlayerAccount },
] as const;
const activeTab = computed(() => TABS.find(({ key }) => key === tab) ?? TABS[0]);
const tabs = computed(() =>
  TABS.map(({ key, label }) => ({ key, label, to: `${playerPath(id)}/${key}` }))
);

const player = useLoader(
  () => id,
  (playerId) => apiClient.get<AdminPlayer>(`/admin/players/${playerId}`)
);
const facts = computed(() => {
  const data = player.state.data;
  if (!data) return [];
  return [
    { label: 'Signed up', value: formatDateTime(data.signedUpAt) },
    { label: 'Last visit', value: lastVisitLabel(data.lastVisitAt) },
    { label: 'Active days of 90', value: String(data.activeDays) },
    { label: 'Influence', value: data.influence === null ? '–' : formatCount(data.influence) },
    { label: 'Stations', value: String(data.stations) },
    { label: 'Alliance', value: data.allianceTag ?? '–' },
    { label: 'Beginner mission', value: missionLabel(data.mission) },
  ];
});
</script>

<template>
  <router-link :to="lastList" class="self-start text-[13px] text-ui-muted hover:text-ui-text">
    ← Back to the list
  </router-link>
  <LoadPanel v-slot="{ data }" :loader="player" missing="No such player.">
    <div class="flex flex-col gap-4">
      <header class="ui-card">
        <h1 class="flex items-baseline gap-3 text-xl font-semibold text-ui-bright wrap-anywhere">
          {{ data.name }}
          <span
            class="shrink-0 text-[13px] font-normal"
            :class="data.status === 'banned' ? 'text-ui-orange' : 'text-ui-muted'"
          >
            {{ statusLabel(data.status) }}
          </span>
        </h1>
        <dl class="flex flex-wrap gap-x-8 gap-y-2">
          <div v-for="fact in facts" :key="fact.label">
            <dt class="text-xs text-ui-muted">{{ fact.label }}</dt>
            <dd class="text-ui-text">{{ fact.value }}</dd>
          </div>
        </dl>
      </header>
      <nav class="flex gap-1.5" aria-label="About this player">
        <router-link
          v-for="item in tabs"
          :key="item.key"
          :to="item.to"
          class="ui-tab flex items-center"
          :class="{ 'ui-tab-active': item.key === activeTab.key }"
          :aria-current="item.key === activeTab.key ? 'page' : undefined"
        >
          {{ item.label }}
        </router-link>
      </nav>
      <PlayerHistory v-if="activeTab.key === 'history'" :player-id="id" :query="query" />
      <PlayerAccount
        v-else-if="activeTab.key === 'account'"
        :player-id="id"
        :player-name="data.name"
        :query="query"
        @changed="player.reload()"
        @stale="player.refresh()"
      />
      <component :is="activeTab.view" v-else :player-id="id" />
    </div>
  </LoadPanel>
</template>
