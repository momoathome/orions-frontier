<script setup lang="ts">
import { computed, ref } from 'vue';
import { canAllianceAction } from '@orions-frontier/game-config';
import type { AllianceMember, AllianceProfile, MyAlliance } from '@orions-frontier/shared';
import { apiClient, apiErrorMessage } from '../../shared/api/api-client.js';
import { useAuthStore } from '../auth/index.js';
import AllianceAttacks from './AllianceAttacks.vue';
import AllianceBoard from './AllianceBoard.vue';
import AllianceDiplomacy from './AllianceDiplomacy.vue';
import AllianceSituation from './AllianceSituation.vue';
import { useAllianceStore } from './store.js';

defineEmits<{ support: [station: { x: number; y: number }] }>();

const store = useAllianceStore();
const auth = useAuthStore();
void store.refreshAlliance();
void store.refreshList();

const mine = computed(() => store.state.mine);
const alliance = computed(() => mine.value?.alliance ?? null);
const role = computed(() => mine.value?.role ?? null);
const myId = computed(() => auth.user?.id);
const can = (action: Parameters<typeof canAllianceAction>[1], target?: AllianceMember['role']) =>
  role.value !== null && canAllianceAction(role.value, action, target);

const invitations = computed(
  () => mine.value?.requests.filter((r) => r.kind === 'invitation' && r.userId === myId.value) ?? []
);
const myApplications = computed(
  () =>
    mine.value?.requests.filter((r) => r.kind === 'application' && r.userId === myId.value) ?? []
);
const allianceRequests = computed(
  () => mine.value?.requests.filter((r) => r.allianceId === alliance.value?.id) ?? []
);

const error = ref<string | null>(null);
const busy = ref(false);
async function run(call: () => Promise<unknown>) {
  busy.value = true;
  error.value = null;
  try {
    await call();
  } catch (e) {
    error.value = apiErrorMessage(e, 'Action failed');
  } finally {
    busy.value = false;
  }
}
const act = (call: () => Promise<MyAlliance>) => run(() => store.act(call));

const found = ref({ tag: '', name: '' });
const invite = ref('');
const editing = ref<{ tag: string; name: string; description: string } | null>(null);

const foundAlliance = async () => {
  await act(() => apiClient.post<MyAlliance>('/alliances', found.value));
  await store.refreshList();
};
const apply = (id: string) =>
  act(() => apiClient.post<MyAlliance>(`/alliances/${id}/applications`, { message: '' }));
const accept = (id: string) =>
  act(() => apiClient.post<MyAlliance>(`/alliance-requests/${id}/accept`));
const dismiss = (id: string) => act(() => apiClient.delete<MyAlliance>(`/alliance-requests/${id}`));
const remove = (allianceId: string, userId: string) =>
  act(() => apiClient.delete<MyAlliance>(`/alliances/${allianceId}/members/${userId}`));
const disband = (allianceId: string) =>
  act(() => apiClient.delete<MyAlliance>(`/alliances/${allianceId}`));
const sendInvite = (allianceId: string) =>
  act(() =>
    apiClient.post<MyAlliance>(`/alliances/${allianceId}/invitations`, {
      username: invite.value,
      message: '',
    })
  ).then(() => {
    if (!error.value) invite.value = '';
  });
// Rank changes answer with the profile; the own rank may change too, so reload the whole state.
const setRole = async (allianceId: string, userId: string, next: AllianceMember['role']) => {
  await run(() =>
    apiClient.patch<AllianceProfile>(`/alliances/${allianceId}/members/${userId}`, { role: next })
  );
  await store.refreshAlliance();
};
const saveProfile = (allianceId: string) =>
  run(async () => {
    if (!editing.value) return;
    store.setProfile(
      await apiClient.patch<AllianceProfile>(`/alliances/${allianceId}`, editing.value)
    );
    editing.value = null;
  });

const canFound = computed(() => found.value.tag.trim() !== '' && found.value.name.trim() !== '');
const blocked = computed(() => Boolean(mine.value?.joinBlockedUntil));
const blockedUntil = computed(() =>
  mine.value?.joinBlockedUntil ? new Date(mine.value.joinBlockedUntil).toLocaleString() : ''
);
const applicationTo = (allianceId: string) =>
  myApplications.value.find((r) => r.allianceId === allianceId);
const withdrawFrom = (allianceId: string) => {
  const request = applicationTo(allianceId);
  if (request) void dismiss(request.id);
};

const formatDate = (iso: string) => new Date(iso).toLocaleDateString();
const ROLE_LABEL = { founder: 'Founder', officer: 'Officer', member: 'Member' } as const;
</script>

<template>
  <div class="flex flex-col gap-4 text-sm">
    <p v-if="error" class="ui-error" role="alert">{{ error }}</p>

    <!-- Member view -->
    <template v-if="alliance">
      <section class="ui-card">
        <template v-if="editing">
          <div class="flex gap-2">
            <input v-model="editing.tag" class="ui-input w-24" aria-label="Tag" maxlength="5" />
            <input
              v-model="editing.name"
              class="ui-input flex-1"
              aria-label="Name"
              maxlength="32"
            />
          </div>
          <textarea
            v-model="editing.description"
            class="ui-input h-28 py-2"
            aria-label="Description"
            maxlength="2000"
          />
          <div class="flex gap-2">
            <button
              type="button"
              class="ui-btn ui-btn-primary h-8 px-3 text-xs"
              :disabled="busy"
              @click="saveProfile(alliance.id)"
            >
              Save
            </button>
            <button type="button" class="ui-btn h-8 px-3 text-xs" @click="editing = null">
              Cancel
            </button>
          </div>
        </template>
        <template v-else>
          <div class="flex items-baseline justify-between gap-3">
            <h3 class="text-base text-ui-bright">
              <span class="text-violet-300">[{{ alliance.tag }}]</span> {{ alliance.name }}
            </h3>
            <button
              v-if="can('edit_profile')"
              type="button"
              class="ui-btn h-8 px-3 text-xs"
              @click="
                editing = {
                  tag: alliance.tag,
                  name: alliance.name,
                  description: alliance.description,
                }
              "
            >
              Edit
            </button>
          </div>
          <p v-if="alliance.description" class="whitespace-pre-line text-ui-soft">
            {{ alliance.description }}
          </p>
          <p class="text-xs text-ui-muted">
            {{ alliance.members.length
            }}{{ alliance.maxMembers === null ? '' : ` / ${alliance.maxMembers}` }} members ·
            founded
            {{ formatDate(alliance.createdAt) }}
          </p>
        </template>
      </section>

      <!-- First, so the alliance badge in the top bar leads straight to it. -->
      <AllianceAttacks @support="$emit('support', $event)" />

      <section>
        <h4 class="ui-label mb-1">Members</h4>
        <table class="w-full border-collapse text-left">
          <tbody>
            <tr v-for="m in alliance.members" :key="m.userId" class="border-t border-ui-line">
              <td class="py-2 pl-1" :class="m.userId === myId ? 'text-cyan-200' : 'text-ui-text'">
                {{ m.username }}
              </td>
              <td class="py-2 text-ui-muted">{{ ROLE_LABEL[m.role] }}</td>
              <td class="py-2 pr-1">
                <div class="flex justify-end gap-1.5">
                  <template v-if="m.userId !== myId && can('set_role')">
                    <button
                      v-if="m.role === 'member'"
                      type="button"
                      class="ui-btn h-7 px-2 text-xs"
                      :disabled="busy"
                      @click="setRole(alliance.id, m.userId, 'officer')"
                    >
                      Promote
                    </button>
                    <button
                      v-else
                      type="button"
                      class="ui-btn h-7 px-2 text-xs"
                      :disabled="busy"
                      @click="setRole(alliance.id, m.userId, 'member')"
                    >
                      Demote
                    </button>
                    <button
                      type="button"
                      class="ui-btn h-7 px-2 text-xs"
                      :disabled="busy"
                      title="You become officer"
                      @click="setRole(alliance.id, m.userId, 'founder')"
                    >
                      Make founder
                    </button>
                  </template>
                  <button
                    v-if="m.userId !== myId && can('kick', m.role)"
                    type="button"
                    class="ui-btn ui-btn-danger h-7 px-2 text-xs"
                    :disabled="busy"
                    @click="remove(alliance.id, m.userId)"
                  >
                    Remove
                  </button>
                  <button
                    v-if="
                      m.userId === myId && (m.role !== 'founder' || alliance.members.length === 1)
                    "
                    type="button"
                    class="ui-btn ui-btn-danger h-7 px-2 text-xs"
                    :disabled="busy"
                    title="You cannot join another alliance for 24 hours"
                    @click="remove(alliance.id, m.userId)"
                  >
                    Leave
                  </button>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </section>

      <section v-if="can('manage_requests')" class="flex flex-col gap-2">
        <h4 class="ui-label">Requests</h4>
        <p v-if="allianceRequests.length === 0" class="text-ui-muted">No open requests.</p>
        <div
          v-for="r in allianceRequests"
          :key="r.id"
          class="flex items-center justify-between gap-2 border-t border-ui-line pt-2"
        >
          <span>
            {{ r.username }}
            <span class="text-xs text-ui-muted">{{
              r.kind === 'application' ? 'applied' : 'invited'
            }}</span>
          </span>
          <div class="flex gap-1.5">
            <button
              v-if="r.kind === 'application'"
              type="button"
              class="ui-btn ui-btn-primary h-7 px-2 text-xs"
              :disabled="busy"
              @click="accept(r.id)"
            >
              Accept
            </button>
            <button
              type="button"
              class="ui-btn h-7 px-2 text-xs"
              :disabled="busy"
              @click="dismiss(r.id)"
            >
              {{ r.kind === 'application' ? 'Decline' : 'Withdraw' }}
            </button>
          </div>
        </div>
        <form class="flex gap-2" @submit.prevent="sendInvite(alliance.id)">
          <input
            v-model="invite"
            class="ui-input flex-1"
            placeholder="Commander name"
            aria-label="Commander to invite"
            maxlength="50"
          />
          <button type="submit" class="ui-btn" :disabled="busy || !invite.trim()">Invite</button>
        </form>
      </section>

      <AllianceSituation />
      <AllianceDiplomacy v-if="role" :alliance-id="alliance.id" :role="role" />
      <AllianceBoard v-if="role" :alliance-id="alliance.id" :role="role" />

      <div v-if="can('disband')" class="flex justify-end">
        <button
          type="button"
          class="ui-btn ui-btn-danger h-8 px-3 text-xs"
          :disabled="busy"
          @click="disband(alliance.id)"
        >
          Disband alliance
        </button>
      </div>
    </template>

    <!-- Without an alliance -->
    <template v-else-if="mine">
      <p v-if="blocked" class="text-ui-amber">
        You left an alliance recently and can join again on
        {{ blockedUntil }}.
      </p>

      <section v-if="invitations.length > 0" class="flex flex-col gap-2">
        <h4 class="ui-label">Invitations</h4>
        <div
          v-for="r in invitations"
          :key="r.id"
          class="flex items-center justify-between gap-2 border-t border-ui-line pt-2"
        >
          <span
            ><span class="text-violet-300">[{{ r.allianceTag }}]</span> {{ r.allianceName }}</span
          >
          <div class="flex gap-1.5">
            <button
              type="button"
              class="ui-btn ui-btn-primary h-7 px-2 text-xs"
              :disabled="busy"
              @click="accept(r.id)"
            >
              Join
            </button>
            <button
              type="button"
              class="ui-btn h-7 px-2 text-xs"
              :disabled="busy"
              @click="dismiss(r.id)"
            >
              Decline
            </button>
          </div>
        </div>
      </section>

      <section class="flex flex-col gap-2">
        <h4 class="ui-label">Alliances</h4>
        <p v-if="store.state.list.length === 0" class="text-ui-muted">
          No alliance yet. Found the first one.
        </p>
        <div
          v-for="a in store.state.list"
          :key="a.id"
          class="flex items-center justify-between gap-2 border-t border-ui-line pt-2"
        >
          <span>
            <span class="text-violet-300">[{{ a.tag }}]</span> {{ a.name }}
            <span class="text-xs text-ui-muted">{{ a.memberCount }} members</span>
          </span>
          <button
            v-if="applicationTo(a.id)"
            type="button"
            class="ui-btn h-7 px-2 text-xs"
            :disabled="busy"
            @click="withdrawFrom(a.id)"
          >
            Withdraw
          </button>
          <button
            v-else
            type="button"
            class="ui-btn h-7 px-2 text-xs"
            :disabled="busy || blocked"
            @click="apply(a.id)"
          >
            Apply
          </button>
        </div>
      </section>

      <form class="ui-card" @submit.prevent="foundAlliance">
        <h4 class="ui-label">Found an alliance</h4>
        <div class="flex gap-2">
          <input
            v-model="found.tag"
            class="ui-input w-24"
            placeholder="Tag"
            aria-label="Tag, 2 to 5 characters"
            maxlength="5"
          />
          <input
            v-model="found.name"
            class="ui-input flex-1"
            placeholder="Name"
            aria-label="Name"
            maxlength="32"
          />
          <button
            type="submit"
            class="ui-btn ui-btn-primary"
            :disabled="busy || blocked || !canFound"
          >
            Found
          </button>
        </div>
      </form>
    </template>
  </div>
</template>
