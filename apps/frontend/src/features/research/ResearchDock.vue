<script setup lang="ts">
import { ref } from 'vue';
import { QUEUE_LIMIT } from '@orions-frontier/shared';
import { apiErrorMessage } from '../../shared/api/api-client';
import QueueDock from '../../shared/ui/QueueDock.vue';
import { useResearchQueue } from './research-queue';
import { useResearchStore } from './store.js';

/** What is being researched and what waits; stays visible whatever the tree has selected. */
const research = useResearchStore();

const { running, queue } = useResearchQueue();

/** Technology key or queue job that is being cancelled. */
const busy = ref<string | null>(null);
const error = ref<string | null>(null);
async function run(id: string, action: () => Promise<void>, fallback: string) {
  busy.value = id;
  error.value = null;
  try {
    await action();
  } catch (cause) {
    error.value = apiErrorMessage(cause, fallback);
  } finally {
    busy.value = null;
  }
}
const technology = (id: string) =>
  research.running.find((tech) => tech.definition.key === id)?.definition.key;
function cancel(id: string) {
  const key = technology(id);
  if (key) void run(id, () => research.cancelResearch(key), 'Research could not be cancelled');
}
function select(id: string) {
  const key = technology(id);
  if (key) research.openView(key);
}
</script>

<template>
  <QueueDock
    v-if="research.state.research"
    title="Researching now"
    :slots="research.state.research.slots"
    :running="running"
    :queue="queue"
    :limit="QUEUE_LIMIT"
    :busy-id="busy"
    :error="error"
    selectable
    @cancel="cancel"
    @remove="(id) => run(id, () => research.removeQueued(id), 'Queue entry could not be removed')"
    @select="select"
  >
    <template #empty>Nothing. Select a research in the tree to start it.</template>
  </QueueDock>
</template>
