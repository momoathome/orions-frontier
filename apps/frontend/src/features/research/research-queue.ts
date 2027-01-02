import { computed } from 'vue';
import { live } from '../../shared/lib/live.js';
import { queuedJobName, type QueueItem, type RunningItem } from '../../shared/lib/queue';
import { estimateQueueTimes } from './queue-times';
import { useResearchStore } from './store.js';

/** Research in the account's slots and the jobs waiting for one. */
export function useResearchQueue() {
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
      ...(state.pausedJobIds.includes(job.id)
        ? { note: 'paused, needs its Laboratory level back' }
        : times.get(job.id)),
    }));
  });
  return { running, queue };
}
