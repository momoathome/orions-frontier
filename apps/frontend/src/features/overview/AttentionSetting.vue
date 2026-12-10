<script setup lang="ts">
import { HORIZONS, attentionPrefs } from './attention-prefs.js';
</script>

<template>
  <label class="flex flex-col gap-1.5 text-left">
    <span class="text-sm text-ui-bright">Coming up</span>
    <span class="text-[13px] text-ui-soft">How far ahead the overview lists upcoming events.</span>
    <select v-model.number="attentionPrefs.horizon" class="ui-input w-40">
      <option v-for="hours in HORIZONS" :key="hours" :value="hours">Next {{ hours }} h</option>
    </select>
  </label>
</template>
