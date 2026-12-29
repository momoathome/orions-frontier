<script setup lang="ts">
import { computed } from 'vue';

const { name, x, y } = defineProps<{ name: string; x: number; y: number }>();
const to = computed(() => ({ path: '/map', query: { x, y } }));
</script>

<template>
  <router-link :to="to" class="text-ui-cyan hover:underline" title="Show on the map">{{
    name
  }}</router-link>
</template>
