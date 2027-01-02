<script setup lang="ts">
import { computed } from 'vue';
import { useRouter, type LocationQuery } from 'vue-router';
import type { AdminActionPage } from '@orions-frontier/shared';
import { apiClient } from '../../shared/api/api-client.js';
import ActionLog from './ActionLog.vue';
import { useLoader } from './loader.js';
import PagedPanel from './PagedPanel.vue';
import { pageOf } from './players-query.js';

const { query } = defineProps<{ query: LocationQuery }>();
const router = useRouter();
const PAGE_SIZE = 50;
const NOUNS = ['action', 'actions'] as const;

const page = computed(() => pageOf(query));
const list = useLoader(
  () => page.value,
  (shown) =>
    apiClient.get<AdminActionPage>('/admin/actions', {
      params: { limit: PAGE_SIZE, offset: (shown - 1) * PAGE_SIZE },
    })
);
const openPage = (next: number) => router.push({ query: next > 1 ? { page: next } : {} });
</script>

<template>
  <h1 class="text-xl font-semibold text-ui-bright">Log</h1>
  <p class="text-[13px] text-ui-muted">
    What admins did to accounts, stations, flights, alliances and bots, newest first. Entries about
    a player disappear with the account.
  </p>
  <PagedPanel
    v-slot="{ data }"
    :loader="list"
    :page="page"
    :page-size="PAGE_SIZE"
    :nouns="NOUNS"
    empty-text="No actions so far."
    @page="openPage"
  >
    <ActionLog :actions="data.actions" of="all" />
  </PagedPanel>
</template>
