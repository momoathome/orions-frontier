<script setup lang="ts">
/** One line in the settings: what it is on the left, its control on the right. */
defineProps<{
  title: string;
  hint?: string;
  /** Makes the whole line toggle its input. */ label?: boolean;
}>();
defineSlots<{ default?(): unknown }>();
</script>

<template>
  <component :is="label ? 'label' : 'div'" class="flex items-center justify-between gap-6 py-3">
    <span class="flex min-w-0 flex-col gap-0.5">
      <span class="text-ui-bright">{{ title }}</span>
      <span v-if="hint" class="text-[13px] wrap-anywhere text-ui-muted">{{ hint }}</span>
    </span>
    <slot />
  </component>
</template>
