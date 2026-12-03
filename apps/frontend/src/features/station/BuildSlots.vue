<script setup lang="ts">
import { computed, ref } from 'vue';
import {
  calculateBuildingBuildTime,
  calculateDefenseUpgradeBuildTime,
} from '@orions-frontier/game-config';
import { buildingKeys, defenseUpgradeKeys, isOneOf, QUEUE_LIMIT } from '@orions-frontier/shared';
import { apiClient, apiErrorMessage } from '../../shared/api/api-client';
import { live } from '../../shared/lib/live.js';
import { queuedJobName, type QueueItem, type RunningItem } from '../../shared/lib/queue';
import QueueDock from '../../shared/ui/QueueDock.vue';
import { useResearchStore } from '../research/index.js';
import { estimateStationQueueTimes } from './queue-times';
import { useStationStore } from './store.js';

/** Building and defense upgrades share these slots; Parallel Construction adds more. */
const { stationId } = defineProps<{ stationId: string }>();
const emit = defineEmits<{ changed: [] }>();
const stationStore = useStationStore();
const research = useResearchStore();
const slots = computed(() => stationStore.state.details[stationId]?.buildSlots ?? null);

const running = computed<RunningItem[]>(() =>
  (slots.value?.running ?? []).map((entry) => {
    const endsAt = Date.parse(entry.endsAt);
    // known-limit: the start is derived from today's build speed, like the upgrade cards; send
    // `startedAt` from the API if the bar should never jump.
    const seconds =
      (isOneOf(buildingKeys, entry.key)
        ? calculateBuildingBuildTime(entry.key, entry.targetLevel)
        : isOneOf(defenseUpgradeKeys, entry.key)
          ? calculateDefenseUpgradeBuildTime(entry.key, entry.targetLevel)
          : 0) * stationStore.upgradeTimeFactor(stationId);
    return {
      id: `${entry.kind}:${entry.key}`,
      name: queuedJobName(entry),
      tag: `Lv. ${entry.targetLevel}`,
      startedAt: endsAt - seconds * 1_000,
      endsAt,
    };
  })
);

const queue = computed<QueueItem[]>(() => {
  const value = slots.value;
  if (!value) return [];
  const buildings = Object.fromEntries(
    (stationStore.state.details[stationId]?.buildings ?? []).map((b) => [b.definition.key, b.level])
  );
  const times = estimateStationQueueTimes(
    {
      slots: value.total,
      running: value.running.map((entry) => ({ key: entry.key, endsAt: Date.parse(entry.endsAt) })),
      queue: value.queue,
      buildings,
      research: research.levels,
      constructionBonus: research.modifiers.constructionBonus,
    },
    live.now
  );
  return value.queue.map((job) => ({
    id: job.id,
    name: queuedJobName(job),
    tag: `Lv. ${job.targetLevel}`,
    ...times.get(job.id),
  }));
});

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
