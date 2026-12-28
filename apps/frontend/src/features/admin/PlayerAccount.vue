<script setup lang="ts">
import { computed } from 'vue';
import type { AdminPlayerAccount } from '@orions-frontier/shared';
import { apiClient } from '../../shared/api/api-client.js';
import AdminBlock from './AdminBlock.vue';
import { statusLabel } from './format.js';
import { useLoader } from './loader.js';
import LoadPanel from './LoadPanel.vue';

const { playerId } = defineProps<{ playerId: string }>();
const account = useLoader(
  () => playerId,
  (id) => apiClient.get<AdminPlayerAccount>(`/admin/players/${id}/account`)
);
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
    },
    { label: 'Notifications', value: data.notifications ? 'On' : 'Off' },
  ];
});
</script>

<template>
  <LoadPanel :loader="account">
    <AdminBlock title="Account">
      <dl class="grid grid-cols-[max-content_1fr] gap-x-8 gap-y-2">
        <template v-for="fact in facts" :key="fact.label">
          <dt class="text-ui-muted">{{ fact.label }}</dt>
          <dd>{{ fact.value }}</dd>
        </template>
      </dl>
    </AdminBlock>
  </LoadPanel>
</template>
