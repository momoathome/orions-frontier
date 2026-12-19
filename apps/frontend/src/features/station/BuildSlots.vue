<script setup lang="ts">
import { ref } from 'vue';
import { QUEUE_LIMIT } from '@orions-frontier/shared';
import { apiClient, apiErrorMessage } from '../../shared/api/api-client';
import { queuedJobName } from '../../shared/lib/queue';
import QueueDock from '../../shared/ui/QueueDock.vue';
import { useBuildQueue } from './build-queue';
import { useStationStore } from './store.js';

/** Building and defense upgrades share these slots; Parallel Construction adds more. */
const { stationId } = defineProps<{ stationId: string }>();
const emit = defineEmits<{ changed: [] }>();
const stationStore = useStationStore();
const { slots, running, queue } = useBuildQueue(() => stationId);

const busy = ref<string | null>(null);
const error = ref<string | null>(null);
async function run(id: string, path: string, fallback: string) {
  busy.value = id;
  error.value = null;
  try {
    await apiClient.delete(path);
    await stationStore.refreshStation(stationId);
    emit('changed');
  } catch (cause) {
    error.value = apiErrorMessage(cause, fallback);
  } finally {
    busy.value = null;
  }
}
function cancel(id: string) {
  const entry = slots.value?.running.find((item) => `${item.kind}:${item.key}` === id);
  if (!entry) return;
  const section = entry.kind === 'defense' ? 'defense' : 'buildings';
  void run(
    id,
    `/stations/${stationId}/${section}/${entry.key}/upgrade`,
    `${queuedJobName(entry)} upgrade could not be cancelled`
  );
}
</script>

<template>
  <QueueDock
    v-if="slots"
    title="Building now"
    :slots="slots.total"
    :running="running"
    :queue="queue"
    :limit="QUEUE_LIMIT"
    :busy-id="busy"
    :error="error"
    @cancel="cancel"
    @remove="
      (id) => run(id, `/stations/${stationId}/queue/${id}`, 'Queue entry could not be removed')
    "
  >
    <template #empty>Every build slot is free. Start an upgrade above.</template>
  </QueueDock>
</template>
