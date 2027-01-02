<script setup lang="ts">
import { computed } from 'vue';
import { botProfiles, botStrengths, type AdminBot } from '@orions-frontier/shared';
import { apiClient } from '../../shared/api/api-client.js';
import ActionOutcome from './ActionOutcome.vue';
import ActionWindow from './ActionWindow.vue';
import { typeLabel } from './format.js';
import { useAction } from './use-action.js';

const { bot, busy } = defineProps<{
  bot: Pick<AdminBot, 'id' | 'name' | 'strength' | 'profile'>;
  busy: boolean;
}>();
/** `stale`: the page may show an old state, but the window with the failure is still open. */
const emit = defineEmits<{ changed: []; stale: [] }>();

const ACTIONS = ['bot_strength', 'bot_profile', 'remove_bot'] as const;
type Action = (typeof ACTIONS)[number];
const TEXTS: Record<
  Action,
  { label: string; button: string; explains: string; hint?: string; done: string }
> = {
  bot_strength: {
    label: 'Strength',
    button: 'Change strength',
    explains:
      'The strength decides how often the bot looks in and how fast it grows. It applies from the next decision, and the bot keeps everything it has.',
    done: 'Strength changed',
  },
  bot_profile: {
    label: 'Profile',
    button: 'Change profile',
    explains:
      'The profile decides what the bot prefers. It applies from the next decision, and what the bot has learned about its goals starts again.',
    done: 'Profile changed',
  },
  remove_bot: {
    label: 'Remove',
    button: 'Remove bot',
    explains:
      'All its stations disappear and free their slots, and fleets of others there fly home. This cannot be undone.',
    hint: 'New bots go on arriving. To prevent that, lengthen the interval or switch arrivals off.',
    done: 'Bot removed',
  },
};
const CHOICES = {
  bot_strength: botStrengths.map((key) => ({ key, label: typeLabel(key) })),
  bot_profile: botProfiles.map((key) => ({ key, label: typeLabel(key) })),
};

const action = useAction<Action>({
  initial: () => ({ strength: bot.strength, profile: bot.profile }),
  check: () => ({}),
  send: (key, { strength, profile }) =>
    apiClient.post(`/admin/world/bots/${bot.id}/actions`, {
      action: key,
      ...{ bot_strength: { strength }, bot_profile: { profile }, remove_bot: {} }[key],
    }),
  button: (key) => TEXTS[key].button,
  done: (key) => TEXTS[key].done,
  changed: () => {
    emit('changed');
  },
  stale: () => {
    emit('stale');
  },
});
const { form, open, state, start } = action;
const text = computed(() => open.value && TEXTS[open.value]);
const unchanged = computed(
  () =>
    (open.value === 'bot_strength' && form.strength === bot.strength) ||
    (open.value === 'bot_profile' && form.profile === bot.profile)
);
</script>

<template>
  <div class="mt-1 flex flex-wrap items-center gap-1 font-normal">
    <button
      v-for="key in ACTIONS"
      :key="key"
      type="button"
      class="ui-btn h-7 px-2 text-xs"
      :aria-label="`${TEXTS[key].button}: ${bot.name}`"
      :disabled="state.sending || busy"
      @click="start(key)"
    >
      {{ TEXTS[key].label }}
    </button>
    <ActionOutcome :outcome="state.outcome" />
    <ActionWindow
      v-if="text"
      v-model:name="form.name"
      :action="action"
      :title="`${text.button}: ${bot.name}`"
      :button="text.button"
      :explains="text.explains"
      :hint="text.hint"
      :danger="open === 'remove_bot'"
      :blocked="unchanged"
    >
      <label v-if="open === 'bot_strength'" class="flex flex-col gap-1.5">
        <span class="text-[13px] text-ui-soft">Strength</span>
        <select v-model="form.strength" class="ui-input">
          <option v-for="option in CHOICES.bot_strength" :key="option.key" :value="option.key">
            {{ option.label }}
          </option>
        </select>
      </label>
      <label v-if="open === 'bot_profile'" class="flex flex-col gap-1.5">
        <span class="text-[13px] text-ui-soft">Profile</span>
        <select v-model="form.profile" class="ui-input">
          <option v-for="option in CHOICES.bot_profile" :key="option.key" :value="option.key">
            {{ option.label }}
          </option>
        </select>
      </label>
    </ActionWindow>
  </div>
</template>
