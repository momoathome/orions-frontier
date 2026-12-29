<script setup lang="ts">
import { computed } from 'vue';
import type { LocationQuery } from 'vue-router';
import { adminPeriods, type AdminPeriod } from '@orions-frontier/shared';

// Every other part of the address stays as it is.
const { days, query } = defineProps<{ days: AdminPeriod; query: LocationQuery }>();
const periods = computed(() =>
  adminPeriods.map((period) => ({ days: period, to: { query: { ...query, days: period } } }))
);
</script>

<template>
  <nav class="flex gap-1.5" aria-label="Period">
    <router-link
      v-for="period in periods"
      :key="period.days"
      :to="period.to"
      class="ui-tab flex items-center"
      :class="{ 'ui-tab-active': period.days === days }"
      :aria-current="period.days === days ? 'true' : undefined"
    >
      {{ period.days }} days
    </router-link>
  </nav>
</template>
