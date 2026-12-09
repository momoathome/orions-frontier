import { computed } from 'vue';
import { live } from '../../shared/lib/live.js';
import type { QueueItem, RunningItem } from '../../shared/lib/queue';
import { useStationStore } from '../station/index.js';

/** Ship orders in a station's production slots and the ones waiting for a slot. */
export function useProductionQueue(station: () => string) {
  const stationStore = useStationStore();
  const fleet = computed(() => stationStore.state.details[station()]?.fleet ?? null);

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
  return { fleet, running, queue };
}
