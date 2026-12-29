<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { MESSAGES } from '@orions-frontier/game-config';
import { apiErrorMessage } from '../../shared/api/api-client.js';
import { formatAgo } from '../../shared/lib/format.js';
import { live } from '../../shared/lib/live.js';
import LoadMoreButton from '../../shared/ui/LoadMoreButton.vue';
import UiModal from '../../shared/ui/UiModal.vue';
import { useMessagesStore } from './store.js';

const messages = useMessagesStore();
const body = ref('');
const busy = ref(false);
const error = ref<string | null>(null);
const active = computed(() => messages.state.active);
const conversation = computed(() => messages.state.conversation);
const blocked = computed(() => conversation.value?.user.blocked ?? false);

watch(
  () => active.value?.userId,
  () => {
    body.value = '';
    error.value = null;
  }
);

async function act(call: () => Promise<void>, fallback: string) {
  busy.value = true;
  error.value = null;
  try {
    await call();
  } catch (e) {
    error.value = apiErrorMessage(e, fallback);
  } finally {
    busy.value = false;
  }
}

const send = () =>
  act(async () => {
    await messages.send(body.value);
    body.value = '';
  }, 'Message could not be sent');

function toggleBlock() {
  const userId = active.value?.userId;
  if (userId)
    void act(() => messages.setBlocked(userId, !blocked.value), 'Block could not be changed');
}

const ago = (iso: string) => formatAgo(Date.parse(iso), live.now);
const conversations = computed(() => messages.state.list.conversations);
/** Enter sends, but not the one that confirms a word in an input method (Japanese, Chinese). */
function sendOnEnter(event: KeyboardEvent) {
  if (event.isComposing) return;
  event.preventDefault();
  if (body.value.trim() && !busy.value) void send();
}
const formatTime = (iso: string) => new Date(iso).toLocaleString();
</script>

<template>
  <UiModal
    title="Messages"
    size="lg"
    steady
    flush
    :dirty="body.trim() !== ''"
    @close="messages.closeView()"
  >
    <p
      v-if="conversations.length === 0 && !active"
      class="m-auto max-w-[42ch] p-5 text-center text-ui-muted"
    >
      No messages yet. Use the envelope next to a commander in the ranking or on their station.
    </p>
    <!-- In a narrow window the list and the open conversation take turns. -->
    <div v-else class="messages" :class="{ reading: active }">
      <nav class="list" aria-label="Conversations">
        <button
          v-for="c in conversations"
          :key="c.userId"
          type="button"
          class="flex w-full flex-col gap-0.5 rounded-md px-3 py-2.5 text-left hover:bg-ui-card"
          :class="{ 'bg-ui-cyan/10 hover:bg-ui-cyan/10': active?.userId === c.userId }"
          :aria-pressed="active?.userId === c.userId"
          @click="messages.selectConversation(c.userId, c.username)"
        >
          <span class="flex items-baseline justify-between gap-2">
            <span class="truncate font-semibold text-ui-bright">{{ c.username }}</span>
            <span
              v-if="c.unread > 0"
              class="ui-num rounded-full bg-[#10333c] px-1.5 py-0.5 text-xs text-ui-cyan"
              >{{ c.unread }}<span class="sr-only"> unread</span></span
            >
            <span v-else class="shrink-0 text-xs text-ui-dim">{{ ago(c.lastAt) }}</span>
          </span>
          <span class="truncate text-[13px] text-ui-muted"
            >{{ c.lastFromMe ? 'You: ' : '' }}{{ c.preview }}</span
          >
        </button>
      </nav>

      <section
        v-if="active"
        class="flex min-h-0 min-w-0 flex-col"
        :aria-label="`Conversation with ${active.username}`"
      >
        <header
          class="flex shrink-0 items-center gap-3 border-b border-ui-line px-5 py-2.5 low:py-1.5"
        >
          <button
            type="button"
            class="ui-btn back h-9 px-3"
            aria-label="Back to all conversations"
            @click="messages.state.active = null"
          >
            ←
          </button>
          <h3 class="min-w-0 flex-1 truncate text-base font-semibold text-ui-bright">
            {{ active.username }}
          </h3>
          <button
            type="button"
            class="ui-btn h-9 px-3 text-xs"
            :disabled="busy || !conversation"
            @click="toggleBlock"
          >
            {{ blocked ? 'Unblock' : 'Block' }}
          </button>
        </header>

        <!-- Newest first in a reversed column: the view starts at the latest message. -->
        <div class="flex min-h-0 flex-1 flex-col-reverse gap-2 overflow-y-auto px-5 py-4">
          <p v-if="blocked" class="text-ui-muted">
            You block {{ active.username }}. Their messages stay hidden until you unblock them.
          </p>
          <p
            v-else-if="conversation && conversation.messages.length === 0"
            class="m-auto text-ui-muted"
          >
            No messages with {{ active.username }} yet.
          </p>
          <p v-else-if="!conversation" class="ui-late m-auto text-ui-muted">Loading…</p>
          <article
            v-for="m in conversation?.messages ?? []"
            :key="m.id"
            class="max-w-[min(80%,60ch)] rounded-lg px-3 py-2"
            :class="m.fromMe ? 'self-end bg-cyan-500/10' : 'self-start bg-ui-line/60'"
          >
            <p class="whitespace-pre-line wrap-anywhere text-ui-soft">{{ m.body }}</p>
            <time class="text-[11px] text-ui-dim" :datetime="m.createdAt">{{
              formatTime(m.createdAt)
            }}</time>
          </article>
          <LoadMoreButton
            v-if="conversation?.hasMore"
            class="self-center"
            :load="messages.loadOlder"
          />
        </div>

        <form
          v-if="!blocked"
          class="flex shrink-0 flex-col gap-2 border-t border-ui-line px-5 py-3 low:py-2"
          @submit.prevent="send"
        >
          <p v-if="error" class="ui-error" role="alert">{{ error }}</p>
          <div class="flex items-end gap-3">
            <textarea
              v-model="body"
              class="ui-input h-20 min-w-0 flex-1 py-2 low:h-14"
              :aria-label="`Message to ${active.username}`"
              :placeholder="`Write to ${active.username}`"
              :maxlength="MESSAGES.BODY_MAX"
              @keydown.enter.exact="sendOnEnter"
            />
            <div class="flex flex-col items-end gap-1.5">
              <span class="ui-num text-xs text-ui-dim"
                >{{ body.length }} / {{ MESSAGES.BODY_MAX }}</span
              >
              <button type="submit" class="ui-btn ui-btn-primary" :disabled="busy || !body.trim()">
                Send
              </button>
            </div>
          </div>
        </form>
        <p v-else-if="error" class="ui-error m-3" role="alert">{{ error }}</p>
      </section>
      <p v-else class="placeholder m-auto text-ui-muted">Pick a conversation.</p>
    </div>
  </UiModal>
</template>

<style scoped>
.messages {
  flex: 1;
  min-height: 0;
  display: grid;
  grid-template: minmax(0, 1fr) / minmax(260px, 340px) minmax(0, 1fr);
}
.list {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 10px;
  overflow-y: auto;
  border-right: 1px solid var(--color-ui-line);
  background: color-mix(in srgb, var(--color-ui-card) 35%, transparent);
}
/* The rows keep their height and the list scrolls. */
.list > button {
  flex-shrink: 0;
}
.back {
  display: none;
}
@container window (max-width: 640px) {
  .messages {
    grid-template-columns: minmax(0, 1fr);
  }
  .list {
    border-right: 0;
  }
  .placeholder,
  .reading .list {
    display: none;
  }
  .back {
    display: inline-flex;
  }
}
</style>
