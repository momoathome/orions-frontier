<script setup lang="ts">
import SettingRow from '../../shared/ui/SettingRow.vue';
import VolumeSlider from '../../shared/ui/VolumeSlider.vue';
import { useAchievementStore } from './store.js';

const store = useAchievementStore();
</script>

<template>
  <SettingRow label title="Achievement sound" hint="Plays when you unlock an achievement.">
    <VolumeSlider :model-value="store.state.volume" @update:model-value="store.setVolume" />
  </SettingRow>
</template>
