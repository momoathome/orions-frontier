<script setup lang="ts">
import { LegalLinks } from '../legal/index.js';
import Wordmark from './Wordmark.vue';

const { art = 'hangar' } = defineProps<{
  title: string;
  lead: string;
  art?: 'hangar' | 'emptyScan';
}>();

defineSlots<{ default(): unknown; switch(): unknown }>();

const arts = {
  hangar: {
    src: '/assets/pages/hangar.webp',
    alt: 'A loaded Mole mining ship floating into the station hangar, past crates full of ore',
    crop: 'object-center',
  },
  emptyScan: {
    src: '/assets/pages/empty-scan.webp',
    alt: 'A lone Voyager drone scanning empty space',
    crop: 'object-[30%_center]',
  },
};
</script>

<template>
  <div class="flex min-h-screen flex-col bg-ui-bg text-left text-ui-text">
    <header class="flex h-16 shrink-0 items-center justify-between px-6">
      <router-link to="/" class="text-[15px]"><Wordmark /></router-link>
      <slot name="switch" />
    </header>

    <div class="grid flex-1 gap-2 px-6 pb-6 md:grid-cols-2">
      <main class="flex items-center justify-center py-12 md:py-0">
        <div class="enter w-full max-w-sm">
          <h1 class="text-[32px] leading-tight font-medium tracking-[-0.01em] text-ui-bright">
            {{ title }}
          </h1>
          <p class="mt-3 text-[15px] text-ui-soft">{{ lead }}</p>
          <div class="mt-6"><slot /></div>
        </div>
      </main>

      <!-- Out of the flow: the square image fills the row but never makes the page taller. -->
      <div class="relative hidden md:block">
        <img
          :src="arts[art].src"
          :alt="arts[art].alt"
          width="1400"
          height="1400"
          class="absolute inset-0 size-full rounded-2xl border border-ui-line object-cover"
          :class="arts[art].crop"
        />
      </div>
    </div>
    <footer class="px-6 pb-6"><LegalLinks /></footer>
  </div>
</template>

<style scoped>
.enter {
  animation: enter 400ms cubic-bezier(0.22, 1, 0.36, 1) both;
}
@keyframes enter {
  from {
    opacity: 0;
    transform: translateY(8px);
  }
}
@media (prefers-reduced-motion: reduce) {
  .enter {
    animation: none;
  }
}
</style>
