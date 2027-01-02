<script setup lang="ts">
import { watch } from 'vue';
import type { AdminMoveTargets } from '@orions-frontier/shared';
import { apiClient } from '../../shared/api/api-client.js';
import { formatDateTime } from './format.js';
import { useLoader } from './loader.js';
import LoadPanel from './LoadPanel.vue';
import SlotPicker from './SlotPicker.vue';

/** Chooses the sector and the free slot a station moves to; empty while no move is possible. */
const { stationId, failures } = defineProps<{
  stationId: string;
  /** Each refused attempt loads the slots again: one may be taken by now. */
  failures: number;
}>();
const slotId = defineModel<string>({ required: true });

const targets = useLoader(
  () => `${stationId}:${failures}`,
  () => apiClient.get<AdminMoveTargets>(`/admin/stations/${stationId}/move-targets`)
);
watch(
  () => targets.state.data,
  (data) => {
    if (data?.blockedUntil || data?.slots.length === 0) slotId.value = '';
  }
);
</script>

<template>
  <LoadPanel v-slot="{ data }" :loader="targets" missing="This station no longer stands.">
    <p v-if="data.blockedUntil" class="text-ui-orange" role="status">
      An attack on or from this station is under way. Its last known flight lands on
      {{ formatDateTime(data.blockedUntil) }}; try again after that.
    </p>
    <p v-else-if="data.slots.length === 0" class="text-ui-orange" role="status">
      There is no free slot this station can move to.
    </p>
    <div v-else class="flex flex-col gap-4">
      <SlotPicker v-model="slotId" :slots="data.slots" sector-label="Sector, nearest first" />
      <p class="text-[13px] text-ui-soft">Mining groups that will end: {{ data.miningGroups }}.</p>
    </div>
  </LoadPanel>
</template>
