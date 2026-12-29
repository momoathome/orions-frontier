<script setup lang="ts">
import { computed } from 'vue';
import type { AdminOverview } from '@orions-frontier/shared';
import AdminBlock from './AdminBlock.vue';
import { formatDay, formatShare } from './format.js';
import { playersLink } from './players-query.js';

const { weeks } = defineProps<{ weeks: AdminOverview['returnRate'] }>();

const rows = computed(() =>
  weeks.map(({ week, signups, day1, day7, day30 }) => ({
    week,
    signups,
    label: formatDay(week),
    to: playersLink({ signupWeek: week }),
    rates: [
      { key: 'day1', text: formatShare(day1.active, day1.players) },
      { key: 'day7', text: formatShare(day7.active, day7.players) },
      { key: 'day30', text: formatShare(day30.active, day30.players) },
    ],
  }))
);
</script>

<template>
  <AdminBlock
    title="Return rate per signup week"
    note="Players active exactly 1, 7 and 30 days after signup, always the last 13 weeks. Accounts closed since stay in it, but not in the list behind a week."
  >
    <table class="w-full border-collapse text-left text-[13px]">
      <thead class="text-xs text-ui-muted">
        <tr>
          <th class="pb-1 font-normal" scope="col">Week from</th>
          <th class="pb-1 text-right font-normal" scope="col">Signups</th>
          <th class="pb-1 text-right font-normal" scope="col">Day 1</th>
          <th class="pb-1 text-right font-normal" scope="col">Day 7</th>
          <th class="pb-1 text-right font-normal" scope="col">Day 30</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="row in rows" :key="row.week" class="border-t border-ui-line">
          <th class="py-1 font-normal" scope="row">
            <router-link :to="row.to" class="hover:text-ui-cyan hover:underline">
              {{ row.label }}
            </router-link>
          </th>
          <td class="ui-num py-1 text-right text-ui-bright">{{ row.signups }}</td>
          <td v-for="rate in row.rates" :key="rate.key" class="py-1 text-right">{{ rate.text }}</td>
        </tr>
      </tbody>
    </table>
  </AdminBlock>
</template>
