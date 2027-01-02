<script setup lang="ts">
import { computed, ref } from 'vue';
import { ALLIANCE } from '@orions-frontier/game-config';
import type {
  AllianceRelation,
  AllianceRelationKind,
  MyAlliance,
  VisibleStation,
} from '@orions-frontier/shared';
import { apiClient, apiErrorMessage } from '../../shared/api/api-client.js';
import { formatWait } from '../../shared/lib/format.js';
import { live } from '../../shared/lib/live.js';
import { RELATION_LABEL, stationDiplomacy } from './station-diplomacy.js';
import { useAllianceStore } from './store.js';

/** Diplomacy with the owner of a foreign station; empty when there is nothing to do. */
const { station } = defineProps<{ station: VisibleStation }>();
const store = useAllianceStore();
void store.refreshAlliance();
void store.refreshList();

const option = computed(() => stationDiplomacy(station, store.state.mine, store.state.relations));
/** The owner's alliance; null until the list has loaded. */
const target = computed(
  () => store.state.list.find((alliance) => alliance.tag === station.allianceTag) ?? null
);
const blockedHours = computed(() => {
  const until = store.state.mine?.joinBlockedUntil;
  return until ? Math.max(0, Date.parse(until) - live.now) / 3_600_000 : 0;
});

const busy = ref(false);
const error = ref<string | null>(null);
const confirmingWar = ref(false);
const WAR_HOURS = ALLIANCE.WAR_MIN_MS / 3_600_000;

const expiresIn = (at: string) => formatWait(Math.max(0, Date.parse(at) - live.now) / 3_600_000);

async function run(call: () => Promise<unknown>) {
  busy.value = true;
  error.value = null;
  try {
    await call();
  } catch (cause) {
    error.value = apiErrorMessage(cause, 'Diplomacy failed');
  } finally {
    busy.value = false;
  }
}

const invite = (allianceId: string) =>
  run(() =>
    store.act(() =>
      apiClient.post<MyAlliance>(`/alliances/${allianceId}/invitations`, {
        username: station.ownerName,
        message: '',
      })
    )
  );

const apply = (allianceId: string) =>
  run(() =>
    store.act(() =>
      apiClient.post<MyAlliance>(`/alliances/${allianceId}/applications`, { message: '' })
    )
  );

const propose = (allianceId: string, targetAllianceId: string, kind: AllianceRelationKind) =>
  run(async () => {
    store.state.relations = await apiClient.post<AllianceRelation[]>(
      `/alliances/${allianceId}/relations`,
      { targetAllianceId, kind }
    );
  });
</script>

<template>
  <section v-if="option" class="flex flex-col gap-2">
    <h3 class="ui-label">Diplomacy</h3>

    <template v-if="option.kind === 'invite'">
      <p v-if="option.request" class="text-ui-soft">
        {{ option.request.kind === 'invitation' ? 'Invited' : 'Applied to your alliance' }}, open
        for {{ expiresIn(option.request.expiresAt) }}.
      </p>
      <button
        v-else
        type="button"
        class="ui-btn"
        :disabled="busy"
        @click="invite(option.allianceId)"
      >
        Invite to alliance
      </button>
    </template>

    <template v-else-if="option.kind === 'apply'">
      <p v-if="option.request" class="text-ui-soft">
        {{ option.request.kind === 'application' ? 'Applied' : 'They invited you' }}, open for
        {{ expiresIn(option.request.expiresAt) }}.
      </p>
      <template v-else>
        <p v-if="blockedHours > 0" class="text-xs text-ui-amber">
          You can join an alliance again in {{ formatWait(blockedHours) }}.
        </p>
        <button
          type="button"
          class="ui-btn"
          :disabled="busy || !target || blockedHours > 0"
          @click="target && apply(target.id)"
        >
          Apply to [{{ option.tag }}]
        </button>
      </template>
    </template>

    <p v-else-if="option.kind === 'relation'" class="text-ui-soft">
      {{ RELATION_LABEL[option.relation.kind] }}
      <template v-if="option.relation.status === 'proposed'">
        {{ option.relation.proposedByUs ? '(proposed)' : '(offered to you)' }}
      </template>
      <span class="text-xs text-ui-muted">· manage it in the Alliance window</span>
    </p>

    <template v-else-if="confirmingWar">
      <p class="text-ui-amber">
        Declare war on [{{ option.tag }}]? It starts at once and can be ended after
        {{ WAR_HOURS }} hours.
      </p>
      <div class="flex gap-2">
        <button
          type="button"
          class="ui-btn ui-btn-danger"
          :disabled="busy || !target"
          @click="target && propose(option.allianceId, target.id, 'war')"
        >
          Declare war
        </button>
        <button type="button" class="ui-btn" :disabled="busy" @click="confirmingWar = false">
          Cancel
        </button>
      </div>
    </template>

    <div v-else class="flex flex-wrap gap-2">
      <button
        v-for="kind in option.pacts ? (['ally', 'nap'] as const) : []"
        :key="kind"
        type="button"
        class="ui-btn"
        :disabled="busy || !target"
        @click="target && propose(option.allianceId, target.id, kind)"
      >
        Propose {{ RELATION_LABEL[kind].toLowerCase() }}
      </button>
      <button
        type="button"
        class="ui-btn ui-btn-danger"
        :disabled="busy || !target"
        @click="confirmingWar = true"
      >
        Declare war…
      </button>
    </div>

    <p v-if="error" class="ui-error" role="alert">{{ error }}</p>
  </section>
</template>
