<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { MESSAGES } from '@orions-frontier/game-config';
import { apiErrorMessage } from '../../shared/api/api-client.js';
import { formatAgo } from '../../shared/lib/format.js';
import { live } from '../../shared/lib/live.js';
import LoadMoreButton from '../../shared/ui/LoadMoreButton.vue';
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
const formatTime = (iso: string) => new Date(iso).toLocaleString();
</script>

<template>
  <div class="flex h-[70vh] min-h-0 gap-4 max-sm:flex-col">
    <!-- On phones the list and the open conversation take turns. -->
    <nav
      class="flex w-64 shrink-0 flex-col overflow-y-auto border-r border-ui-line pr-3 max-sm:w-full max-sm:border-r-0 max-sm:pr-0"
      :class="active ? 'max-sm:hidden' : ''"
      aria-label="Conversations"
    >
      <p v-if="messages.state.list.conversations.length === 0" class="text-sm text-ui-muted">
        No messages yet. Use the envelope next to a commander in the ranking or on their station.
      </p>
      <button
        v-for="c in messages.state.list.conversations"
        :key="c.userId"
        type="button"
        class="flex flex-col gap-0.5 rounded px-2 py-2 text-left hover:bg-ui-line/60"
        :class="active?.userId === c.userId ? 'bg-ui-line' : ''"
        @click="messages.selectConversation(c.userId, c.username)"
      >
        <span class="flex items-baseline justify-between gap-2">
          <span class="truncate text-ui-bright">{{ c.username }}</span>
          <span
            v-if="c.unread > 0"
            class="ui-num rounded-full bg-[#10333c] px-1.5 py-0.5 text-xs text-ui-cyan"
            >{{ c.unread }}<span class="sr-only"> unread</span></span
          >
          <span v-else class="shrink-0 text-xs text-ui-dim">{{ ago(c.lastAt) }}</span>
        </span>
        <span class="truncate text-xs text-ui-muted"
          >{{ c.lastFromMe ? 'You: ' : '' }}{{ c.preview }}</span
        >
      </button>
    </nav>

    <section
      v-if="active"
      class="flex min-h-0 min-w-0 flex-1 flex-col gap-3"
      :aria-label="`Conversation with ${active.username}`"
    >
      <header class="flex items-center justify-between gap-2 border-b border-ui-line pb-2">
        <div class="flex min-w-0 items-center gap-2">
          <button
            type="button"
            class="ui-btn h-7 px-2 text-xs sm:hidden"
            @click="messages.state.active = null"
          >
            Back
          </button>
          <span class="truncate text-ui-bright">{{ active.username }}</span>
        </div>
        <button
          v-if="conversation"
          type="button"
          class="ui-btn h-7 px-2 text-xs"
          :disabled="busy"
          @click="toggleBlock"
        >
          {{ blocked ? 'Unblock' : 'Block' }}
        </button>
      </header>

      <!-- Newest first in a reversed column: the view starts at the latest message. -->
      <div class="flex min-h-0 flex-1 flex-col-reverse gap-2 overflow-y-auto pr-1">
        <p v-if="blocked" class="text-sm text-ui-muted">
          You block {{ active.username }}. Their messages stay hidden until you unblock them.
        </p>
        <p
          v-else-if="conversation && conversation.messages.length === 0"
          class="text-sm text-ui-muted"
        >
          No messages with {{ active.username }} yet.
        </p>
        <p v-else-if="!conversation" class="text-sm text-ui-muted">Loading…</p>
        <article
          v-for="m in conversation?.messages ?? []"
          :key="m.id"
          class="max-w-[80%] rounded-lg px-3 py-2"
          :class="m.fromMe ? 'self-end bg-cyan-500/10' : 'self-start bg-ui-line/60'"
        >
          <p class="whitespace-pre-line break-words text-ui-soft">{{ m.body }}</p>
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

      <p v-if="error" class="ui-error" role="alert">{{ error }}</p>
      <form v-if="!blocked" class="flex flex-col gap-2" @submit.prevent="send">
        <textarea
          v-model="body"
          class="ui-input h-20 py-2"
          :aria-label="`Message to ${active.username}`"
          :placeholder="`Write to ${active.username}`"
          :maxlength="MESSAGES.BODY_MAX"
          @keydown.enter.exact.prevent="body.trim() && !busy && send()"
        />
        <div class="flex items-center justify-between gap-2 text-xs text-ui-dim">
          <span class="ui-num">{{ body.length }} / {{ MESSAGES.BODY_MAX }}</span>
          <button type="submit" class="ui-btn h-8 px-3 text-xs" :disabled="busy || !body.trim()">
            Send
          </button>
        </div>
      </form>
    </section>
    <p v-else class="flex-1 self-center text-center text-sm text-ui-muted max-sm:hidden">
      Pick a conversation.
    </p>
  </div>
</template>
