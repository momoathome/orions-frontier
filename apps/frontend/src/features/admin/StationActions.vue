<script setup lang="ts">
import { computed } from 'vue';
import {
  adminStationActions,
  STATION_NAME_MAX,
  type AdminStationAction,
} from '@orions-frontier/shared';
import { apiClient } from '../../shared/api/api-client.js';
import { checkStationAction, grantOf } from './action-form.js';
import ActionOutcome from './ActionOutcome.vue';
import ActionWindow from './ActionWindow.vue';
import GrantFields from './GrantFields.vue';
import MoveTarget from './MoveTarget.vue';
import { useAction } from './use-action.js';

const { stationId, stationName } = defineProps<{ stationId: string; stationName: string }>();
/** `stale`: the page may show an old state, but the window with the failure is still open. */
const emit = defineEmits<{ changed: []; stale: [] }>();

const HINT = 'The owner finds the change in the logbook.';
const TEXTS: Record<AdminStationAction, { button: string; explains: string; done: string }> = {
  rename_station: {
    button: 'Rename station',
    explains: 'The new name appears everywhere at once, in old combat reports as well.',
    done: 'Station renamed',
  },
  move_station: {
    button: 'Move station',
    explains:
      'The station goes to another free slot with everything in it. Mining ends: the ships dock, and their load is stored as far as it fits. All other flights arrive on time at the new place.',
    done: 'Station moved',
  },
  grant: {
    button: 'Give something',
    explains:
      'Resources go to the storage of this station, ships to its Dock or Hangar. All of it has to fit, otherwise nothing is given.',
    done: 'Given',
  },
};

const action = useAction<AdminStationAction>({
  initial: () => ({ name: stationName }),
  check: (key, form) => checkStationAction(key, form, stationName),
  send: (key, { name, slotId, amounts }) =>
    apiClient.post(`/admin/stations/${stationId}/actions`, {
      action: key,
      ...{ rename_station: { name }, move_station: { slotId }, grant: { grant: grantOf(amounts) } }[
        key
      ],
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
const blocked = computed(
  () =>
    (open.value === 'move_station' && !form.slotId) ||
    (open.value === 'grant' && grantOf(form.amounts) === null)
);
const text = computed(() => open.value && TEXTS[open.value]);
</script>

<template>
  <div class="flex flex-wrap items-center gap-2">
    <button
      v-for="key in adminStationActions"
      :key="key"
      type="button"
      class="ui-btn h-8 px-3 text-xs"
      :disabled="state.sending"
      @click="start(key)"
    >
      {{ TEXTS[key].button }}
    </button>
    <ActionOutcome :outcome="state.outcome" />
    <ActionWindow
      v-if="text"
      v-model:name="form.name"
      :action="action"
      :title="`${text.button}: ${stationName}`"
      :button="text.button"
      :explains="text.explains"
      :hint="HINT"
      :name-max="open === 'rename_station' ? STATION_NAME_MAX : 0"
      :blocked="blocked"
    >
      <MoveTarget
        v-if="open === 'move_station'"
        v-model="form.slotId"
        :station-id="stationId"
        :failures="state.failures"
      />
      <GrantFields v-if="open === 'grant'" v-model="form.amounts" />
    </ActionWindow>
  </div>
</template>
