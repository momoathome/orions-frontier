<script setup lang="ts">
const { title, note = '' } = defineProps<{ title: string; note?: string }>();
defineSlots<{ default(): unknown }>();
</script>

<template>
  <section class="ui-card min-w-0" :aria-label="title">
    <header>
      <h2 class="text-[15px] font-semibold text-ui-bright">{{ title }}</h2>
      <p v-if="note" class="text-[13px] text-ui-muted">{{ note }}</p>
    </header>
    <slot />
  </section>
</template>
