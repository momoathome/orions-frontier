<script setup lang="ts">
import { ref } from 'vue';
import SettingRow from '../../shared/ui/SettingRow.vue';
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
  <SettingRow
    label
    title="Beginner missions"
    hint="Shown in the overview. Hiding keeps your progress."
  >
    <input
      type="checkbox"
      role="switch"
      class="ui-switch"
      :checked="onboarding.state.onboarding !== null"
      :disabled="saving"
      @change="toggle"
    />
  </SettingRow>
</template>
