<script setup lang="ts">
import { AchievementSetting } from '../achievements/index.js';
import { AccountSetting } from '../auth/index.js';
import { BlockedPlayers } from '../messages/index.js';
import { NotificationSetting } from '../notifications/index.js';
import { OnboardingSetting } from '../onboarding/index.js';
import { ref } from 'vue';
import UiModal from '../../shared/ui/UiModal.vue';

const emit = defineEmits<{ close: [] }>();
const TABS = { game: 'Game', notifications: 'Notifications', account: 'Account' };
const tab = ref<keyof typeof TABS>('game');
</script>

<template>
  <UiModal title="Settings" @close="emit('close')">
    <!-- One height for every tab, so the centered window never jumps. -->
    <div class="flex h-[min(600px,calc(85vh-8rem))] flex-col gap-4">
      <nav class="flex shrink-0 gap-1" aria-label="Settings">
        <button
          v-for="(label, key) in TABS"
          :key="key"
          type="button"
          class="ui-tab"
          :class="{ 'ui-tab-active': tab === key }"
          :aria-pressed="tab === key"
          @click="tab = key"
        >
          {{ label }}
        </button>
      </nav>
      <div class="min-h-0 flex-1 overflow-y-auto pr-1">
        <div v-if="tab === 'game'" class="divide-y divide-ui-line">
          <OnboardingSetting />
          <AchievementSetting />
          <BlockedPlayers />
        </div>
        <NotificationSetting v-else-if="tab === 'notifications'" />
        <AccountSetting v-else />
      </div>
    </div>
  </UiModal>
</template>
