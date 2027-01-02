<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { canAllianceAction } from '@orions-frontier/game-config';
import type { AllianceRelation, AllianceRelationKind, AllianceRole } from '@orions-frontier/shared';
import { apiClient, apiErrorMessage } from '../../shared/api/api-client.js';
import { live } from '../../shared/lib/live.js';
import { RELATION_LABEL } from './station-diplomacy.js';
import { useAllianceStore } from './store.js';

const { allianceId, role } = defineProps<{ allianceId: string; role: AllianceRole }>();
const store = useAllianceStore();
const canAct = computed(() => canAllianceAction(role, 'diplomacy'));
const busy = ref(false);
const error = ref<string | null>(null);
const target = ref('');
const kind = ref<AllianceRelationKind>('ally');

const KIND_CLASS = { ally: 'text-green-300', nap: 'text-amber-200', war: 'text-ui-red' } as const;

// Alliances without a relation yet; the list comes from the alliance overview.
const candidates = computed(() =>
  store.state.list.filter(
    (a) => a.id !== allianceId && !store.state.relations.some((r) => r.allianceId === a.id)
  )
);

/** Bots make no pacts, so all one can do is declare war on them. */
const warOnly = computed(
  () => candidates.value.find((alliance) => alliance.id === target.value)?.bots === true
);
// Back to a pact afterwards, so no player alliance is met with a war left over from the bots.
watch(warOnly, (only) => {
  kind.value = only ? 'war' : 'ally';
});

async function run(call: () => Promise<AllianceRelation[]>) {
  busy.value = true;
  error.value = null;
  try {
    store.state.relations = await call();
  } catch (e) {
    error.value = apiErrorMessage(e, 'Diplomacy failed');
  } finally {
    busy.value = false;
  }
}

const base = computed(() => `/alliances/${allianceId}/relations`);
async function propose() {
  await run(() =>
    apiClient.post<AllianceRelation[]>(base.value, {
      targetAllianceId: target.value,
      kind: kind.value,
    })
  );
  if (error.value === null) target.value = '';
}
const accept = (id: string) =>
  run(() => apiClient.post<AllianceRelation[]>(`${base.value}/${id}/accept`));
const end = (id: string) => run(() => apiClient.delete<AllianceRelation[]>(`${base.value}/${id}`));

function endLabel(relation: AllianceRelation): string {
  if (relation.status === 'proposed') return relation.proposedByUs ? 'Withdraw' : 'Decline';
  return relation.kind === 'war' ? 'Make peace' : 'End';
}
const endable = (relation: AllianceRelation) => Date.parse(relation.endableAt) <= live.now;
</script>

<template>
  <section class="ui-card">
    <h4 class="ui-label">Diplomacy</h4>
    <p v-if="error" class="ui-error" role="alert">{{ error }}</p>
    <p v-if="store.state.relations.length === 0" class="text-ui-muted">No relations yet.</p>
    <div
      v-for="relation in store.state.relations"
      :key="relation.id"
      class="flex flex-col gap-1 border-t border-ui-line pt-2"
    >
      <div class="flex items-center justify-between gap-2">
        <span>
          <span class="text-violet-300">[{{ relation.tag }}]</span> {{ relation.name }} ·
          <span :class="KIND_CLASS[relation.kind]">{{ RELATION_LABEL[relation.kind] }}</span>
          <span v-if="relation.status === 'proposed'" class="text-ui-muted">
            ({{ relation.proposedByUs ? 'proposed' : 'offered to you' }})</span
          >
        </span>
        <span v-if="canAct" class="flex gap-1">
          <button
            v-if="relation.status === 'proposed' && !relation.proposedByUs"
            type="button"
            class="ui-btn h-7 px-2 text-xs"
            :disabled="busy"
            @click="accept(relation.id)"
          >
            Accept
          </button>
          <button
            type="button"
            class="ui-btn h-7 px-2 text-xs"
            :disabled="busy || !endable(relation)"
            :title="endable(relation) ? '' : 'A war can be ended 48 hours after the declaration'"
            @click="end(relation.id)"
          >
            {{ endLabel(relation) }}
          </button>
        </span>
      </div>
      <dl v-if="relation.warScore" class="grid grid-cols-3 gap-2 text-xs text-ui-muted">
        <div>
          <dt>Ships destroyed</dt>
          <dd class="ui-num text-ui-text">
            {{ relation.warScore.ours.shipsDestroyed }} :
            {{ relation.warScore.theirs.shipsDestroyed }}
          </dd>
        </div>
        <div>
          <dt>Integrity damage</dt>
          <dd class="ui-num text-ui-text">
            {{ relation.warScore.ours.integrityDamage }} :
            {{ relation.warScore.theirs.integrityDamage }}
          </dd>
        </div>
        <div>
          <dt>Stations destroyed</dt>
          <dd class="ui-num text-ui-text">
            {{ relation.warScore.ours.stationsDestroyed }} :
            {{ relation.warScore.theirs.stationsDestroyed }}
          </dd>
        </div>
      </dl>
    </div>
    <form
      v-if="canAct && candidates.length > 0"
      class="flex flex-wrap items-center gap-2"
      @submit.prevent="propose"
    >
      <select v-model="target" class="ui-input min-w-44 flex-1" aria-label="Other alliance">
        <option value="" disabled>Choose an alliance</option>
        <option v-for="a in candidates" :key="a.id" :value="a.id">
          [{{ a.tag }}] {{ a.name }}{{ a.bots ? ' (bots)' : '' }}
        </option>
      </select>
      <select v-model="kind" class="ui-input min-w-44 flex-1" aria-label="Relation">
        <option value="ally" :disabled="warOnly">Alliance pact</option>
        <option value="nap" :disabled="warOnly">Non-aggression pact</option>
        <option value="war">Declare war</option>
      </select>
      <button type="submit" class="ui-btn" :disabled="busy || !target">
        {{ kind === 'war' ? 'Declare' : 'Propose' }}
      </button>
    </form>
  </section>
</template>
