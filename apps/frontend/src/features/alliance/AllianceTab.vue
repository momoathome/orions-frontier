<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { canAllianceAction } from '@orions-frontier/game-config';
import type { AllianceMember, AllianceProfile, MyAlliance } from '@orions-frontier/shared';
import { apiClient, apiErrorMessage } from '../../shared/api/api-client.js';
import { useAuthStore } from '../auth/index.js';
import { MessageButton } from '../messages/index.js';
import { useRankingStore } from '../ranking/index.js';
import AllianceAttacks from './AllianceAttacks.vue';
import AllianceBoard from './AllianceBoard.vue';
import AllianceDiplomacy from './AllianceDiplomacy.vue';
import AllianceSituation from './AllianceSituation.vue';
import { useAllianceStore } from './store.js';

/** Something is typed that is not sent yet; the window then ignores a click beside it. */
const dirty = defineModel<boolean>('dirty', { required: true });

defineEmits<{
  support: [station: { x: number; y: number }];
  focus: [station: { x: number; y: number }];
}>();

const store = useAllianceStore();
const auth = useAuthStore();
const rankingStore = useRankingStore();
void store.refreshAlliance();
void store.refreshList();
void rankingStore.refreshRanking(true);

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

const draft = ref('');
const typed = computed(() => {
  const current = alliance.value;
  if (!current) return found.value.tag !== '' || found.value.name !== '';
  const edit = editing.value;
  const edited =
    edit !== null &&
    (edit.tag !== current.tag ||
      edit.name !== current.name ||
      edit.description !== current.description);
  return edited || draft.value !== '' || invite.value !== '';
});
watch(typed, (value) => (dirty.value = value));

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

const allianceRank = computed(() => rankingStore.state.ranking?.myAlliance?.entry ?? null);
// Members by Influence; ranking rows exist only for members with a station, the rest go last.
const rankedMembers = computed(() => {
  const ranked = rankingStore.state.ranking?.myAlliance?.members ?? [];
  const rows = (alliance.value?.members ?? []).map((m) => ({
    ...m,
    ranking: ranked.find((r) => r.userId === m.userId) ?? null,
  }));
  return rows
    .sort((a, b) => (b.ranking?.influence ?? -1) - (a.ranking?.influence ?? -1))
    .map((row) => ({
      ...row,
      // Equal Influence shares a place, like the server ranking (1, 2, 2, 4).
      place: row.ranking
        ? 1 + ranked.filter((r) => r.influence > (row.ranking?.influence ?? 0)).length
        : null,
    }));
});

const me = computed(() => alliance.value?.members.find((m) => m.userId === myId.value) ?? null);
// The founder hands over first unless they are alone.
const canLeave = computed(
  () => me.value !== null && (me.value.role !== 'founder' || alliance.value?.members.length === 1)
);
const confirming = ref<'leave' | 'disband' | null>(null);
const confirmDanger = async (allianceId: string) => {
  const action = confirming.value;
  confirming.value = null;
  if (action === 'disband') await disband(allianceId);
  else if (action === 'leave' && myId.value) await remove(allianceId, myId.value);
};
// Row actions sit in a <details> menu; close it once an action is picked.
const closeMenu = (event: Event) => {
  if (event.currentTarget instanceof HTMLElement) {
    event.currentTarget.closest('details')?.removeAttribute('open');
  }
};

const formatDate = (iso: string) => new Date(iso).toLocaleDateString();
const ROLE_LABEL = { founder: 'Founder', officer: 'Officer', member: 'Member' } as const;
</script>

<template>
  <div class="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-5 py-4 text-sm">
    <p v-if="error" class="ui-error" role="alert">{{ error }}</p>

    <!-- Member view: profile and members, then what happens, then what is said. -->
    <div v-if="alliance" class="member">
      <div class="flex min-w-0 flex-col gap-4">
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
              <div class="flex shrink-0 items-center gap-1.5">
                <template v-if="confirming">
                  <span class="text-xs text-ui-soft">{{
                    confirming === 'leave'
                      ? 'Leave? No new alliance for 24 h.'
                      : 'Disband for everyone?'
                  }}</span>
                  <button
                    type="button"
                    class="ui-btn ui-btn-danger h-8 px-3 text-xs"
                    :disabled="busy"
                    @click="confirmDanger(alliance.id)"
                  >
                    {{ confirming === 'leave' ? 'Yes, leave' : 'Yes, disband' }}
                  </button>
                  <button type="button" class="ui-btn h-8 px-3 text-xs" @click="confirming = null">
                    Keep
                  </button>
                </template>
                <template v-else>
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
                  <button
                    v-if="canLeave"
                    type="button"
                    class="ui-btn ui-btn-danger h-8 px-3 text-xs"
                    :disabled="busy"
                    @click="confirming = 'leave'"
                  >
                    Leave
                  </button>
                  <button
                    v-if="can('disband')"
                    type="button"
                    class="ui-btn ui-btn-danger h-8 px-3 text-xs"
                    :disabled="busy"
                    @click="confirming = 'disband'"
                  >
                    Disband
                  </button>
                </template>
              </div>
            </div>
            <p v-if="alliance.description" class="whitespace-pre-line text-ui-soft">
              {{ alliance.description }}
            </p>
            <p class="text-xs text-ui-muted">
              {{ alliance.members.length
              }}{{ alliance.maxMembers === null ? '' : ` / ${alliance.maxMembers}` }} members ·
              founded
              {{ formatDate(alliance.createdAt) }}
              <template v-if="allianceRank">
                · rank <span class="text-ui-cyan">#{{ allianceRank.rank }}</span> by influence ({{
                  allianceRank.influence
                }})
              </template>
            </p>
          </template>
        </section>

        <section class="ui-card">
          <h4 class="ui-label">Members</h4>
          <table class="w-full table-fixed border-collapse text-left">
            <colgroup>
              <col class="w-8" />
              <col />
              <col class="hidden w-20 sm:table-column" />
              <col class="w-14" />
              <col class="hidden w-16 sm:table-column" />
              <col class="w-20" />
              <col class="w-10" />
            </colgroup>
            <thead class="text-xs text-ui-dim">
              <tr>
                <th class="pb-1 pl-1 font-normal">#</th>
                <th class="pb-1 font-normal">Commander</th>
                <th class="hidden pb-1 font-normal sm:table-cell">Role</th>
                <th class="pb-1 pr-3 text-right font-normal" title="Server-wide rank">Rank</th>
                <th class="hidden pb-1 pr-3 text-right font-normal sm:table-cell">Stations</th>
                <th class="pb-1 pr-3 text-right font-normal">Influence</th>
                <th class="pb-1"><span class="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="m in rankedMembers" :key="m.userId" class="border-t border-ui-line">
                <td class="py-2 pl-1 tabular-nums text-ui-muted">{{ m.place ?? '–' }}</td>
                <td
                  class="truncate py-2 pr-2"
                  :class="m.userId === myId ? 'text-cyan-200' : 'text-ui-text'"
                  :title="m.username"
                >
                  <button
                    v-if="m.ranking"
                    type="button"
                    class="max-w-full truncate align-bottom hover:text-cyan-200 hover:underline"
                    :title="`Show ${m.username} on the map`"
                    @click="$emit('focus', { x: m.ranking.x, y: m.ranking.y })"
                  >
                    {{ m.username }}
                  </button>
                  <template v-else>{{ m.username }}</template>
                  <MessageButton
                    v-if="m.userId !== myId"
                    class="ml-1"
                    :user-id="m.userId"
                    :username="m.username"
                  />
                </td>
                <td class="hidden truncate py-2 text-ui-muted sm:table-cell">
                  {{ ROLE_LABEL[m.role] }}
                </td>
                <td class="py-2 pr-3 text-right tabular-nums text-ui-muted">
                  {{ m.ranking ? `#${m.ranking.rank}` : '–' }}
                </td>
                <td class="hidden py-2 pr-3 text-right tabular-nums sm:table-cell">
                  {{ m.ranking?.stationCount ?? 0 }}
                </td>
                <td class="py-2 pr-3 text-right tabular-nums">{{ m.ranking?.influence ?? 0 }}</td>
                <td class="py-2 pr-1 text-right">
                  <details
                    v-if="m.userId !== myId && (can('set_role') || can('kick', m.role))"
                    class="relative inline-block"
                  >
                    <summary
                      class="ui-btn h-7 w-7 cursor-pointer list-none justify-center px-0 text-xs [&::-webkit-details-marker]:hidden"
                      :aria-label="`Actions for ${m.username}`"
                    >
                      ⋯
                    </summary>
                    <div
                      class="absolute right-0 z-10 mt-1 flex w-36 flex-col gap-1 rounded-lg border border-ui-line-strong bg-ui-panel p-1 shadow-xl shadow-black/40"
                    >
                      <template v-if="can('set_role')">
                        <button
                          v-if="m.role === 'member'"
                          type="button"
                          class="ui-btn h-7 justify-start px-2 text-xs"
                          :disabled="busy"
                          @click="(closeMenu($event), setRole(alliance.id, m.userId, 'officer'))"
                        >
                          Promote
                        </button>
                        <button
                          v-else
                          type="button"
                          class="ui-btn h-7 justify-start px-2 text-xs"
                          :disabled="busy"
                          @click="(closeMenu($event), setRole(alliance.id, m.userId, 'member'))"
                        >
                          Demote
                        </button>
                        <button
                          type="button"
                          class="ui-btn h-7 justify-start px-2 text-xs"
                          :disabled="busy"
                          title="You become officer"
                          @click="(closeMenu($event), setRole(alliance.id, m.userId, 'founder'))"
                        >
                          Make founder
                        </button>
                      </template>
                      <button
                        v-if="can('kick', m.role)"
                        type="button"
                        class="ui-btn ui-btn-danger h-7 justify-start px-2 text-xs"
                        :disabled="busy"
                        @click="(closeMenu($event), remove(alliance.id, m.userId))"
                      >
                        Remove
                      </button>
                    </div>
                  </details>
                </td>
              </tr>
            </tbody>
          </table>
        </section>
      </div>

      <div class="flex min-w-0 flex-col gap-4">
        <!-- First, so the alliance badge in the top bar leads straight to it. -->
        <AllianceAttacks @support="$emit('support', $event)" />
        <AllianceSituation />

        <section v-if="can('manage_requests')" class="ui-card">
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
      </div>

      <div class="flex min-w-0 flex-col gap-4">
        <AllianceDiplomacy v-if="role" :alliance-id="alliance.id" :role="role" />
        <AllianceBoard v-if="role" v-model:draft="draft" :alliance-id="alliance.id" :role="role" />
      </div>
    </div>

    <!-- Without an alliance -->
    <div v-else-if="mine" class="outsider">
      <p v-if="blocked" class="col-span-full text-ui-amber">
        You left an alliance recently and can join again on
        {{ blockedUntil }}.
      </p>

      <section class="ui-card">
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
            <span class="text-xs text-ui-muted"
              >{{ a.memberCount }} {{ a.bots ? 'bots' : 'members' }}</span
            >
          </span>
          <span
            v-if="a.bots"
            class="text-xs text-ui-muted"
            title="Bots keep to themselves and take no players"
            >Bots only</span
          >
          <button
            v-else-if="applicationTo(a.id)"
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

      <div class="flex min-w-0 flex-col gap-4">
        <section v-if="invitations.length > 0" class="ui-card">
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

        <form class="ui-card" @submit.prevent="foundAlliance">
          <h4 class="ui-label">Found an alliance</h4>
          <p class="text-ui-soft">
            Members see each other's scanner range, share combat reports and send support fleets.
          </p>
          <div class="flex flex-wrap gap-2">
            <input
              v-model="found.tag"
              class="ui-input w-24"
              placeholder="Tag"
              aria-label="Tag, 2 to 5 characters"
              maxlength="5"
            />
            <input
              v-model="found.name"
              class="ui-input min-w-32 flex-1"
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
      </div>
    </div>
  </div>
</template>

<style scoped>
.member,
.outsider {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  align-items: start;
  gap: 16px;
}
@container window (min-width: 760px) {
  .outsider {
    grid-template-columns: minmax(0, 1.2fr) minmax(0, 1fr);
  }
}
@container window (min-width: 860px) {
  .member {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .member > :first-child {
    grid-row: span 2;
  }
}
@container window (min-width: 1300px) {
  .member {
    grid-template-columns: minmax(0, 1.25fr) repeat(2, minmax(0, 1fr));
  }
  .member > :first-child {
    grid-row: auto;
  }
}
</style>
