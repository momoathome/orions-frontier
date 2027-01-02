<script setup lang="ts">
import { computed } from 'vue';
import { getBuilding } from '@orions-frontier/game-config';
import { DefenseTab } from '../combat/index.js';
import { FleetTab } from '../fleet/index.js';
import { LogisticsTab } from '../mining/index.js';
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

const { stationId } = defineProps<{ stationId: string }>();
const section = defineModel<StationSection>('section', { default: 'overview' });
const emit = defineEmits<{ close: [] }>();
const stationStore = useStationStore();
const overview = useOverviewStore();
const research = useResearchStore();

const station = computed(() =>
  stationStore.state.stations.find((candidate) => candidate.id === stationId)
);
function onTransportSent() {
  void overview.refreshTrips();
  void stationStore.refreshStation(stationId);
}
const damaged = computed(
  () => !!station.value && station.value.integrity < station.value.maxIntegrity
);
const crews = computed(() => {
  const fleet = stationStore.state.details[stationId]?.fleet;
  return (['dock', 'hangar'] as const).map((key) => {
    const places = fleet?.[key];
    return {
      key,
      name: getBuilding(key).name,
      text: places ? `${places.used}/${places.capacity}` : '—',
      tight: !!places && places.used >= places.capacity * 0.9,
    };
  });
});
</script>

<template>
  <PanelShell
    label="Station details"
    :title="stationStore.stationName(stationId)"
    wide
    @close="emit('close')"
  >
    <template #facts>
      <span
        >Integrity
        <span class="ui-num" :class="damaged ? 'text-ui-red' : 'text-ui-green'">{{
          station ? `${station.integrity}/${station.maxIntegrity}` : '—'
        }}</span></span
      >
      <span v-for="crew in crews" :key="crew.key" title="Crew slots used by ships"
        >{{ crew.name }}
        <span class="ui-num" :class="crew.tight ? 'text-ui-amber' : 'text-ui-text'">{{
          crew.text
        }}</span></span
      >
    </template>
    <template #header>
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
    <DefenseTab
      v-if="section === 'defense'"
      :station-id="stationId"
      class="flex flex-1 flex-col overflow-hidden"
      @fleet-change="overview.refreshTrips()"
    />
  </PanelShell>
</template>
