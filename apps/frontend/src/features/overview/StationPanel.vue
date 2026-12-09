<script setup lang="ts">
import { computed } from 'vue';
import { DefenseTab } from '../combat/index.js';
import { FleetTab } from '../fleet/index.js';
import { LogisticsTab } from '../mining/index.js';
import { FrontierTab } from '../missions/index.js';
import { TransportSection } from '../transport/index.js';
import { useResearchStore } from '../research/index.js';
import StationOverview from './StationOverview.vue';
import { useOverviewStore } from './store.js';
import PanelShell from '../../shared/ui/PanelShell.vue';
import {
  BuildingsTab,
  stationSections,
  stationSectionLabels,
  useStationStore,
  type StationSection,
} from '../station/index.js';
import { formatCountdown } from '../../shared/lib/format.js';
import { live } from '../../shared/lib/live.js';

const { stationId } = defineProps<{ stationId: string }>();
const section = defineModel<StationSection>('section', { default: 'overview' });
const emit = defineEmits<{ close: [] }>();
const stationStore = useStationStore();
const overview = useOverviewStore();
const research = useResearchStore();

// Read from the station store so the queue is right before any tab was opened.
const queue = computed(() => stationStore.stationQueue(stationId));
const station = computed(() =>
  stationStore.state.stations.find((candidate) => candidate.id === stationId)
);
function onTransportSent() {
  void overview.refreshTrips();
  void stationStore.refreshStation(stationId);
}
const hangar = computed(() => stationStore.state.details[stationId]?.fleet?.hangar ?? null);
</script>

<template>
  <PanelShell
    label="Station details"
    :title="stationStore.stationName(stationId)"
    wide
    @close="emit('close')"
  >
    <template #header>
      <dl class="grid grid-cols-3 gap-2 text-xs text-ui-muted">
        <div class="flex flex-col gap-0.5">
          <dt>Integrity</dt>
          <dd
            class="ui-num text-[15px]"
            :class="
              station && station.integrity < station.maxIntegrity ? 'text-ui-red' : 'text-ui-green'
            "
          >
            {{ station ? `${station.integrity}/${station.maxIntegrity}` : '—' }}
          </dd>
        </div>
        <div class="flex flex-col gap-0.5">
          <dt>Crew slots</dt>
          <dd class="ui-num text-[15px] text-ui-bright">
            {{ hangar ? `${hangar.used} / ${hangar.capacity}` : '—' }}
          </dd>
        </div>
        <div class="flex flex-col gap-0.5">
          <dt>Queue</dt>
          <dd class="ui-num text-[15px]" :class="queue.count > 0 ? 'text-ui-amber' : 'text-ui-dim'">
            <template v-if="queue.count > 0 && queue.nextEndsAt">
              {{ queue.count }} ({{ formatCountdown(queue.nextEndsAt, live.now) }})
            </template>
            <template v-else>Idle</template>
          </dd>
        </div>
      </dl>
      <nav class="flex flex-wrap gap-1" aria-label="Station sections">
        <button
          v-for="tab in stationSections"
          :key="tab"
          type="button"
          class="ui-tab"
          :class="{ 'ui-tab-active': section === tab }"
          :aria-current="section === tab ? 'page' : undefined"
          @click="section = tab"
        >
          {{ stationSectionLabels[tab] }}
        </button>
      </nav>
    </template>

    <StationOverview
      v-if="section === 'overview'"
      :station-id="stationId"
      @section="(next) => (section = next)"
    />
    <BuildingsTab
      v-if="section === 'buildings'"
      :station-id="stationId"
      class="flex flex-1 flex-col overflow-hidden"
    />
    <FleetTab
      v-if="section === 'fleet'"
      :station-id="stationId"
      class="flex flex-1 flex-col overflow-hidden"
    />
    <LogisticsTab
      v-if="section === 'logistics'"
      :station-id="stationId"
      class="flex flex-1 flex-col overflow-hidden"
    >
      <TransportSection
        v-if="(research.levels.colony_logistics ?? 0) > 0"
        :station-id="stationId"
        :trips="overview.state.trips"
        @sent="onTransportSent"
      />
    </LogisticsTab>
    <FrontierTab
      v-if="section === 'frontier'"
      :station-id="stationId"
      class="flex-1 overflow-hidden"
    />
    <DefenseTab
      v-if="section === 'defense'"
      :station-id="stationId"
      class="flex flex-1 flex-col overflow-hidden"
    />
  </PanelShell>
</template>
