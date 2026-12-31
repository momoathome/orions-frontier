import { reactive, watch } from 'vue';
import type { StationIncome } from '@orions-frontier/shared';

type Source = StationIncome['sources'][number];
export type SourceOrder = 'depletion' | 'rate';

const ORDER_KEY = 'mining_source_order';

/** Browser-local setting: what the sources in the Logistics tab are sorted by. */
export const sourcePrefs = reactive<{ order: SourceOrder }>({
  order: localStorage.getItem(ORDER_KEY) === 'rate' ? 'rate' : 'depletion',
});

watch(
  () => sourcePrefs.order,
  (order) => {
    localStorage.setItem(ORDER_KEY, order);
  }
);

/** Soonest depleted first, unknown last, or highest yield first; each source's best resource first. */
export function sortSources(sources: readonly Source[], order: SourceOrder): Source[] {
  const depletion = (source: Source) => source.depletionHours ?? Number.MAX_VALUE;
  return sources
    .map((source) => ({
      ...source,
      byResource: [...source.byResource].sort((a, b) => b.perHour - a.perHour),
    }))
    .sort(
      (a, b) => (order === 'depletion' ? depletion(a) - depletion(b) : 0) || b.perHour - a.perHour
    );
}
