<script setup lang="ts">
import { computed } from 'vue';
import { formatDateTime } from './format.js';

// Names with their level, and until when the next one is being built.
const { items, empty } = defineProps<{
  items: readonly { name: string; level: number; upgradeEndsAt: string | null }[];
  empty: string;
}>();
const rows = computed(() =>
  items.map(({ name, level, upgradeEndsAt }) => ({
    name,
    level,
    upgrade: upgradeEndsAt ? `▲ ${level + 1} until ${formatDateTime(upgradeEndsAt)}` : '',
  }))
);
</script>

<template>
  <p v-if="rows.length === 0" class="text-[13px] text-ui-muted">{{ empty }}</p>
  <ul v-else class="text-[13px]">
    <li v-for="row in rows" :key="row.name" class="flex flex-wrap justify-between gap-x-3 py-0.5">
      <span>{{ row.name }}</span>
      <span class="ui-num text-ui-bright">{{ row.level }}</span>
      <span v-if="row.upgrade" class="w-full text-xs text-ui-amber">{{ row.upgrade }}</span>
    </li>
  </ul>
</template>
