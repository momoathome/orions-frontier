<script setup lang="ts" generic="T">
import type { Loader } from './loader.js';

// Loading, error with retry, or the slot with the data. Older data stays, dimmed, until the new is in.
const { loader, missing = '' } = defineProps<{
  loader: Loader<T>;
  /** Shown instead of the error when the server knows nothing at this address. */
  missing?: string;
}>();
defineSlots<{ default(props: { data: T }): unknown }>();
</script>

<template>
  <p v-if="missing && loader.state.error?.missing" class="ui-card" role="alert">{{ missing }}</p>
  <div v-else-if="loader.state.error" class="ui-card items-start" role="alert">
    <p class="ui-error">Could not load this: {{ loader.state.error.message }}</p>
    <button type="button" class="ui-btn" @click="loader.reload()">Try again</button>
  </div>
  <div
    v-else-if="loader.state.data"
    class="transition-opacity"
    :class="{ 'opacity-50': loader.state.loading }"
    :aria-busy="loader.state.loading"
  >
    <slot :data="loader.state.data" />
  </div>
  <p v-else class="ui-card text-ui-muted" role="status">Loading…</p>
</template>
