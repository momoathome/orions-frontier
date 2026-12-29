<script setup lang="ts">
import { computed } from 'vue';
import type { LocationQuery } from 'vue-router';
import type { AdminBalancing } from '@orions-frontier/shared';
import { apiClient } from '../../shared/api/api-client.js';
import { shownGroup, type Who } from './balancing.js';
import CombatBlock from './CombatBlock.vue';
import EconomyBlock from './EconomyBlock.vue';
import FeatureUseBlock from './FeatureUseBlock.vue';
import { formatCount, formatDate, formatDateTime } from './format.js';
import { useLoader } from './loader.js';
import LoadPanel from './LoadPanel.vue';
import PeriodTabs from './PeriodTabs.vue';
import { parsePeriod } from './players-query.js';
import ProgressBlock from './ProgressBlock.vue';

const { query } = defineProps<{ query: LocationQuery }>();
const days = computed(() => parsePeriod(query));
const who = computed((): Who => (query['who'] === 'bots' ? 'bots' : 'players'));
const balancing = useLoader(
  () => days.value,
  (period) => apiClient.get<AdminBalancing>('/admin/balancing', { params: { days: period } })
);
const group = computed(() => {
  const { data } = balancing.state;
  return data && shownGroup(who.value, data.days, data);
});

const GROUPS: readonly { who: Who; label: string }[] = [
  { who: 'players', label: 'Players' },
  { who: 'bots', label: 'Bots' },
];
const groups = computed(() =>
  GROUPS.map((item) => ({
    ...item,
    active: item.who === who.value,
    to: { query: { ...query, who: item.who } },
  }))
);
const summary = computed(() => {
  const { data } = balancing.state;
  if (!data) return '';
  if (who.value === 'bots') {
    return `Bots: ${formatCount(data.bots.accounts)}. There is no list of bots, so their rows open nothing.`;
  }
  const since = data.firstCountedDay
    ? `visits are counted since ${formatDate(data.firstCountedDay)}`
    : 'no visit was counted so far';
  return `Players active in the last ${data.days} days: ${formatCount(data.players.accounts)}; ${since}. A row with › opens the players behind it.`;
});
</script>

<template>
  <header class="flex flex-wrap items-center gap-x-6 gap-y-2">
    <h1 class="text-xl font-semibold text-ui-bright">Balancing</h1>
    <PeriodTabs :days="days" :query="query" />
    <nav class="flex gap-1.5" aria-label="Accounts">
      <router-link
        v-for="item in groups"
        :key="item.who"
        :to="item.to"
        class="ui-tab flex items-center"
        :class="{ 'ui-tab-active': item.active }"
        :aria-current="item.active ? 'true' : undefined"
      >
        {{ item.label }}
      </router-link>
    </nav>
    <p v-if="balancing.state.data" class="ml-auto text-[13px] text-ui-muted">
      As of {{ formatDateTime(balancing.state.data.computedAt) }}, renewed every 5 minutes. Days are
      in UTC.
    </p>
  </header>
  <p v-if="summary" class="text-[13px] text-ui-muted">{{ summary }}</p>
  <LoadPanel v-slot="{ data }" :loader="balancing">
    <div v-if="group" class="flex flex-col gap-4">
      <EconomyBlock :group="group" />
      <ProgressBlock :group="group" />
      <CombatBlock :group="group" :after-attack="data.afterAttack" />
      <FeatureUseBlock :group="group" />
    </div>
  </LoadPanel>
</template>
