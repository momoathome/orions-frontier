<script setup lang="ts">
import { computed, shallowRef } from 'vue';
import { useRouter } from 'vue-router';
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

/** Whom the open window removes or makes the founder. */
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
  set_description: {
    button: 'Change description',
    hint: 'Every member finds the change in the logbook, without the old text.',
    done: 'Description changed',
    nameMax: 0,
  },
  set_founder: {
    button: 'Make founder',
    hint: 'Both players find it in the logbook.',
    done: 'Founder changed',
    nameMax: 0,
  },
  disband_alliance: {
    button: 'Disband alliance',
    hint: 'Every member finds it in the logbook. This cannot be undone.',
    done: 'Alliance disbanded',
    nameMax: 0,
  },
};
const founder = computed(
  () => members.value.find((member) => member.role === 'founder')?.username ?? 'The founder'
);
const explains = computed(
  () =>
    ({
      rename_alliance:
        'Name and tag appear everywhere at once. Old logbook entries keep the old ones.',
      add_member:
        'The player joins as a member, also within 24 hours after leaving an alliance and when this one is full. Open applications and invitations of the player are deleted.',
      remove_member: removal.value,
      set_description: 'The description is public. Leave the field empty to remove it.',
      set_founder: `${target.value?.username} becomes the founder, and ${founder.value} stays as an officer.`,
      disband_alliance:
        'The alliance ends at once for all its members, with its board, its requests and its relations. Everybody can join another one right away.',
    }) satisfies Record<AdminAllianceAction, string>
);

const router = useRouter();
/** Then there is nothing left to show here. */
let disbanded = false;
const DANGEROUS: readonly AdminAllianceAction[] = ['remove_member', 'disband_alliance'];

const action = useAction<AdminAllianceAction>({
  initial: (key) => ({
    ...(key === 'rename_alliance' && {
      name: profile.value?.name ?? '',
      tag: profile.value?.tag ?? '',
    }),
    ...(key === 'set_description' && { body: profile.value?.description ?? '' }),
  }),
  check: (key, form) =>
    checkAllianceAction(key, form, profile.value ?? { name: '', tag: '', description: '' }),
  send: async (key, { name, tag, body }) => {
    await apiClient.post(`/admin/alliances/${id}/actions`, {
      action: key,
      ...(key === 'rename_alliance' && { name, tag }),
      ...(key === 'add_member' && { username: name }),
      ...(key === 'set_description' && { description: body }),
      ...((key === 'remove_member' || key === 'set_founder') && { userId: target.value?.userId }),
    });
    disbanded = key === 'disband_alliance';
  },
  button: (key) => TEXTS[key].button,
  done: (key) => TEXTS[key].done,
  changed: () => void (disbanded ? router.push('/admin/alliances') : alliance.reload()),
  stale: () => void alliance.refresh(),
});
const { form, open, state, start } = action;
const text = computed(() => open.value && TEXTS[open.value]);
function startFor(key: 'remove_member' | 'set_founder', member: AllianceMember) {
  target.value = member;
  start(key);
}
const title = computed(() => {
  const about = open.value === 'remove_member' || open.value === 'set_founder';
  return text.value ? text.value.button + (about ? `: ${target.value?.username}` : '') : '';
});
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
    missing="There is no such alliance. It may have ended."
  >
    <div class="flex flex-col gap-4">
      <header class="ui-card">
        <h1 class="text-xl font-semibold text-ui-bright wrap-anywhere">
          [{{ data.profile.tag }}] {{ data.profile.name }}
        </h1>
        <p class="text-[13px] text-ui-muted">
          Founded {{ formatDateTime(data.profile.createdAt) }}
        </p>
        <p v-if="data.profile.description" class="max-w-[90ch] whitespace-pre-wrap wrap-anywhere">
          {{ data.profile.description }}
        </p>
        <div class="flex flex-wrap items-center gap-2">
          <button
            v-for="key in [
              'rename_alliance',
              'set_description',
              'add_member',
              'disband_alliance',
            ] as const"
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
              <td class="flex gap-2 py-1.5">
                <button
                  type="button"
                  class="ui-btn h-8 px-3 text-xs"
                  :disabled="state.sending"
                  :aria-label="`Remove ${member.username}`"
                  @click="startFor('remove_member', member)"
                >
                  Remove
                </button>
                <button
                  v-if="member.role !== 'founder'"
                  type="button"
                  class="ui-btn h-8 px-3 text-xs"
                  :disabled="state.sending"
                  :aria-label="`Make ${member.username} the founder`"
                  @click="startFor('set_founder', member)"
                >
                  Make founder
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
    :title="title"
    :button="text.button"
    :explains="explains[open]"
    :hint="text.hint"
    :danger="DANGEROUS.includes(open)"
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
    <label v-if="open === 'set_description'" class="flex flex-col gap-1.5">
      <span class="text-[13px] text-ui-soft">Description</span>
      <textarea
        v-model="form.body"
        class="ui-input h-48 resize-none py-2.5"
        :maxlength="ALLIANCE.DESCRIPTION_MAX"
        :aria-invalid="state.fieldErrors.body !== undefined"
        aria-describedby="action-body-error"
        @input="action.clearError('body')"
      />
      <span id="action-body-error" class="text-[13px] text-ui-red empty:hidden" role="alert">{{
        state.fieldErrors.body
      }}</span>
    </label>
  </ActionWindow>
</template>
