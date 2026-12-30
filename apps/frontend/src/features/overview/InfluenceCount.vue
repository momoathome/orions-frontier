<script setup lang="ts">
import { onBeforeUnmount, ref, useTemplateRef, watch } from 'vue';

/** Rank and Influence. A gain flies into the number, which counts up; a new rank lights up. */
const { rank, influence } = defineProps<{ rank: number; influence: number; name: string }>();

const COUNT_MS = 900;
const AMBER = 'var(--color-ui-amber)';
const shown = ref(0);
const change = ref<{ id: number; amount: number } | null>(null);
const plate = useTemplateRef<HTMLElement>('plate');
const number = useTemplateRef<HTMLElement>('number');
const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

let frame = 0;
onBeforeUnmount(() => {
  cancelAnimationFrame(frame);
});
watch(
  () => influence,
  (to, before) => {
    if (before === undefined) {
      shown.value = to;
      return;
    }
    const from = shown.value;
    change.value = { id: (change.value?.id ?? 0) + 1, amount: to - before };
    cancelAnimationFrame(frame);
    if (reducedMotion()) {
      shown.value = to;
      return;
    }
    const begin = performance.now();
    const step = () => {
      const t = Math.min(1, (performance.now() - begin) / COUNT_MS);
      shown.value = Math.round(from + (to - from) * (1 - (1 - t) ** 3));
      if (t < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    // A loss, for example of ships, only counts down.
    if (to > before)
      number.value?.animate(
        [{}, { color: AMBER, textShadow: `0 0 18px ${AMBER}`, offset: 0.2 }, {}],
        1_300
      );
  },
  { immediate: true }
);
watch(
  () => rank,
  (to, before) => {
    if (to >= before || reducedMotion()) return;
    plate.value?.animate(
      [
        { transform: 'rotateX(90deg) scale(1.4)', boxShadow: `0 0 26px ${AMBER}` },
        { transform: 'none', boxShadow: `0 0 26px ${AMBER}`, offset: 0.5 },
        { transform: 'none', boxShadow: '0 0 0 transparent' },
      ],
      { duration: 1_200, easing: 'cubic-bezier(0.2, 0, 0, 1)' }
    );
  }
);
const format = (value: number) => value.toLocaleString('en-US');
</script>

<template>
  <span
    ref="plate"
    class="ui-num grid h-[30px] min-w-9 place-items-center rounded bg-[#2a200b] px-2 text-sm font-bold text-ui-amber"
    >#{{ rank }}</span
  >
  <span class="relative flex flex-col text-left max-sm:hidden">
    <span class="max-w-28 truncate text-[11px] leading-[13px] text-ui-muted">{{ name }}</span>
    <span ref="number" class="ui-num text-[15px] leading-[17px] font-bold text-ui-bright">{{
      format(shown)
    }}</span>
    <span
      v-if="change"
      :key="change.id"
      class="ui-num pointer-events-none absolute top-full right-0 z-10 text-base font-bold whitespace-nowrap"
      :class="change.amount > 0 ? 'gain text-ui-green' : 'loss text-ui-red'"
      aria-hidden="true"
      @animationend="change = null"
      >{{ change.amount > 0 ? '+' : '−' }}{{ format(Math.abs(change.amount)) }}</span
    >
  </span>
</template>

<style scoped>
/* Both stand below the header, clear of every label; a gain then flies into the number. */
.gain {
  animation: gain 1.5s var(--ui-ease) forwards;
}
.loss {
  animation: loss 1.5s var(--ui-ease) forwards;
}
@keyframes gain {
  0% {
    opacity: 0;
    transform: translateY(calc(24px + 24px * var(--ui-shift)))
      scale(calc(1 - 0.2 * var(--ui-shift)));
  }
  20%,
  60% {
    opacity: 1;
    transform: translateY(24px);
  }
  100% {
    opacity: 0;
    transform: translateY(calc(24px - 24px * var(--ui-shift)))
      scale(calc(1 - 0.3 * var(--ui-shift)));
  }
}
@keyframes loss {
  0% {
    opacity: 0;
    transform: translateY(24px);
  }
  25%,
  55% {
    opacity: 1;
    transform: translateY(24px);
  }
  100% {
    opacity: 0;
    transform: translateY(calc(24px + 24px * var(--ui-shift)));
  }
}
</style>
