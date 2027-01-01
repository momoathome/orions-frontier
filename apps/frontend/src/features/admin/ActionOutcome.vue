<script setup lang="ts">
import { nextTick, useTemplateRef, watch } from 'vue';

/** How the last action ended; takes the focus, because the button that started it may be gone. */
const { outcome } = defineProps<{ outcome: { text: string; failed: boolean } | null }>();
const line = useTemplateRef('line');
watch(
  () => outcome,
  async (now) => {
    await nextTick();
    if (now) line.value?.focus();
  }
);
</script>

<template>
  <span
    ref="line"
    role="status"
    tabindex="-1"
    class="text-[13px] outline-none"
    :class="outcome?.failed ? 'text-ui-red' : 'text-ui-green'"
    >{{ outcome?.text }}</span
  >
</template>
