<script setup lang="ts">
import { defineAsyncComponent } from 'vue';
import { useAchievementStore } from './store.js';

const emit = defineEmits<{ overview: [] }>();
// Loaded with the first unlock; most visits need none.
const Celebration = defineAsyncComponent(() => import('./Celebration.vue'));
const store = useAchievementStore();
function openOverview() {
  store.endCelebration();
  emit('overview');
}
</script>

<template>
  <Celebration
    v-if="store.state.celebration"
    :unlock="store.state.celebration.unlock"
    :others="store.state.celebration.others"
    @close="store.endCelebration()"
    @overview="openOverview"
  />
</template>
