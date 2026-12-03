<script setup lang="ts">
import { computed, ref } from 'vue';
import { QUEUE_LIMIT } from '@orions-frontier/shared';
import { apiErrorMessage } from '../../shared/api/api-client';
import { live } from '../../shared/lib/live.js';
import { queuedJobName, type QueueItem, type RunningItem } from '../../shared/lib/queue';
import QueueDock from '../../shared/ui/QueueDock.vue';
import { estimateQueueTimes } from './queue-times';
import { useResearchStore } from './store.js';

/** What is being researched and what waits; stays visible whatever the tree has selected. */
const research = useResearchStore();

const running = computed<RunningItem[]>(() =>
  research.running.map((tech) => {
    const endsAt = Date.parse(tech.completesAt ?? '');
    return {
      id: tech.definition.key,
      name: tech.definition.name,
      tag: `Lv. ${tech.level + 1}`,
      startedAt: tech.startedAt ? Date.parse(tech.startedAt) : endsAt,
      endsAt,
    };
  })
);
const queue = computed<QueueItem[]>(() => {
  const state = research.state.research;
  if (!state) return [];
  const times = estimateQueueTimes(state, live.now);
  return state.queue.map((job) => ({
    id: job.id,
    name: queuedJobName(job),
    tag: `Lv. ${job.targetLevel}`,
    ...times.get(job.id),
  }));
});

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
