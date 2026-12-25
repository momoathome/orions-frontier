<script setup lang="ts">
import { ref } from 'vue';
import { useNotificationStore } from './store.js';

/** Set once the player has something to miss; before that the offer only disturbs. */
const { relevant } = defineProps<{ relevant: boolean }>();
const DISMISSED_KEY = 'notification_hint_dismissed';

const notifications = useNotificationStore();
const dismissed = ref(localStorage.getItem(DISMISSED_KEY) === '1');
function dismiss() {
  dismissed.value = true;
  localStorage.setItem(DISMISSED_KEY, '1');
}
async function turnOn() {
  await notifications.turnOn();
  // Refused or failed: the settings explain why, asking here again would nag.
  dismiss();
}
</script>

<template>
  <section
    v-if="
      relevant &&
      !dismissed &&
      notifications.supported &&
      !notifications.state.wanted &&
      notifications.state.permission !== 'denied'
    "
    class="ui-card"
    aria-label="Notifications"
  >
    <h2 class="font-semibold text-ui-bright">Hear about attacks in other tabs</h2>
    <p class="text-[13px] text-ui-soft">
      Get a notification with sound when an attack is coming or research is done. You choose what in
      the settings.
    </p>
    <div class="flex gap-2">
      <button
        type="button"
        class="ui-btn ui-btn-primary h-8 flex-1 px-3 text-xs"
        :disabled="notifications.state.busy"
        @click="turnOn"
      >
        Turn on
      </button>
      <button type="button" class="ui-btn h-8 flex-1 px-3 text-xs" @click="dismiss">Not now</button>
    </div>
  </section>
</template>
