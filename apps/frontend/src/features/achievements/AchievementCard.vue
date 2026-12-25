<script setup lang="ts">
import { computed } from 'vue';
import { achievementGoal } from '@orions-frontier/game-config';
import { formatAmount } from '../../shared/lib/format.js';
import Medal from './Medal.vue';
import { medalPalette } from './medals.js';
import type { LineProgress } from './progress.js';
import { useAchievementStore } from './store.js';

const { line } = defineProps<{ line: LineProgress }>();
const store = useAchievementStore();

const feat = computed(() => line.definition.category === 'Feats');
const color = computed(() => medalPalette(Math.max(1, line.tier), feat.value).color);
const goalTier = computed(() => Math.min(line.tier + 1, line.definition.tiers.length));
/** Feats that happen or do not have no bar to fill. */
const hasBar = computed(() => !feat.value || (!line.complete && line.target > 2));
</script>

<template>
  <button
    type="button"
    class="grid w-full grid-cols-[72px_minmax(0,1fr)] items-center gap-3 rounded-lg border border-ui-line bg-ui-card p-3 text-left transition-colors enabled:cursor-pointer enabled:hover:border-ui-line-strong"
    :disabled="line.tier === 0"
    :title="line.tier > 0 ? 'Play the effect again' : undefined"
    :style="{ '--medal': color }"
    @click="store.replay({ key: line.definition.key, tier: line.tier })"
  >
    <Medal
      :definition="line.definition"
      :tier="Math.max(1, line.tier)"
      class="size-[72px]"
      :class="{ 'opacity-70 grayscale': line.tier === 0 }"
    />
    <span class="flex min-w-0 flex-col gap-1">
      <span class="text-[15px] font-semibold text-ui-bright">{{ line.definition.name }}</span>
      <span class="text-[13px] text-ui-soft">{{ achievementGoal(line.definition, goalTier) }}</span>
      <span
        v-if="hasBar"
        class="ui-bar my-0.5 block"
        role="progressbar"
        :aria-label="line.definition.name"
        :aria-valuenow="Math.min(line.value, line.target)"
        :aria-valuemax="line.target"
        :title="`${line.value.toLocaleString('en-US')} / ${line.target.toLocaleString('en-US')}`"
      >
        <span
          class="block h-full rounded-full bg-(--medal)"
          :style="{ width: `${line.share * 100}%` }"
        />
      </span>
      <span v-if="!feat" class="ui-num flex flex-wrap gap-x-2.5 text-[13px]">
        <span
          v-for="(target, index) in line.definition.tiers"
          :key="target"
          :class="index < line.tier ? 'text-(--medal)' : 'text-ui-dim'"
          >{{ formatAmount(target).replace('.0', '') }}</span
        >
      </span>
    </span>
  </button>
</template>
