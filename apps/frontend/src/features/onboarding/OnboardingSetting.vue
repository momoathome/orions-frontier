<script setup lang="ts">
import { ref } from 'vue';
import { useOnboardingStore } from './store.js';

const onboarding = useOnboardingStore();
const saving = ref(false);

async function toggle(event: Event) {
  if (!(event.target instanceof HTMLInputElement)) return;
  saving.value = true;
  try {
    await (event.target.checked ? onboarding.show() : onboarding.hide());
  } finally {
    saving.value = false;
  }
}
</script>

<template>
  <label class="flex items-start gap-3 text-left">
    <input
      type="checkbox"
      class="mt-1"
      :checked="onboarding.state.onboarding !== null"
      :disabled="saving"
      @change="toggle"
    />
    <span class="flex flex-col gap-0.5">
      <span class="text-sm text-ui-bright">Beginner missions</span>
      <span class="text-[13px] text-ui-soft">
        The briefing card in the overview. Claimed missions stay claimed when you hide it.
      </span>
    </span>
  </label>
</template>
