<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, useTemplateRef } from 'vue';
import { achievementGoal, TIER_NAMES } from '@orions-frontier/game-config';
import type { AchievementUnlock } from '@orions-frontier/shared';
import { playCelebrationSound } from './celebration-sound.js';
import Medal from './Medal.vue';
import { medalPalette } from './medals.js';
import { definitionOf } from './progress.js';
import { useAchievementStore } from './store.js';
import { playCelebration, type CelebrationPlayer } from './supernova.js';

/** A new achievement flies out of the middle of the screen; on top of everything, also windows. */
const {
  unlock,
  others = 0,
  position = 1,
} = defineProps<{
  unlock: AchievementUnlock;
  /** How many follow; then this one closes by itself. */
  others?: number;
  /** Place in a series, from 1. */
  position?: number;
}>();
const emit = defineEmits<{ close: []; skipAll: []; overview: [] }>();
defineSlots<{ actions?: (props: { close: () => void }) => unknown }>();

const store = useAchievementStore();
const definition = computed(() => definitionOf(unlock.key));
const feat = computed(() => definition.value.category === 'Feats');
const palette = computed(() => medalPalette(unlock.tier, feat.value));

const dialog = useTemplateRef<HTMLDialogElement>('dialog');
const back = useTemplateRef<HTMLCanvasElement>('back');
const front = useTemplateRef<HTMLCanvasElement>('front');
const medal = useTemplateRef<HTMLElement>('medal');
const spinner = useTemplateRef<HTMLElement>('spinner');
const dim = useTemplateRef<HTMLElement>('dim');
const flash = useTemplateRef<HTMLElement>('flash');
const words = useTemplateRef<HTMLElement>('words');

let player: CelebrationPlayer | null = null;
let stopSound: (() => void) | null = null;
const leaving = ref(false);

onMounted(() => {
  // The dialog first: a closed one has no size to draw in.
  dialog.value?.showModal();
  if (!back.value || !front.value || !medal.value || !spinner.value) return;
  if (!dim.value || !flash.value || !words.value) return;
  const intensity = feat.value ? 3 : unlock.tier;
  player = playCelebration(
    {
      back: back.value,
      front: front.value,
      medal: medal.value,
      spinner: spinner.value,
      dim: dim.value,
      flash: flash.value,
      words: words.value,
    },
    {
      palette: palette.value,
      intensity,
      reducedMotion: matchMedia('(prefers-reduced-motion: reduce)').matches,
    },
    () => {
      if (others > 0) close();
    }
  );
  stopSound = playCelebrationSound(intensity, store.state.volume);
});
onBeforeUnmount(() => {
  // Closing, not only removing it, gives the focus back to where it was.
  dialog.value?.close();
  player?.stop();
  stopSound?.();
});

const FADE_MS = 220;
function leave(then: () => void) {
  if (leaving.value) return;
  leaving.value = true;
  window.setTimeout(then, FADE_MS);
}
const close = () => {
  leave(() => {
    emit('close');
  });
};
const skipAll = () => {
  leave(() => {
    emit('skipAll');
  });
};
const openOverview = () => {
  leave(() => {
    emit('overview');
  });
};
/** The first click skips the effect, the next one closes. */
const onClick = () => {
  if (player?.skip()) stopSound?.();
  else close();
};
</script>

<template>
  <Teleport to="body">
    <dialog
      ref="dialog"
      class="fixed inset-0 m-0 h-dvh max-h-none w-screen max-w-none cursor-pointer overflow-hidden overscroll-contain bg-transparent text-center text-ui-text transition-opacity duration-200 select-none backdrop:bg-transparent"
      :class="{ 'opacity-0': leaving }"
      :style="{ '--medal': palette.color, '--medal-light': palette.light }"
      aria-label="Achievement unlocked"
      @cancel.prevent="skipAll"
      @click="onClick"
      @keydown.enter.self="onClick"
      @keydown.space.self.prevent="onClick"
    >
      <div
        ref="dim"
        class="absolute inset-0 bg-[radial-gradient(circle,#03060ccc,#02040af5)] opacity-0"
      />
      <canvas ref="back" class="absolute inset-0 size-full" />
      <div ref="medal" class="absolute top-[42%] left-1/2 opacity-0 perspective-[900px]">
        <div ref="spinner" class="size-full transform-3d">
          <Medal :definition="definition" :tier="unlock.tier" class="size-full" />
        </div>
      </div>
      <canvas ref="front" class="absolute inset-0 size-full" />
      <div
        ref="flash"
        class="absolute inset-0 bg-[radial-gradient(circle_at_50%_42%,#fff,var(--medal-light)_35%,transparent_80%)] opacity-0"
      />
      <div
        ref="words"
        class="invisible absolute inset-x-0 bottom-0 flex h-[33%] flex-col items-center gap-1.5 px-4 opacity-0 text-shadow-[0_1px_6px_#02040a]"
      >
        <p class="text-base font-semibold text-(--medal-light)">
          {{
            feat ? 'Feat unlocked' : `Achievement unlocked · Tier ${TIER_NAMES[unlock.tier - 1]}`
          }}
        </p>
        <h2
          class="text-[clamp(28px,4.4vw,48px)] leading-tight font-extrabold text-ui-bright [text-shadow:0_0_28px_var(--medal)]"
        >
          {{ definition.name }}
        </h2>
        <p class="text-base text-ui-text">{{ achievementGoal(definition, unlock.tier) }}</p>
        <div class="mt-2 flex flex-wrap justify-center gap-2">
          <slot name="actions" :close="close">
            <button
              type="button"
              autofocus
              class="ui-btn h-11 border-(--medal) bg-ui-card/90 px-6 text-ui-bright hover:border-(--medal-light) hover:text-ui-bright"
              @click.stop="close"
            >
              {{ others > 0 ? `Next (${others} more)` : 'Continue' }}
            </button>
            <button
              v-if="others === 0 && position > 1"
              type="button"
              class="ui-btn h-11 bg-ui-card/90 text-ui-soft"
              @click.stop="openOverview"
            >
              All achievements
            </button>
          </slot>
        </div>
      </div>
      <!-- In reach from the start, unlike the buttons that come with the words. -->
      <button
        v-if="others > 0"
        type="button"
        class="ui-btn absolute top-4 right-4 bg-ui-card/90 text-ui-soft"
        @click.stop="skipAll"
      >
        Skip all
      </button>
    </dialog>
  </Teleport>
</template>
