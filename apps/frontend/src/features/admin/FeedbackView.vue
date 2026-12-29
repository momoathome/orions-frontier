<script setup lang="ts">
import { computed } from 'vue';
import { useRouter, type LocationQuery } from 'vue-router';
import type { FeedbackState } from '@orions-frontier/shared';
import FeedbackList from './FeedbackList.vue';
import { parseFeedbackQuery } from './players-query.js';

const { query } = defineProps<{ query: LocationQuery }>();
const router = useRouter();

const TABS: readonly { state: FeedbackState; label: string; emptyText: string }[] = [
  { state: 'open', label: 'Open', emptyText: 'No open feedback.' },
  { state: 'done', label: 'Done', emptyText: 'Nothing done yet.' },
];
const shown = computed(() => parseFeedbackQuery(query));
const linkTo = (state: FeedbackState, page = 1) => ({
  query: { state, ...(page > 1 ? { page } : {}) },
});
const tabs = computed(() =>
  TABS.map((tab) => ({ ...tab, active: tab.state === shown.value.state, to: linkTo(tab.state) }))
);
const emptyText = computed(() => tabs.value.find(({ active }) => active)?.emptyText ?? '');
const openPage = (page: number, replace: boolean) =>
  router.push({ ...linkTo(shown.value.state, page), replace });
</script>

<template>
  <header class="flex flex-wrap items-center gap-x-6 gap-y-2">
    <h1 class="text-xl font-semibold text-ui-bright">Feedback</h1>
    <nav class="flex gap-1.5" aria-label="State">
      <router-link
        v-for="tab in tabs"
        :key="tab.state"
        :to="tab.to"
        class="ui-tab flex items-center"
        :class="{ 'ui-tab-active': tab.active }"
        :aria-current="tab.active ? 'true' : undefined"
      >
        {{ tab.label }}
      </router-link>
    </nav>
  </header>
  <FeedbackList :state="shown.state" :page="shown.page" :empty-text="emptyText" @page="openPage" />
</template>
