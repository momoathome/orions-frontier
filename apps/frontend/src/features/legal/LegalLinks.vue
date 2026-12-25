<script setup lang="ts">
import { computed } from 'vue';

/** From inside the game the pages open beside it. */
const { newTab } = defineProps<{ newTab?: boolean }>();
const target = computed(() => (newTab ? '_blank' : undefined));
</script>

<template>
  <nav class="flex gap-4 text-sm text-ui-muted" aria-label="Legal">
    <router-link to="/imprint" :target="target" class="transition-colors hover:text-ui-text">
      Imprint
    </router-link>
    <router-link to="/privacy" :target="target" class="transition-colors hover:text-ui-text">
      Privacy
    </router-link>
  </nav>
</template>
