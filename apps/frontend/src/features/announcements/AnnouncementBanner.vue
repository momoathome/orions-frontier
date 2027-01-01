<script setup lang="ts">
import { useAnnouncementStore } from './store.js';

/** One line from the operator above the game. */
const emit = defineEmits<{ news: [] }>();
const store = useAnnouncementStore();
</script>

<template>
  <!-- Always there, so screen readers announce what appears in it. -->
  <div role="status">
    <div
      v-if="store.banner"
      class="flex items-center gap-3 border-b border-ui-line-strong bg-ui-card py-1.5 pr-2 pl-4"
    >
      <p class="min-w-0 flex-1 text-center text-ui-bright wrap-anywhere">
        {{ store.banner.title }}
        <button
          v-if="store.banner.body"
          type="button"
          class="ml-2 cursor-pointer text-ui-cyan hover:underline"
          @click="emit('news')"
        >
          Read more
        </button>
      </p>
      <button
        type="button"
        class="ui-btn ui-btn-icon size-7"
        aria-label="Close this message"
        @click="store.close([store.banner])"
      >
        ✕
      </button>
    </div>
  </div>
</template>
