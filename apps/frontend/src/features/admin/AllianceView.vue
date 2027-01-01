<script setup lang="ts">
import { computed, shallowRef } from 'vue';
import { ALLIANCE } from '@orions-frontier/game-config';
import {
  USERNAME_MAX,
  type AdminAlliance,
  type AdminAllianceAction,
  type AllianceMember,
} from '@orions-frontier/shared';
import { apiClient } from '../../shared/api/api-client.js';
import { checkAllianceAction } from './action-form.js';
import ActionLog from './ActionLog.vue';
import ActionOutcome from './ActionOutcome.vue';
import ActionWindow from './ActionWindow.vue';
import AdminBlock from './AdminBlock.vue';
import { formatDateTime } from './format.js';
import { useLoader } from './loader.js';
import LoadPanel from './LoadPanel.vue';
import { playerPath } from './players-query.js';
import { useAction } from './use-action.js';

const { id } = defineProps<{ id: string }>();

const alliance = useLoader(
  () => id,
  (allianceId) => apiClient.get<AdminAlliance>(`/admin/alliances/${allianceId}`)
);
const profile = computed(() => alliance.state.data?.profile);
const members = computed(() =>
  (profile.value?.members ?? []).map((member) => ({
    ...member,
    to: playerPath(member.userId),
    joined: formatDateTime(member.joinedAt),
  }))
);

/** Whom the open window removes. */
const target = shallowRef<AllianceMember | null>(null);
const removal = computed(() => {
  const gone = target.value;
  if (!gone) return '';
  // Listed founder first, then officers, each by time of joining: the first one left follows.
  const successor = members.value.find((member) => member.userId !== gone.userId);
  if (!successor) {
    return `${gone.username} is the last member, so the alliance ends, with its board and its relations.`;
  }
  return gone.role === 'founder'
    ? `${gone.username} is the founder. ${successor.username} becomes the new one.`
    : `${gone.username} leaves the alliance at once and can join another one after 24 hours.`;
});

const TEXTS: Record<
  AdminAllianceAction,
  { button: string; hint: string; done: string; nameMax: number; nameLabel?: string }
> = {
  rename_alliance: {
    button: 'Rename alliance',
    hint: 'Every member finds the change in the logbook.',
    done: 'Alliance renamed',
    nameMax: ALLIANCE.NAME_MAX,
  },
  add_member: {
    button: 'Add player',
    hint: 'The player finds it in the logbook.',
    done: 'Player added',
    nameMax: USERNAME_MAX,
    nameLabel: 'Name of the player',
  },
  remove_member: {
    button: 'Remove player',
    hint: 'The player finds it in the logbook.',
    done: 'Player removed',
    nameMax: 0,
  },
};
const explains = computed(
  () =>
    ({
      rename_alliance:
        'Name and tag appear everywhere at once. Old logbook entries keep the old ones.',
      add_member:
        'The player joins as a member, also within 24 hours after leaving an alliance and when this one is full. Open applications and invitations of the player are deleted.',
      remove_member: removal.value,
    }) satisfies Record<AdminAllianceAction, string>
);

const action = useAction<AdminAllianceAction>({
  initial: (key) =>
    key === 'rename_alliance'
      ? { name: profile.value?.name ?? '', tag: profile.value?.tag ?? '' }
      : {},
  check: (key, form) => checkAllianceAction(key, form, profile.value ?? { name: '', tag: '' }),
  send: (key, { name, tag }) =>
    apiClient.post(`/admin/alliances/${id}/actions`, {
      action: key,
      ...(key === 'rename_alliance' && { name, tag }),
      ...(key === 'add_member' && { username: name }),
      ...(key === 'remove_member' && { userId: target.value?.userId }),
    }),
  button: (key) => TEXTS[key].button,
  done: (key) => TEXTS[key].done,
  changed: () => void alliance.reload(),
  stale: () => void alliance.refresh(),
});
const { form, open, state, start } = action;
const text = computed(() => open.value && TEXTS[open.value]);
function startRemoval(member: AllianceMember) {
  target.value = member;
  start('remove_member');
}
</script>

<template>
  <router-link
    to="/admin/alliances"
    class="self-start text-[13px] text-ui-muted hover:text-ui-text"
  >
    ← All alliances
  </router-link>
  <LoadPanel
    v-slot="{ data }"
    :loader="alliance"
    missing="There is no such alliance. It ends with its last member."
  >
    <div class="flex flex-col gap-4">
      <header class="ui-card">
        <h1 class="text-xl font-semibold text-ui-bright wrap-anywhere">
          [{{ data.profile.tag }}] {{ data.profile.name }}
        </h1>
        <p class="text-[13px] text-ui-muted">
          Founded {{ formatDateTime(data.profile.createdAt) }}
        </p>
        <div class="flex flex-wrap items-center gap-2">
          <button
            v-for="key in ['rename_alliance', 'add_member'] as const"
            :key="key"
            type="button"
            class="ui-btn h-8 px-3 text-xs"
            :disabled="state.sending"
            @click="start(key)"
          >
            {{ TEXTS[key].button }}
          </button>
          <ActionOutcome :outcome="state.outcome" />
        </div>
      </header>
      <AdminBlock :title="`Members (${members.length})`">
        <table class="w-full border-collapse text-left text-[13px]">
          <thead class="text-xs text-ui-muted">
            <tr>
              <th class="pb-1 pr-6 font-normal" scope="col">Player</th>
              <th class="pb-1 pr-6 font-normal" scope="col">Rank</th>
              <th class="pb-1 pr-6 font-normal" scope="col">Joined</th>
              <th class="pb-1 font-normal" scope="col">Actions</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="member in members" :key="member.userId" class="border-t border-ui-line">
              <th class="py-1.5 pr-6 font-normal wrap-anywhere" scope="row">
                <router-link :to="member.to" class="text-ui-cyan hover:underline">{{
                  member.username
                }}</router-link>
              </th>
              <td class="py-1.5 pr-6">{{ member.role }}</td>
              <td class="whitespace-nowrap py-1.5 pr-6 text-ui-soft">{{ member.joined }}</td>
              <td class="py-1.5">
                <button
                  type="button"
                  class="ui-btn h-8 px-3 text-xs"
                  :disabled="state.sending"
                  :aria-label="`Remove ${member.username}`"
                  @click="startRemoval(member)"
                >
                  Remove
                </button>
              </td>
            </tr>
          </tbody>
        </table>
      </AdminBlock>
      <AdminBlock title="Actions">
        <ActionLog :actions="data.actions" of="alliance" />
      </AdminBlock>
    </div>
  </LoadPanel>
  <ActionWindow
    v-if="open && text"
    v-model:name="form.name"
    :action="action"
    :title="open === 'remove_member' ? `${text.button}: ${target?.username}` : text.button"
    :button="text.button"
    :explains="explains[open]"
    :hint="text.hint"
    :danger="open === 'remove_member'"
    :name-max="text.nameMax"
    :name-label="text.nameLabel"
  >
    <label v-if="open === 'rename_alliance'" class="flex flex-col gap-1.5">
      <span class="text-[13px] text-ui-soft">New tag</span>
      <input
        v-model="form.tag"
        type="text"
        class="ui-input"
        required
        maxlength="5"
        autocomplete="off"
        :aria-invalid="state.fieldErrors.tag !== undefined"
        aria-describedby="action-tag-error"
        @input="action.clearError('tag')"
      />
      <span id="action-tag-error" class="text-[13px] text-ui-red empty:hidden" role="alert">{{
        state.fieldErrors.tag
      }}</span>
    </label>
  </ActionWindow>
</template>
