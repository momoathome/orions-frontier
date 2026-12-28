<script setup lang="ts">
import { defineAsyncComponent, ref } from 'vue';
import {
  achievementGoal,
  achievementTitle,
  ACHIEVEMENTS,
  type AchievementDefinition,
} from '@orions-frontier/game-config';
import type { AchievementUnlock } from '@orions-frontier/shared';
import Medal from './Medal.vue';
import { medalPalette } from './medals.js';
import { definitionOf } from './progress.js';

/** The page around it may be in another language than the medals. */
defineProps<{ title?: string; lead?: string }>();

/** For visitors without an account: a few real medals, each sets off its real celebration. */
const Celebration = defineAsyncComponent(() => import('./Celebration.vue'));
const playing = ref<AchievementUnlock | null>(null);

const line = definitionOf('scrap_maker');
const feats = (['wipeout', 'lone_wolf', 'not_today', 'phoenix'] as const).map(definitionOf);
const featCount = ACHIEVEMENTS.filter(({ category }) => category === 'Feats').length;

/** Higher tiers are larger, so the row builds up. */
const TIER_SIZES = [
  'size-20 md:size-26',
  'size-22 md:size-28',
  'size-24 md:size-31',
  'size-26 md:size-34',
  'size-28 md:size-36',
];

const glow = (tier: number, feat: boolean) => ({ '--medal': medalPalette(tier, feat).color });
const play = ({ key }: AchievementDefinition, tier: number) => (playing.value = { key, tier });
</script>

<template>
  <div>
    <h2 class="text-[32px] leading-tight font-medium text-ui-bright">
      {{ title ?? 'Some milestones go off like a supernova' }}
    </h2>
    <p class="mt-4 max-w-[36rem] text-[15px] text-pretty text-ui-soft">
      {{
        lead ??
        `${ACHIEVEMENTS.length - featCount} achievements in five tiers, plus ${featCount} feats. Pick a medal and set one off, with sound.`
      }}
    </p>

    <!-- Phones swipe through the tiers, a third one peeks in; the padding leaves room for glow and focus ring. -->
    <ul
      class="-mx-6 mt-6 flex snap-x scroll-px-6 items-end gap-2 overflow-x-auto overscroll-x-contain px-6 py-6 [scrollbar-width:none] md:mx-0 md:grid md:grid-cols-5 md:overflow-visible md:px-0"
      :aria-label="`${line.name}, five tiers`"
    >
      <li
        v-for="(size, index) in TIER_SIZES"
        :key="size"
        class="w-32 shrink-0 snap-start md:w-auto"
      >
        <button
          type="button"
          class="group flex w-full cursor-pointer flex-col items-center gap-4 rounded-xl py-2 text-center md:px-2"
          :style="glow(index + 1, false)"
          @click="play(line, index + 1)"
        >
          <Medal
            :definition="line"
            :tier="index + 1"
            class="transition duration-300 group-hover:scale-108 group-hover:drop-shadow-[0_0_22px_var(--medal)] motion-reduce:transition-none"
            :class="size"
          />
          <span class="flex flex-col gap-1">
            <span class="font-medium whitespace-nowrap text-ui-bright">{{
              achievementTitle(line, index + 1)
            }}</span>
            <span class="text-[13px] text-ui-soft">{{ achievementGoal(line, index + 1) }}</span>
          </span>
        </button>
      </li>
    </ul>

    <h3 class="mt-8 text-lg font-medium text-ui-bright">Feats for stories worth telling</h3>
    <ul class="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      <li v-for="feat in feats" :key="feat.key">
        <button
          type="button"
          class="group flex h-full w-full cursor-pointer items-center gap-3 rounded-xl border border-ui-line bg-ui-card p-4 text-left transition-colors hover:border-ui-line-strong"
          :style="glow(1, true)"
          @click="play(feat, 1)"
        >
          <Medal
            :definition="feat"
            :tier="1"
            class="size-16 shrink-0 transition duration-300 group-hover:drop-shadow-[0_0_12px_var(--medal)] motion-reduce:transition-none"
          />
          <span class="flex flex-col gap-1">
            <span class="font-medium text-ui-bright">{{ feat.name }}</span>
            <span class="text-[13px] text-ui-soft">{{ achievementGoal(feat, 1) }}</span>
          </span>
        </button>
      </li>
    </ul>

    <Celebration v-if="playing" :unlock="playing" :others="0" @close="playing = null">
      <template #actions="{ close }">
        <router-link
          to="/register"
          class="ui-btn ui-btn-cta h-11 px-6 text-shadow-none"
          @click.stop
        >
          Start your station
        </router-link>
        <button
          type="button"
          autofocus
          class="ui-btn h-11 bg-ui-card/90 px-6 text-ui-soft"
          @click.stop="close"
        >
          Back
        </button>
      </template>
    </Celebration>
  </div>
</template>
