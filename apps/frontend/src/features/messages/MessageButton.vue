<script setup lang="ts">
import EnvelopeIcon from './EnvelopeIcon.vue';
import { useMessagesStore } from './store.js';

const { userId, username } = defineProps<{ userId: string; username: string }>();
const messages = useMessagesStore();
</script>

<template>
  <button
    type="button"
    class="ui-touch inline-flex size-6 items-center justify-center rounded text-ui-muted align-middle hover:bg-ui-line hover:text-cyan-200"
    :aria-label="`Message ${username}`"
    :title="`Message ${username}`"
    @click.stop="messages.openView({ userId, username })"
  >
    <EnvelopeIcon class="size-4" />
  </button>
</template>
