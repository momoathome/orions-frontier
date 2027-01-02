<script setup lang="ts">
import { computed, nextTick, onUnmounted, reactive, ref, useTemplateRef, watch } from 'vue';
import { FEEDBACK } from '@orions-frontier/game-config';
import UiModal from '../../shared/ui/UiModal.vue';
import { useFeedbackStore } from './store.js';

const emit = defineEmits<{ close: [] }>();
const store = useFeedbackStore();
const { state } = store;

type View = 'write' | 'messages';
const view = ref<View>(store.unread > 0 ? 'messages' : 'write');
const VIEWS: readonly { key: View; label: string }[] = [
  { key: 'write', label: 'Write' },
  { key: 'messages', label: 'Your messages' },
];
/** Marked as new while this window is open, although the server knows they were read. */
const fresh = reactive(new Set<string>());
watch(
  [view, () => state.list],
  () => {
    if (view.value !== 'messages') return;
    for (const { id, isNew } of state.list) if (isNew) fresh.add(id);
    void store.markSeen();
  },
  { immediate: true }
);
const formatDay = (iso: string) =>
  new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
const messages = computed(() =>
  state.list.map((entry) => ({
    ...entry,
    sent: formatDay(entry.createdAt),
    answered: entry.answeredAt && formatDay(entry.answeredAt),
  }))
);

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
    <nav v-if="messages.length > 0 && !state.sent" class="mb-4 flex gap-1.5" aria-label="View">
      <button
        v-for="{ key, label } in VIEWS"
        :key="key"
        type="button"
        class="ui-tab"
        :class="{ 'ui-tab-active': view === key }"
        :aria-current="view === key ? 'true' : undefined"
        @click="view = key"
      >
        {{ label }}
        <span v-if="key === 'messages' && store.unread > 0" class="ui-num text-ui-cyan"
          >{{ store.unread }}<span class="sr-only"> new</span></span
        >
      </button>
    </nav>
    <p v-if="state.sent" ref="thanks" class="outline-none" role="status" tabindex="-1">
      Thank you! Your message has arrived. If I answer, you find it here under Feedback.
    </p>
    <div v-else-if="view === 'messages'" class="flex flex-col gap-6 select-text">
      <article v-for="entry in messages" :key="entry.id" class="flex flex-col gap-1.5">
        <time class="text-xs text-ui-muted" :datetime="entry.createdAt"
          >You wrote on {{ entry.sent }}</time
        >
        <p class="leading-relaxed whitespace-pre-wrap wrap-anywhere text-ui-soft">
          {{ entry.body }}
        </p>
        <div
          v-if="entry.answer"
          class="mt-1 flex flex-col gap-1.5 rounded-md border border-ui-line-strong bg-ui-card px-3 py-2"
        >
          <p class="text-xs text-ui-muted">
            Answer from {{ entry.answered }}
            <span v-if="fresh.has(entry.id)" class="ml-1 font-semibold text-ui-cyan">New</span>
          </p>
          <p class="leading-relaxed whitespace-pre-wrap wrap-anywhere text-ui-bright">
            {{ entry.answer }}
          </p>
        </div>
        <p v-else class="text-xs text-ui-dim">No answer yet</p>
      </article>
    </div>
    <form v-else id="feedback" class="flex flex-col gap-4" @submit.prevent="store.send()">
      <p class="text-ui-soft">
        I'm happy about feedback of any kind and read every message. Your commander name comes with
        it, and answers appear in this window.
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
      <button
        v-if="state.sent || view === 'messages'"
        type="button"
        class="ui-btn ui-btn-primary"
        @click="emit('close')"
      >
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
