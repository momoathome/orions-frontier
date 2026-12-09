<script setup lang="ts">
/** A card of the station overview; its header opens the tab with the details. */
const { title, link } = defineProps<{ title: string; link: string }>();
const emit = defineEmits<{ open: [] }>();
defineSlots<{ default?: () => unknown }>();
</script>

<template>
  <section class="ui-card gap-2.5" :aria-label="title">
    <button
      type="button"
      class="group flex items-center justify-between gap-3 text-left"
      @click="emit('open')"
    >
      <h3 class="ui-label">{{ title }}</h3>
      <span class="text-xs text-ui-cyan group-hover:text-ui-bright">{{ link }} →</span>
    </button>
    <slot />
  </section>
</template>
