<script setup lang="ts">
import { computed, ref } from 'vue';
import {
  ADD_BOTS_MAX,
  botProfiles,
  botStrengths,
  type AdminAddedBots,
  type AdminFreeSlot,
} from '@orions-frontier/shared';
import { apiClient } from '../../shared/api/api-client.js';
import ActionOutcome from './ActionOutcome.vue';
import ActionWindow from './ActionWindow.vue';
import { typeLabel } from './format.js';
import { useLoader } from './loader.js';
import LoadPanel from './LoadPanel.vue';
import SlotPicker from './SlotPicker.vue';
import { useAction } from './use-action.js';

const emit = defineEmits<{ added: [] }>();

const PATH = '/admin/world/bots';
/** How many the server settled, and how many were asked for. */
const result = ref({ added: 0, asked: 0 });
const action = useAction<'add'>({
  initial: () => ({}),
  check: () => ({}),
  send: async (_, { count, strength, profile, place, slotId }) => {
    const asked = place === 'slot' ? 1 : Number(count);
    const { added } = await apiClient.post<AdminAddedBots>(PATH, {
      count: asked,
      ...(strength ? { strength } : {}),
      ...(profile ? { profile } : {}),
      place: place === 'slot' ? { slotId } : place,
    });
    result.value = { added, asked };
  },
  button: () => 'Add bots',
  done: () => {
    const { added, asked } = result.value;
    return added < asked
      ? `${added} of ${asked} bots added: the limit is reached, or no more slot fits`
      : `${added} ${added === 1 ? 'bot' : 'bots'} added`;
  },
  changed: () => {
    emit('added');
  },
  stale: () => void slots.refresh(),
});
const { form, open, state, start } = action;
const slots = useLoader(
  () => open.value !== null && form.place === 'slot',
  (needed) => (needed ? apiClient.get<AdminFreeSlot[]>(`${PATH}/slots`) : Promise.resolve(null))
);
const blocked = computed(() => form.place === 'slot' && !form.slotId);
</script>

<template>
  <div class="flex flex-wrap items-center gap-3">
    <button type="button" class="ui-btn" :disabled="state.sending" @click="start('add')">
      Add bots
    </button>
    <ActionOutcome :outcome="state.outcome" />
    <ActionWindow
      v-if="open"
      v-model:name="form.name"
      :action="action"
      title="Add bots"
      button="Add bots"
      explains="A new bot has 24 h of attack protection like every newcomer and starts from zero, so it is a target from the next day on."
      :blocked="blocked"
    >
      <label class="flex flex-col gap-1.5">
        <span class="text-[13px] text-ui-soft">Place</span>
        <select v-model="form.place" class="ui-input">
          <option value="near_players">Near active players</option>
          <option value="anywhere">Anywhere on the map</option>
          <option value="slot">A chosen free slot</option>
        </select>
      </label>
      <LoadPanel v-if="form.place === 'slot'" v-slot="{ data }" :loader="slots">
        <p v-if="!data || data.length === 0" class="text-ui-orange" role="status">
          There is no free slot.
        </p>
        <div v-else class="flex flex-col gap-3">
          <SlotPicker v-model="form.slotId" :slots="data" sector-label="Sector, from the center" />
        </div>
      </LoadPanel>
      <label v-else class="flex flex-col gap-1.5">
        <span class="text-[13px] text-ui-soft">How many, at most {{ ADD_BOTS_MAX }}</span>
        <input
          v-model.number="form.count"
          type="number"
          class="ui-input"
          required
          min="1"
          :max="ADD_BOTS_MAX"
          step="1"
        />
      </label>
      <div class="grid grid-cols-2 gap-3">
        <label class="flex flex-col gap-1.5">
          <span class="text-[13px] text-ui-soft">Strength</span>
          <select v-model="form.strength" class="ui-input">
            <option value="">By the mix</option>
            <option v-for="key in botStrengths" :key="key" :value="key">
              {{ typeLabel(key) }}
            </option>
          </select>
        </label>
        <label class="flex flex-col gap-1.5">
          <span class="text-[13px] text-ui-soft">Profile</span>
          <select v-model="form.profile" class="ui-input">
            <option value="">Random</option>
            <option v-for="key in botProfiles" :key="key" :value="key">
              {{ typeLabel(key) }}
            </option>
          </select>
        </label>
      </div>
    </ActionWindow>
  </div>
</template>
