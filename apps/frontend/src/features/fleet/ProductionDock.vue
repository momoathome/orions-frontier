<script setup lang="ts">
import { computed, ref } from 'vue';
import { apiClient, apiErrorMessage } from '../../shared/api/api-client';
import { live } from '../../shared/lib/live.js';
import type { QueueItem, RunningItem } from '../../shared/lib/queue';
import QueueDock from '../../shared/ui/QueueDock.vue';
import { useStationStore } from '../station/index.js';

/** Ship orders in the shipyard's production slots and the ones waiting for a slot. */
const { stationId } = defineProps<{ stationId: string }>();
const stationStore = useStationStore();
const fleet = computed(() => stationStore.state.details[stationId]?.fleet ?? null);

const orders = computed(() =>
  (fleet.value?.spacecrafts ?? [])
    .flatMap((entry) =>
      entry.buildOrders.map((order) => ({
        id: order.id,
        name: entry.definition.name,
        tag: `×${order.amount}`,
        startedAt: Date.parse(order.startedAt),
        endsAt: Date.parse(order.endsAt),
      }))
    )
    .filter((order) => order.endsAt > live.now)
    .sort((a, b) => a.startedAt - b.startedAt || a.endsAt - b.endsAt)
);
const running = computed<RunningItem[]>(() =>
  orders.value.filter((order) => order.startedAt <= live.now)
);
const queue = computed<QueueItem[]>(() =>
  orders.value
    .filter((order) => order.startedAt > live.now)
    .map((order) => ({ ...order, durationSeconds: (order.endsAt - order.startedAt) / 1_000 }))
);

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
