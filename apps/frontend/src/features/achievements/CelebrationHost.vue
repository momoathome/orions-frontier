<script setup lang="ts">
import { defineAsyncComponent } from 'vue';
import { useAchievementStore } from './store.js';

const emit = defineEmits<{ overview: [] }>();
// Loaded with the first unlock; most visits need none.
const Celebration = defineAsyncComponent(() => import('./Celebration.vue'));
const store = useAchievementStore();
function openOverview() {
  store.skipAll();
  emit('overview');
}
</script>

<template>
  <Celebration
    v-if="store.state.celebration"
    :key="`${store.state.celebration.unlock.key}:${store.state.celebration.unlock.tier}`"
    :unlock="store.state.celebration.unlock"
    :others="store.state.celebration.others"
    :position="store.state.celebration.position"
    @close="store.advance()"
    @skip-all="store.skipAll()"
    @overview="openOverview"
  />
</template>
