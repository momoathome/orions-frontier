<script setup lang="ts">
import type { RouteLocationRaw } from 'vue-router';

/** What is filtered now, each with the address that takes it away. */
const { filters } = defineProps<{
  filters: readonly { label: string; to: RouteLocationRaw }[];
}>();
</script>

<template>
  <ul v-if="filters.length > 0" class="flex flex-wrap gap-2" aria-label="Active filters">
    <li
      v-for="filter in filters"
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
</template>
