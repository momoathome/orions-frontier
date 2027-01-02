<script setup lang="ts">
import { computed } from 'vue';
import { resources } from '@orions-frontier/game-config';
import type { AsteroidVein } from '@orions-frontier/shared';
import { formatRate } from '../../shared/lib/format';
import { resourceName } from '../../shared/lib/resources';
import { yieldPerVein } from './miner-groups';

const { veins, current, after } = defineProps<{
  /** What is left per resource; null while it is unknown outside the scanner. */
  veins: readonly AsteroidVein[] | null;
  /** Own yield per hour now. */
  current: number;
  /** Own yield per hour once the picked ships join or leave; null while none are picked. */
  after: number | null;
}>();

const items = computed(() => {
  const left = veins?.filter((vein) => vein.remainingAmount > 0) ?? [];
  const next = after === null ? null : yieldPerVein(left, after);
  return yieldPerVein(left, current).map(({ vein, perHour }, index) => ({
    key: vein.resourceKey,
    before: perHour,
    after: next?.[index]?.perHour ?? null,
  }));
});
const change = (by: number) => `${by < 0 ? '−' : '+'}${formatRate(Math.abs(by))}`;
</script>

<template>
  <p
    v-if="veins === null"
    class="shrink-0 border-t border-ui-line px-5 py-2.5 text-[13px] text-ui-muted"
  >
    Composition unknown. Your first cargo home shows what is in it.
  </p>
  <ul v-else-if="items.length > 0" class="yields" aria-label="Your yield per resource">
    <li v-for="item in items" :key="item.key" class="bg-ui-panel px-5 py-2.5 low:py-1.5">
      <span class="flex items-center gap-1.5 text-[13px] text-ui-soft">
        <img :src="resources[item.key].image" alt="" class="h-4 w-4 shrink-0 object-contain" />
        {{ resourceName(item.key) }}
      </span>
      <div class="ui-num text-[17px] leading-snug text-ui-bright">
        {{ item.after === null ? '—' : `${formatRate(item.after)}/h` }}
      </div>
      <div v-if="current > 0" class="ui-num flex flex-wrap items-baseline gap-x-1.5 text-[13px]">
        <span class="text-xs text-ui-muted">now {{ formatRate(item.before) }}</span>
        <span
          v-if="item.after !== null"
          :class="item.after < item.before ? 'text-ui-red' : 'text-ui-green'"
          >{{ change(item.after - item.before) }}</span
        >
      </div>
    </li>
  </ul>
</template>

<style scoped>
/* One cell per resource above the total; the gaps are the dividing lines. */
.yields {
  flex-shrink: 0;
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
  gap: 1px;
  border-top: 1px solid var(--color-ui-line);
  background: var(--color-ui-line);
}
@container window (max-width: 600px) {
  .yields {
    grid-template-columns: 1fr 1fr;
  }
  .yields > :last-child:nth-child(odd) {
    grid-column: 1 / -1;
  }
}
</style>
