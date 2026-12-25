<script setup lang="ts">
import { computed } from 'vue';
import type { NotificationKind } from '@orions-frontier/shared';
import SettingRow from '../../shared/ui/SettingRow.vue';
import { useNotificationStore } from './store.js';

const notifications = useNotificationStore();
const state = computed(() => notifications.state);

const KINDS: { kind: NotificationKind; title: string; hint: string }[] = [
  {
    kind: 'attack',
    title: 'Incoming attack',
    hint: 'A fleet is on its way to one of your stations.',
  },
  { kind: 'battle', title: 'Battle decided', hint: 'Your attack or your defense has ended.' },
  { kind: 'research', title: 'Research complete', hint: 'The next one can start.' },
  {
    kind: 'construction',
    title: 'Construction idle',
    hint: 'A station has nothing left to build.',
  },
  { kind: 'storage', title: 'Storage full', hint: 'Miners bring home more than fits.' },
  { kind: 'message', title: 'Private message', hint: 'Shows who wrote, not what.' },
];

const PERMISSION = {
  granted: { label: 'Allowed', tone: 'text-ui-green' },
  denied: { label: 'Blocked', tone: 'text-ui-red' },
  default: { label: 'Not asked yet', tone: 'text-ui-muted' },
};
const permission = computed(() => PERMISSION[state.value.permission]);

const TEST_HINT = {
  idle: 'Sends a real notification to this browser.',
  waiting: 'On its way…',
  arrived:
    'It arrived. Nothing to see? In Windows, open Settings › System › Notifications, allow your browser and turn off “Do not disturb”.',
  refused: 'The push service did not take the message. Try again in a few minutes.',
  missing: 'It did not arrive. Turn the switch off and on, then try again.',
};

function changeVolume(event: Event) {
  if (event.target instanceof HTMLInputElement) {
    notifications.setVolume(Number(event.target.value));
  }
}

const toggle = () => (notifications.active ? notifications.turnOff() : notifications.turnOn());
</script>

<template>
  <div v-if="notifications.supported" class="flex flex-col gap-5">
    <section>
      <div class="divide-y divide-ui-line">
        <SettingRow
          label
          title="Notifications in this browser"
          hint="Tells you what happens while the game is in the background or closed. The browser has to run."
        >
          <!-- The store decides: without the browser's permission the switch goes back. -->
          <input
            type="checkbox"
            role="switch"
            class="ui-switch"
            :checked="notifications.active"
            :disabled="state.busy || state.permission === 'denied'"
            @click.prevent="toggle"
          />
        </SettingRow>
        <SettingRow
          title="Browser permission"
          :hint="
            state.permission === 'default'
              ? 'Your browser asks when you turn the switch on.'
              : undefined
          "
        >
          <span role="status" :class="permission.tone">{{ permission.label }}</span>
        </SettingRow>
      </div>
      <p v-if="state.permission === 'denied'" class="ui-error" role="alert">
        Your browser blocks notifications for this page, and the game cannot ask again. Click the
        icon left of the address, allow notifications, then turn the switch on.
      </p>
      <p v-if="state.busy && !notifications.active" class="py-3 text-ui-muted" role="status">
        Connecting to your browser's push service. The first time can take half a minute.
      </p>
      <p v-if="state.error" class="ui-error" role="alert">{{ state.error }}</p>
    </section>

    <template v-if="notifications.active">
      <section>
        <h3 class="ui-label">Tell me about</h3>
        <div class="divide-y divide-ui-line">
          <div v-for="{ kind, title, hint } in KINDS" :key="kind" class="flex items-center gap-3">
            <SettingRow label class="flex-1" :title="title" :hint="hint">
              <input
                type="checkbox"
                role="switch"
                class="ui-switch"
                :checked="!state.muted.includes(kind)"
                :disabled="state.busy"
                @change="notifications.setMuted(kind, !state.muted.includes(kind))"
              />
            </SettingRow>
            <button
              type="button"
              class="ui-btn order-first h-8 w-8 px-0"
              :aria-label="`Play the sound for ${title}`"
              title="Play sound"
              @click="notifications.preview(kind)"
            >
              <svg class="h-3 w-3" viewBox="0 0 12 12" fill="currentColor" aria-hidden="true">
                <path d="M3 1.5v9l7.5-4.5z" />
              </svg>
            </button>
          </div>
        </div>
      </section>

      <section>
        <h3 class="ui-label">Sound</h3>
        <div class="divide-y divide-ui-line">
          <SettingRow
            label
            title="Volume"
            hint="While the game is open in any tab. Without one, your system plays its own sound."
          >
            <span class="flex shrink-0 items-center gap-3">
              <input
                type="range"
                min="0"
                max="1"
                step="0.05"
                class="w-32 accent-ui-cyan"
                :value="state.volume"
                @input="changeVolume"
                @change="notifications.preview('research')"
              />
              <span class="ui-num w-9 text-right text-xs text-ui-muted">{{
                state.volume === 0 ? 'Off' : `${Math.round(state.volume * 100)}%`
              }}</span>
            </span>
          </SettingRow>
          <SettingRow title="Test">
            <template #hint>
              <span role="status">{{ TEST_HINT[state.test] }}</span>
            </template>
            <button
              type="button"
              class="ui-btn h-8 px-3 text-xs"
              :disabled="state.busy || state.test === 'waiting'"
              @click="notifications.sendTest()"
            >
              Send test
            </button>
          </SettingRow>
        </div>
      </section>
    </template>
  </div>
  <p v-else class="py-3 text-ui-soft">
    This browser cannot show notifications. Use a current Chrome, Edge or Firefox, not in a private
    window.
  </p>
</template>
