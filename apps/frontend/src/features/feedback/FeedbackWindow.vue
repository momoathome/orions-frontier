<script setup lang="ts">
import { nextTick, onUnmounted, useTemplateRef, watch } from 'vue';
import { FEEDBACK } from '@orions-frontier/game-config';
import UiModal from '../../shared/ui/UiModal.vue';
import { useFeedbackStore } from './store.js';

const emit = defineEmits<{ close: [] }>();
const { state, send } = useFeedbackStore();

const thanks = useTemplateRef('thanks');
watch(
  () => state.sent,
  async () => {
    // The button with the focus is gone.
    await nextTick();
    thanks.value?.focus();
  }
);
onUnmounted(() => {
  state.sent = false;
  state.error = null;
});
</script>

<template>
  <UiModal title="Feedback" @close="emit('close')">
    <div
      v-if="state.sent"
      ref="thanks"
      class="flex flex-col items-start gap-4 outline-none"
      role="status"
      tabindex="-1"
    >
      <p>Thank you! Your message has arrived.</p>
      <button type="button" class="ui-btn ui-btn-primary" @click="emit('close')">Close</button>
    </div>
    <form v-else class="flex flex-col gap-4" @submit.prevent="send()">
      <div class="flex flex-col gap-1.5">
        <label class="flex flex-col gap-1.5">
          What do you like, what is missing, what is broken?
          <textarea
            v-model="state.body"
            class="ui-input h-40 py-2"
            :maxlength="FEEDBACK.BODY_MAX"
            :readonly="state.sending"
          />
        </label>
        <span class="ui-num text-xs text-ui-dim"
          >{{ state.body.length }} / {{ FEEDBACK.BODY_MAX }}</span
        >
      </div>
      <label class="flex items-center gap-2">
        <input v-model="state.mayAskBack" type="checkbox" :disabled="state.sending" />
        You may ask me back by email
      </label>
      <p class="text-[13px] text-ui-muted">
        The operator of the game reads your message together with your player name.
      </p>
      <p v-if="state.error" class="ui-error" role="alert">{{ state.error }}</p>
      <button
        type="submit"
        class="ui-btn ui-btn-primary self-end"
        :disabled="state.sending || !state.body.trim()"
      >
        {{ state.sending ? 'Sending…' : 'Send' }}
      </button>
    </form>
  </UiModal>
</template>
