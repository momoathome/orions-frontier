<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import type { AllianceRelationKind, VisibleStation } from '@orions-frontier/shared';
import { useStationStore } from '../station/index.js';
import LaunchFleetModal from './LaunchFleetModal.vue';
import { scoutingSummary } from './scouting.js';
import { useCombatStore } from './store.js';
import PanelShell from '../../shared/ui/PanelShell.vue';
import { MessageButton } from '../messages/index.js';

const { origin, station, allied, relation } = defineProps<{
  station: VisibleStation;
  origin: { id: string; x: number; y: number } | null;
  /** An alliance member's station: attacks are blocked, the same ships can defend it instead. */
  allied: boolean;
  /** Active diplomacy between the own alliance and the owner's. */
  relation: { kind: AllianceRelationKind; label: string } | null;
}>();

const emit = defineEmits<{ close: []; launched: [] }>();
defineSlots<{
  /** What the player can do with the owner; filled by the alliance feature. */
  diplomacy?: () => unknown;
}>();
const stationStore = useStationStore();
const combat = useCombatStore();

// Reports come newest first: the latest wave that brought something back from this target.
const lastScouting = computed(
  () =>
    combat.state.combats.find(
      (report) => report.defenderStationId === station.id && report.scouting !== null
    )?.scouting ?? null
);

const distance = computed(() =>
  origin ? Math.hypot(station.x - origin.x, station.y - origin.y) : null
);

const fighters = computed(() =>
  (origin ? (stationStore.state.details[origin.id]?.fleet?.spacecrafts ?? []) : []).filter(
    (entry) =>
      (entry.definition.role === 'fighter' || entry.definition.role === 'bomber') &&
      entry.amount > entry.lockedAmount
  )
);
const blocker = computed(() => {
  if (!origin) return 'Select one of your stations to send a fleet from.';
  return fighters.value.length === 0
    ? 'No fighter or bomber is ready. Build them in the Shipyard (Fleet).'
    : null;
});

const launching = ref(false);
const feedback = ref<string | null>(null);
// Separate sources: a fresh array would trigger on every station data refresh.
watch([() => origin?.id, () => station.id], () => {
  launching.value = false;
  feedback.value = null;
});

function openLaunch() {
  feedback.value = null;
  launching.value = true;
}

function onLaunched() {
  launching.value = false;
  feedback.value = allied ? 'Support fleet sent.' : 'Attack launched.';
  emit('launched');
}
</script>

<template>
  <PanelShell label="Target station" :title="station.name" @close="emit('close')">
    <div class="flex flex-1 flex-col gap-5 overflow-y-auto px-[18px] py-4">
      <p class="flex flex-wrap items-center gap-x-1.5">
        <span v-if="station.allianceTag" class="text-violet-300">[{{ station.allianceTag }}]</span>
        <span class="text-ui-bright">{{ station.ownerName }}</span>
        <span class="text-ui-muted">· {{ station.ownerType === 'bot' ? 'Bot' : 'Player' }}</span>
        <MessageButton
          v-if="station.ownerType !== 'bot' && !station.isOwn"
          :user-id="station.ownerId"
          :username="station.ownerName"
        />
        <span v-if="relation" :class="relation.kind === 'war' ? 'text-ui-red' : 'text-ui-soft'">
          · {{ relation.label }}
        </span>
      </p>
      <dl class="grid grid-cols-3 gap-2 text-xs text-ui-muted">
        <div class="flex flex-col gap-0.5">
          <dt>Coordinates</dt>
          <dd class="ui-num text-sm text-ui-text">{{ station.x }} / {{ station.y }}</dd>
        </div>
        <div v-if="distance !== null" class="flex flex-col gap-0.5">
          <dt>Distance</dt>
          <dd class="ui-num text-sm text-ui-text">{{ distance.toFixed(0) }} u</dd>
        </div>
        <div v-if="station.integrity !== null" class="flex flex-col gap-0.5">
          <dt>Integrity</dt>
          <dd class="ui-num text-sm text-ui-text">
            {{ station.isOwn ? station.integrity : `≤ ${station.integrity}` }}
          </dd>
        </div>
      </dl>

      <p v-if="allied" class="text-xs text-ui-muted">
        Alliance member: your ships defend this station until you recall them. They count as yours
        and fight with your research.
      </p>
      <p v-else-if="lastScouting" class="text-xs text-ui-muted">
        Last report: {{ scoutingSummary(lastScouting) }}
      </p>

      <slot name="diplomacy" />
    </div>

    <div class="flex flex-col gap-2 border-t border-ui-line px-[18px] py-4">
      <p v-if="feedback" class="text-ui-soft" role="status">{{ feedback }}</p>
      <p v-if="blocker" class="text-xs text-ui-soft">{{ blocker }}</p>
      <button
        type="button"
        :disabled="blocker !== null"
        :class="['ui-btn w-full', allied ? 'ui-btn-primary' : 'ui-btn-danger']"
        @click="openLaunch"
      >
        {{ allied ? 'Send support' : 'Attack' }}
      </button>
    </div>

    <LaunchFleetModal
      v-if="launching && origin && distance !== null"
      :station="station"
      :origin="origin"
      :distance="distance"
      :fighters="fighters"
      :allied="allied"
      :last-scouting="lastScouting"
      :pact="relation && relation.kind !== 'war' ? relation.label : null"
      @close="launching = false"
      @launched="onLaunched"
    />
  </PanelShell>
</template>
