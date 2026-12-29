<script setup lang="ts">
import type { ReportRow } from './away-report.js';

/** One list of the away report: what stalled, or what got finished. */
defineProps<{
  title: string;
  rows: (ReportRow & { place: string; canOpen: boolean })[];
}>();
defineEmits<{ open: [row: ReportRow] }>();
</script>

<template>
  <section v-if="rows.length > 0" class="flex flex-col gap-2" :aria-label="title">
    <h3 class="ui-label">{{ title }}</h3>
    <ul class="flex flex-col gap-1">
      <li v-for="row in rows" :key="row.key" class="flex items-center gap-3 px-3 py-1">
        <span class="w-24 shrink-0 text-[13px] text-ui-muted">{{ row.label }}</span>
        <span class="flex min-w-0 flex-1 flex-col">
          <span class="text-[13px] text-ui-text">{{ row.detail }}</span>
          <span v-if="row.place" class="text-xs text-ui-muted">{{ row.place }}</span>
        </span>
        <button
          v-if="row.canOpen"
          type="button"
          class="ui-btn h-8 px-3 text-xs"
          :aria-label="`Open ${row.label}`"
          @click="$emit('open', row)"
        >
          Open
        </button>
      </li>
    </ul>
  </section>
</template>
