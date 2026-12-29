<script setup lang="ts">
const { page, hasNext, busy } = defineProps<{
  /** From 1. */
  page: number;
  hasNext: boolean;
  busy: boolean;
}>();
const emit = defineEmits<{ change: [page: number] }>();
</script>

<template>
  <nav v-if="page > 1 || hasNext" class="flex items-center gap-3" aria-label="Pages">
    <button
      type="button"
      class="ui-btn h-8 px-3 text-xs"
      :disabled="busy || page <= 1"
      @click="emit('change', page - 1)"
    >
      ‹ Previous
    </button>
    <span class="text-[13px] text-ui-muted">Page {{ page }}</span>
    <button
      type="button"
      class="ui-btn h-8 px-3 text-xs"
      :disabled="busy || !hasNext"
      @click="emit('change', page + 1)"
    >
      Next ›
    </button>
  </nav>
</template>
