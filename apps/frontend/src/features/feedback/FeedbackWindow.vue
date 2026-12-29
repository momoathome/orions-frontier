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
  <UiModal title="Feedback" :size="state.sent ? 'sm' : 'md'" @close="emit('close')">
    <p v-if="state.sent" ref="thanks" class="outline-none" role="status" tabindex="-1">
      Thank you! Your message has arrived.
    </p>
    <form v-else id="feedback" class="flex flex-col gap-4" @submit.prevent="send()">
      <p class="text-ui-soft">
        I'm happy about feedback of any kind and read every message. Your commander name comes with
        it.
      </p>
      <label class="flex flex-col gap-1.5">
        <span class="text-ui-bright">What do you like, what is missing, what is broken?</span>
        <textarea
          v-model="state.body"
          class="ui-input h-72 resize-none py-2.5 leading-relaxed low:h-48"
          :maxlength="FEEDBACK.BODY_MAX"
          :readonly="state.sending"
        />
      </label>
      <div class="flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
        <label class="flex items-center gap-2">
          <input v-model="state.mayAskBack" type="checkbox" :disabled="state.sending" />
          You may ask me back by email
        </label>
        <span class="ui-num text-xs text-ui-dim"
          >{{ state.body.length }} / {{ FEEDBACK.BODY_MAX }}</span
        >
      </div>
    </form>

    <template #footer>
      <button v-if="state.sent" type="button" class="ui-btn ui-btn-primary" @click="emit('close')">
        Close
      </button>
      <template v-else>
        <p v-if="state.error" class="ui-error mr-auto" role="alert">{{ state.error }}</p>
        <button type="button" class="ui-btn" @click="emit('close')">Cancel</button>
        <button
          type="submit"
          form="feedback"
          class="ui-btn ui-btn-primary"
          :disabled="state.sending || !state.body.trim()"
        >
          {{ state.sending ? 'Sending…' : 'Send' }}
        </button>
      </template>
    </template>
  </UiModal>
</template>
