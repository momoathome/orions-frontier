<script setup lang="ts">
import { computed, defineAsyncComponent, ref, watch } from 'vue';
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
import { SHOWCASE_LINES, type ShowcaseCopy, type ShowcaseLine } from './showcase.js';

const { copy, earned, newMedal } = defineProps<{
  copy: ShowcaseCopy;
  /** What the visitor has earned so far, the latest last. */
  earned: readonly ShowcaseLine[];
  /** Selector of the place on the page where a new medal waits to be set off. */
  newMedal: string;
}>();
/** A click on a medal that is still locked. */
const emit = defineEmits<{ locked: [] }>();

/** For visitors without an account: a few real medals, each sets off its real celebration. */
const Celebration = defineAsyncComponent(() => import('./Celebration.vue'));
const playing = ref<AchievementUnlock | null>(null);
const waiting = ref<ShowcaseLine | null>(null);
watch(
  () => earned.at(-1),
  (latest) => (waiting.value = latest ?? null)
);

const line = definitionOf('scrap_maker');
const feats = (['wipeout', 'lone_wolf', 'not_today', 'phoenix'] as const).map(definitionOf);
const featCount = ACHIEVEMENTS.filter(({ category }) => category === 'Feats').length;
const lines = computed(() =>
  SHOWCASE_LINES.map((key) => ({
    definition: definitionOf(key),
    unlocked: earned.includes(key),
    text: earned.includes(key) ? copy.replay : copy.how[key],
  }))
);

/** Higher tiers are larger, so the row builds up. */
const TIER_SIZES = ['w-[102px]', 'w-[116px]', 'w-[130px]', 'w-[144px]', 'w-[158px]'];

const glow = (tier: number, feat = false) => ({ '--medal': medalPalette(tier, feat).color });
function play({ key }: Pick<AchievementDefinition, 'key'>, tier: number) {
  if (waiting.value === key) waiting.value = null;
  playing.value = { key, tier };
}

/** The medal tips towards the mouse, so the metal comes alive. */
function tilt(event: PointerEvent) {
  const button = event.currentTarget;
  if (!(button instanceof HTMLElement) || event.pointerType !== 'mouse') return;
  const { left, top, width, height } = button.getBoundingClientRect();
  button.style.setProperty('--tip-x', `${((event.clientY - top) / height - 0.5) * -34}deg`);
  button.style.setProperty('--tip-y', `${((event.clientX - left) / width - 0.5) * 44}deg`);
}
function level(event: PointerEvent) {
  if (!(event.currentTarget instanceof HTMLElement)) return;
  event.currentTarget.style.removeProperty('--tip-x');
  event.currentTarget.style.removeProperty('--tip-y');
}
</script>

<template>
  <div>
    <h2 class="text-[32px] leading-tight font-medium text-ui-bright">{{ copy.title }}</h2>
    <p class="mt-4 max-w-[36rem] text-base text-pretty text-ui-soft">
      {{ copy.lead(ACHIEVEMENTS.length - featCount, featCount) }}
    </p>

    <!-- Phones swipe through the tiers, a third one peeks in; the padding leaves room for glow and focus ring. -->
    <ul
      class="-mx-6 mt-6 flex snap-x scroll-px-6 items-end gap-2 overflow-x-auto overscroll-x-contain px-6 py-6 [scrollbar-width:none] md:mx-0 md:grid md:grid-cols-5 md:overflow-visible md:px-0"
      :aria-label="`${line.name}, ${copy.tiers}`"
    >
      <li
        v-for="(size, index) in TIER_SIZES"
        :key="size"
        class="w-[150px] shrink-0 snap-start md:w-auto"
      >
        <button
          type="button"
          class="medal flex w-full cursor-pointer flex-col items-center gap-4 rounded-xl py-2 text-center"
          :style="glow(index + 1)"
          @click="play(line, index + 1)"
          @pointermove="tilt"
          @pointerleave="level"
        >
          <Medal :definition="line" :tier="index + 1" class="tip max-w-full" :class="size" />
          <span class="flex flex-col gap-1">
            <span class="font-medium whitespace-nowrap text-ui-bright">{{
              achievementTitle(line, index + 1)
            }}</span>
            <span class="text-[13px] text-ui-soft">{{ achievementGoal(line, index + 1) }}</span>
          </span>
        </button>
      </li>
    </ul>

    <div
      class="earnable mt-8 grid items-center gap-5 rounded-2xl border border-ui-line-strong p-5 lg:grid-cols-[1fr_2.6fr] lg:gap-8 lg:px-7 lg:py-6"
    >
      <div>
        <h3 class="text-lg font-medium text-ui-bright">{{ copy.earnTitle }}</h3>
        <p class="mt-2 text-[15px] text-ui-soft" aria-live="polite">
          {{
            earned.length === SHOWCASE_LINES.length ? copy.allEarned : copy.earned(earned.length)
          }}
        </p>
      </div>
      <ul class="grid gap-5 md:grid-cols-3">
        <li v-for="{ definition, unlocked, text } in lines" :key="definition.key">
          <button
            type="button"
            class="medal flex h-full w-full cursor-pointer items-center gap-3.5 rounded-xl text-left"
            :class="{ locked: !unlocked }"
            :style="glow(1)"
            @click="unlocked ? play(definition, 1) : emit('locked')"
            @pointermove="tilt"
            @pointerleave="level"
          >
            <Medal :definition="definition" :tier="1" class="tip w-19 shrink-0" />
            <span class="flex flex-col gap-1">
              <span class="font-medium text-ui-bright">{{ definition.name }}</span>
              <span class="text-[13px] text-ui-soft">{{ text }}</span>
            </span>
          </button>
        </li>
      </ul>
    </div>

    <ul class="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      <li v-for="feat in feats" :key="feat.key">
        <button
          type="button"
          class="medal flex h-full w-full cursor-pointer items-center gap-3.5 rounded-xl border border-ui-line bg-ui-card p-4 text-left transition-colors hover:border-(--medal)"
          :style="glow(1, true)"
          @click="play(feat, 1)"
          @pointermove="tilt"
          @pointerleave="level"
        >
          <Medal :definition="feat" :tier="1" class="tip w-[62px] shrink-0" />
          <span class="flex flex-col gap-1">
            <span class="font-medium text-ui-bright">{{ feat.name }}</span>
            <span class="text-[13px] text-ui-soft">{{ achievementGoal(feat, 1) }}</span>
          </span>
        </button>
      </li>
    </ul>

    <Teleport :to="newMedal">
      <Transition name="new-medal">
        <button
          v-if="waiting"
          :key="waiting"
          type="button"
          class="new-medal flex w-full cursor-pointer items-center gap-3 rounded-xl border border-(--medal) bg-ui-panel/95 py-2 pr-4.5 pl-2.5 text-left"
          :style="glow(1)"
          @click="play({ key: waiting }, 1)"
        >
          <Medal :definition="definitionOf(waiting)" :tier="1" class="w-13 shrink-0" />
          <span class="flex flex-col">
            <span class="font-semibold text-ui-bright">{{
              copy.unlocked(definitionOf(waiting).name)
            }}</span>
            <span class="text-[13px] text-ui-soft">{{ copy.celebrate }}</span>
          </span>
        </button>
      </Transition>
    </Teleport>

    <Celebration
      v-if="playing"
      :unlock="playing"
      @close="playing = null"
      @skip-all="playing = null"
    >
      <template #actions="{ close }">
        <router-link
          to="/register"
          class="ui-btn ui-btn-cta h-11 px-6 text-shadow-none"
          @click.stop
        >
          {{ copy.start }}
        </router-link>
        <button
          type="button"
          autofocus
          class="ui-btn h-11 bg-ui-card/90 px-6 text-ui-soft"
          @click.stop="close"
        >
          {{ copy.back }}
        </button>
      </template>
    </Celebration>
  </div>
</template>

<style scoped>
.earnable {
  background:
    linear-gradient(100deg, rgba(208, 138, 85, 0.16), transparent 55%), var(--color-ui-card);
}
.tip {
  transform: perspective(500px) rotateX(var(--tip-x, 0deg)) rotateY(var(--tip-y, 0deg));
  transition:
    transform 250ms ease-out,
    filter 300ms;
}
.medal:is(:hover, :focus-visible) .tip {
  filter: drop-shadow(0 0 20px var(--medal)) brightness(1.12);
}
.locked .tip {
  filter: grayscale(1) brightness(0.5);
}
.locked:is(:hover, :focus-visible) .tip {
  filter: grayscale(0.6) brightness(0.8);
}
.new-medal {
  box-shadow: 0 0 34px color-mix(in srgb, var(--medal) 45%, transparent);
  transition: box-shadow 200ms;
}
.new-medal:hover {
  box-shadow: 0 0 52px var(--medal);
}
.new-medal-enter-active {
  transition:
    opacity 300ms,
    transform 550ms cubic-bezier(0.2, 1.6, 0.4, 1);
}
.new-medal-leave-active {
  transition: opacity 150ms;
}
.new-medal-enter-from {
  opacity: 0;
  transform: scale(0.5) translateY(30px);
}
.new-medal-leave-to {
  opacity: 0;
}
@media (prefers-reduced-motion: reduce) {
  .tip {
    transform: none;
  }
  .new-medal-enter-from {
    transform: none;
  }
}
</style>
