<script setup lang="ts">
import SettingRow from '../../shared/ui/SettingRow.vue';
import { useMessagesStore } from './store.js';

const messages = useMessagesStore();
void messages.refreshBlocks();
</script>

<template>
  <div>
    <SettingRow title="Blocked players" hint="Block someone from your conversation with them.">
      <span class="text-ui-muted">{{ messages.state.blocks.length || 'None' }}</span>
    </SettingRow>
    <ul v-if="messages.state.blocks.length > 0" class="flex flex-col gap-2 pb-3">
      <li
        v-for="b in messages.state.blocks"
        :key="b.userId"
        class="flex items-center justify-between gap-2"
      >
        <span>{{ b.username }}</span>
        <button
          type="button"
          class="ui-btn h-8 px-3 text-xs"
          @click="messages.setBlocked(b.userId, false)"
        >
          Unblock
        </button>
      </li>
    </ul>
  </div>
</template>
