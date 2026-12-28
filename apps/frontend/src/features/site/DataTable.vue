<script setup lang="ts">
import type { DataEntry } from './data-tables.js';

const { entry, levels, requires } = defineProps<{
  entry: DataEntry;
  /** Words in the page's language: "level" and "levels", "Requires". */
  levels: readonly [string, string];
  requires: string;
}>();
</script>

<template>
  <details :id="entry.key" class="ui-card scroll-mt-8 gap-0 rounded-xl p-0">
    <summary class="cursor-pointer px-5 py-4">
      <h4 class="inline text-lg font-medium text-ui-bright">{{ entry.name }}</h4>
      <span class="ui-num ml-3 text-sm text-ui-muted"
        >{{ entry.levels }} {{ levels[entry.levels === 1 ? 0 : 1] }}</span
      >
      <p class="mt-1 max-w-[42rem] text-[15px] text-pretty text-ui-soft">{{ entry.description }}</p>
      <p v-if="entry.requires" class="mt-1 text-sm text-ui-muted">
        {{ requires }}: {{ entry.requires }}
      </p>
    </summary>
    <div class="overflow-x-auto border-t border-ui-line px-5 py-4" tabindex="0">
      <table class="w-full text-sm">
        <thead>
          <tr class="text-left text-ui-muted">
            <th
              v-for="column in entry.columns"
              :key="column"
              scope="col"
              class="py-1.5 pr-6 font-normal whitespace-nowrap"
            >
              {{ column }}
            </th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="row in entry.rows" :key="row[0]" class="border-t border-ui-line">
            <td
              v-for="(cell, index) in row"
              :key="index"
              class="ui-num py-1.5 pr-6 whitespace-nowrap"
            >
              {{ cell }}
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  </details>
</template>
