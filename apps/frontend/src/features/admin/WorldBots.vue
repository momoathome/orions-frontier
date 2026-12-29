<script setup lang="ts">
import { computed } from 'vue';
import { adminBotGoals, botProfiles, type AdminWorld } from '@orions-frontier/shared';
import AdminBlock from './AdminBlock.vue';
import BarChart from './BarChart.vue';
import { BOTS_COLOR, type BarRow } from './chart.js';
import { formatCount, goalLabel, typeLabel } from './format.js';
import { botsLink, flightsLink } from './world-query.js';

const { bots, problems } = defineProps<{
  bots: AdminWorld['bots'];
  problems: AdminWorld['problems'];
}>();

const SERIES = [{ label: 'Bots', color: BOTS_COLOR }];
const profiles = computed(() =>
  botProfiles.map((profile): BarRow => ({
    key: profile,
    label: typeLabel(profile),
    to: botsLink({ profile }),
    values: [bots.profiles[profile]],
    extras: [],
  }))
);
const goals = computed(() =>
  adminBotGoals.map((goal): BarRow => ({
    key: goal,
    label: goalLabel(goal),
    to: botsLink({ goal }),
    values: [bots.goals[goal]],
    extras: [],
  }))
);
const allBots = botsLink({});
const failingLink = flightsLink({ failing: true });
</script>

<template>
  <AdminBlock
    :title="`Bots: ${formatCount(bots.total)}`"
    note="Goals are those of the home stations. A profile or a goal opens its bots."
  >
    <p v-if="bots.total === 0" class="text-ui-muted">No bots.</p>
    <template v-else>
      <router-link :to="allBots" class="self-start text-[13px] text-ui-cyan hover:underline">
        All bots ›
      </router-link>
      <div class="grid items-start gap-6 xl:grid-cols-2">
        <BarChart :rows="profiles" :series="SERIES" label-head="Profile" />
        <BarChart :rows="goals" :series="SERIES" label-head="Goal" />
      </div>
    </template>
  </AdminBlock>
  <AdminBlock
    title="Problems"
    note="Flights that failed to settle at least once, your own included."
  >
    <p v-if="problems.failing === 0" class="text-ui-muted">
      <span class="text-ui-green" aria-hidden="true">✓</span> Nothing keeps failing.
    </p>
    <p v-else>
      <span class="text-ui-orange" aria-hidden="true">⚠</span>
      <router-link :to="failingLink" class="text-ui-cyan hover:underline">
        Failing flights: {{ formatCount(problems.failing) }} ›
      </router-link>
      Of these need a repair: {{ formatCount(problems.needRepair) }}.
    </p>
  </AdminBlock>
</template>
