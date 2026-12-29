<script setup lang="ts">
import { AchievementSetting } from '../achievements/index.js';
import { AccountSetting } from '../auth/index.js';
import { BlockedPlayers } from '../messages/index.js';
import { NotificationSetting } from '../notifications/index.js';
import { OnboardingSetting } from '../onboarding/index.js';
import { ref } from 'vue';
import UiModal from '../../shared/ui/UiModal.vue';

const emit = defineEmits<{ close: [] }>();
const AREAS = {
  game: { label: 'Game', hint: 'Missions, sounds, blocked players' },
  notifications: { label: 'Notifications', hint: 'What reaches you, and how loud' },
  account: { label: 'Account', hint: 'Password, API tokens' },
};
const area = ref<keyof typeof AREAS>('game');
</script>

<template>
  <UiModal title="Settings" size="md" steady flush @close="emit('close')">
    <div class="settings">
      <nav aria-label="Settings">
        <button
          v-for="({ label, hint }, key) in AREAS"
          :key="key"
          type="button"
          class="area"
          :class="{ active: area === key }"
          :aria-pressed="area === key"
          @click="area = key"
        >
          <span class="font-semibold">{{ label }}</span>
          <span class="area-hint">{{ hint }}</span>
        </button>
      </nav>
      <section
        :key="area"
        class="min-h-0 overflow-y-auto px-6 py-3 low:py-1.5"
        :aria-label="AREAS[area].label"
      >
        <div v-if="area === 'game'" class="divide-y divide-ui-line">
          <OnboardingSetting />
          <AchievementSetting />
          <BlockedPlayers />
        </div>
        <NotificationSetting v-else-if="area === 'notifications'" />
        <AccountSetting v-else />
      </section>
    </div>
  </UiModal>
</template>

<style scoped>
.settings {
  flex: 1;
  min-height: 0;
  display: grid;
  grid-template: minmax(0, 1fr) / 240px minmax(0, 1fr);
}
nav {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 12px;
  border-right: 1px solid var(--color-ui-line);
  background: color-mix(in srgb, var(--color-ui-card) 35%, transparent);
}
.area {
  display: flex;
  flex-direction: column;
  border: 1px solid transparent;
  border-radius: 6px;
  padding: 8px 12px;
  text-align: left;
  color: var(--color-ui-soft);
}
.area:hover {
  background: var(--color-ui-card);
  color: var(--color-ui-bright);
}
.area.active {
  border-color: #2b8a99;
  background: #10333c;
  color: #9ae8f2;
}
.area-hint {
  font-size: 12px;
  color: var(--color-ui-muted);
}
/* The areas become tabs above their content. */
@container window (max-width: 640px) {
  .settings {
    grid-template: auto minmax(0, 1fr) / minmax(0, 1fr);
  }
  nav {
    flex-direction: row;
    border-right: 0;
    border-bottom: 1px solid var(--color-ui-line);
  }
  .area-hint {
    display: none;
  }
}
</style>
