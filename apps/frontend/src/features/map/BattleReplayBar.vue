<script setup lang="ts">
import { computed, onMounted, onUnmounted, useTemplateRef, watch } from 'vue';
import type { CombatReport } from '@orions-frontier/shared';
import { useAuthStore } from '../auth/index.js';
import type { ReplayState } from './world/battle-player.js';

/** Controls of a battle played back on the map; the result shows once it is over. */
const { report, replay } = defineProps<{ report: CombatReport; replay: ReplayState }>();
const emit = defineEmits<{ speed: [speed: 1 | 2]; skip: []; restart: []; close: [] }>();

const auth = useAuthStore();
const progress = computed(() => (replay.second / replay.seconds) * 100);
const won = computed(() => report.winner === report.side);
const losses = computed(() => {
  const [attacker, defender] = [report.attackerLosses, report.defenderLosses].map((lost) =>
    lost.toLocaleString('en-US')
  );
  // An ally's battle: neither side is the viewer's own.
  if (![report.attackerUserId, report.defenderUserId].includes(auth.user?.id ?? '')) {
    return `Ships lost: ${attacker} attacker, ${defender} defender`;
  }
  const [own, enemy] = report.side === 'attacker' ? [attacker, defender] : [defender, attacker];
  return `Ships lost: ${own} own, ${enemy} enemy`;
});

const bar = useTemplateRef<HTMLElement>('barRef');
// The focused button goes when the controls change; keep the focus in the bar.
watch(
  () => replay.ended,
  () => {
    if (document.activeElement === document.body) bar.value?.focus();
  },
  { flush: 'post' }
);
const onKey = (event: KeyboardEvent) => {
  // An open window above the map takes Escape for itself.
  if (event.key === 'Escape' && !document.querySelector('[aria-modal="true"]')) emit('close');
};
onMounted(() => {
  window.addEventListener('keydown', onKey);
  // The report window that held the focus has just closed.
  bar.value?.focus();
});
onUnmounted(() => {
  window.removeEventListener('keydown', onKey);
});
</script>

<template>
  <section
    ref="barRef"
    tabindex="-1"
    aria-label="Battle replay"
    class="absolute inset-x-3 bottom-3 z-10 mx-auto flex max-w-md cursor-default flex-col gap-2 rounded-md border border-ui-line-strong bg-ui-panel/90 p-3 text-xs text-ui-soft outline-none backdrop-blur-sm"
  >
    <div class="flex items-center justify-between gap-3">
      <p class="min-w-0" aria-live="polite">
        <template v-if="replay.decided">
          <span class="font-semibold" :class="won ? 'text-ui-green' : 'text-ui-red'">{{
            won ? 'Victory' : 'Defeat'
          }}</span>
          · {{ losses }}{{ report.stationDestroyed ? ' · Station destroyed' : '' }}
        </template>
        <template v-else>Battle at {{ report.defender.stationName }}</template>
      </p>
      <button
        type="button"
        class="ui-btn ui-btn-icon shrink-0"
        aria-label="Close replay"
        @click="emit('close')"
      >
        ✕
      </button>
    </div>
    <div v-if="!replay.still" class="flex items-center gap-3">
      <div
        class="h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-ui-line"
        role="progressbar"
        aria-label="Battle progress"
        :aria-valuenow="replay.second"
        aria-valuemin="0"
        :aria-valuemax="replay.seconds"
      >
        <div
          class="h-full rounded-full bg-ui-cyan transition-[width] duration-1000 ease-linear"
          :style="{ width: `${progress}%` }"
        />
      </div>
      <button
        v-if="replay.ended"
        type="button"
        class="ui-btn h-8 px-3 text-xs"
        @click="emit('restart')"
      >
        Replay
      </button>
      <template v-else>
        <button
          type="button"
          class="ui-btn h-8 px-3 text-xs"
          :aria-pressed="replay.speed === 2"
          :class="{ 'border-ui-cyan text-ui-cyan': replay.speed === 2 }"
          @click="emit('speed', replay.speed === 2 ? 1 : 2)"
        >
          2× speed
        </button>
        <button type="button" class="ui-btn h-8 px-3 text-xs" @click="emit('skip')">Skip</button>
      </template>
    </div>
  </section>
</template>
