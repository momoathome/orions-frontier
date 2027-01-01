<script setup lang="ts">
import { computed } from 'vue';
import { useRouter, type LocationQuery } from 'vue-router';
import type { AdminPlayerAccount } from '@orions-frontier/shared';
import { apiClient } from '../../shared/api/api-client.js';
import ActionsBlock from './ActionsBlock.vue';
import AdminBlock from './AdminBlock.vue';
import FeedbackList from './FeedbackList.vue';
import { statusLabel } from './format.js';
import { useLoader } from './loader.js';
import LoadPanel from './LoadPanel.vue';
import NotesBlock from './NotesBlock.vue';
import { alliancePath, pageOf } from './players-query.js';

const { playerId, query } = defineProps<{
  playerId: string;
  playerName: string;
  query: LocationQuery;
}>();
const emit = defineEmits<{ changed: []; stale: [] }>();
const router = useRouter();
const feedbackPage = computed(() => pageOf(query));
const openFeedbackPage = (page: number, replace: boolean) =>
  router.push({ query: page > 1 ? { page } : {}, replace });
const account = useLoader(
  () => playerId,
  (id) => apiClient.get<AdminPlayerAccount>(`/admin/players/${id}/account`)
);
/** The head of the page shows the name and the status as well. */
function onChanged() {
  emit('changed');
  void account.reload();
}
/** The same while a window is open, which has to stay whatever comes back. */
function onStale() {
  emit('stale');
  void account.refresh();
}
const facts = computed(() => {
  const data = account.state.data;
  if (!data) return [];
  const { alliance } = data;
  return [
    { label: 'Email', value: data.email },
    { label: 'Status', value: statusLabel(data.status) },
    {
      label: 'Alliance',
      value: alliance ? `[${alliance.tag}] ${alliance.name}, ${alliance.role}` : 'None',
      to: alliance ? alliancePath(alliance.id) : undefined,
    },
    { label: 'Notifications', value: data.notifications ? 'On' : 'Off' },
  ];
});
</script>

<template>
  <LoadPanel v-slot="{ data }" :loader="account">
    <div class="flex flex-col gap-4">
      <AdminBlock title="Account">
        <dl class="grid grid-cols-[max-content_1fr] gap-x-8 gap-y-2">
          <template v-for="fact in facts" :key="fact.label">
            <dt class="text-ui-muted">{{ fact.label }}</dt>
            <dd class="wrap-anywhere">
              <router-link v-if="fact.to" :to="fact.to" class="text-ui-cyan hover:underline">{{
                fact.value
              }}</router-link>
              <template v-else>{{ fact.value }}</template>
            </dd>
          </template>
        </dl>
      </AdminBlock>
      <ActionsBlock
        :player-id="playerId"
        :player-name="playerName"
        :status="data.status"
        :is-admin="data.isAdmin"
        :actions="data.actions"
        @changed="onChanged"
        @stale="onStale"
      />
      <NotesBlock
        v-if="!data.isAdmin"
        :player-id="playerId"
        :player-name="playerName"
        :notes="data.notes"
        @changed="account.reload()"
        @stale="account.refresh()"
      />
    </div>
  </LoadPanel>
  <section class="flex flex-col gap-3" aria-label="Feedback">
    <h2 class="text-[15px] font-semibold text-ui-bright">Feedback</h2>
    <FeedbackList
      :player-id="playerId"
      :page="feedbackPage"
      empty-text="No feedback from this player."
      @page="openFeedbackPage"
    />
  </section>
</template>
