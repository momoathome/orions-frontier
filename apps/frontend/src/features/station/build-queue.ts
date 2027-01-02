import { computed } from 'vue';
import {
  calculateBuildingBuildTime,
  calculateDefenseUpgradeBuildTime,
  SIEGE,
} from '@orions-frontier/game-config';
import { buildingKeys, defenseUpgradeKeys, isOneOf } from '@orions-frontier/shared';
import { live } from '../../shared/lib/live.js';
import { queuedJobName, type QueueItem, type RunningItem } from '../../shared/lib/queue';
import { useResearchStore } from '../research/index.js';
import { estimateStationQueueTimes } from './queue-times';
import { useStationStore } from './store.js';

/** Building and defense upgrades in a station's build slots and the jobs waiting for one. */
export function useBuildQueue(station: () => string) {
  const stationStore = useStationStore();
  const research = useResearchStore();
  const slots = computed(() => stationStore.state.details[station()]?.buildSlots ?? null);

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
            : 0) *
        (entry.repair ? SIEGE.REPAIR_FACTOR : 1) *
        stationStore.upgradeTimeFactor(station());
      return {
        id: `${entry.kind}:${entry.key}`,
        name: queuedJobName(entry),
        tag: `Lv. ${entry.targetLevel}${entry.repair ? ' repair' : ''}`,
        startedAt: endsAt - seconds * 1_000,
        endsAt,
      };
    })
  );

  const queue = computed<QueueItem[]>(() => {
    const value = slots.value;
    if (!value) return [];
    const buildings = Object.fromEntries(
      (stationStore.state.details[station()]?.buildings ?? []).map((b) => [
        b.definition.key,
        b.level,
      ])
    );
    const times = estimateStationQueueTimes(
      {
        slots: value.total,
        running: value.running.map((entry) => ({
          key: entry.key,
          endsAt: Date.parse(entry.endsAt),
        })),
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
      tag: `Lv. ${job.targetLevel}${job.repair ? ' repair' : ''}`,
      ...times.get(job.id),
    }));
  });
  return { slots, running, queue };
}
