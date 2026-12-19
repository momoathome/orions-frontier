<script setup lang="ts">
import { ref } from 'vue';
import { apiClient, apiErrorMessage } from '../../shared/api/api-client';
import QueueDock from '../../shared/ui/QueueDock.vue';
import { useProductionQueue } from './production-queue';
import { useStationStore } from '../station/index.js';

/** Ship orders in the shipyard's production slots and the ones waiting for a slot. */
const { stationId } = defineProps<{ stationId: string }>();
const stationStore = useStationStore();
const { fleet, running, queue } = useProductionQueue(() => stationId);

const busy = ref<string | null>(null);
const error = ref<string | null>(null);
async function cancel(orderId: string) {
  busy.value = orderId;
  error.value = null;
  try {
    await apiClient.delete(`/stations/${stationId}/spacecrafts/orders/${orderId}`);
    await stationStore.refreshStation(stationId);
  } catch (cause) {
    error.value = apiErrorMessage(cause, 'Order could not be cancelled');
  } finally {
    busy.value = null;
  }
}
</script>

<template>
  <QueueDock
    v-if="fleet"
    title="In production"
    :slots="fleet.productionSlots"
    :running="running"
    :queue="queue"
    :busy-id="busy"
    :error="error"
    @cancel="cancel"
    @remove="cancel"
  >
    <template #empty>The shipyard is idle. Build ships above.</template>
  </QueueDock>
</template>
