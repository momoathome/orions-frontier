<script setup lang="ts">
import { useMessagesStore } from './store.js';

const messages = useMessagesStore();
void messages.refreshBlocks();
</script>

<template>
  <section class="flex flex-col gap-2">
    <h4 class="ui-label">Blocked players</h4>
    <p v-if="messages.state.blocks.length === 0" class="text-sm text-ui-muted">
      Nobody. Block a player from your conversation with them.
    </p>
    <div
      v-for="b in messages.state.blocks"
      :key="b.userId"
      class="flex items-center justify-between gap-2 text-sm"
    >
      <span class="text-ui-text">{{ b.username }}</span>
      <button
        type="button"
        class="ui-btn h-7 px-2 text-xs"
        @click="messages.setBlocked(b.userId, false)"
      >
        Unblock
      </button>
    </div>
  </section>
</template>
