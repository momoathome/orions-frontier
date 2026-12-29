<script setup lang="ts">
import { computed } from 'vue';
import type { AdminWorld, PlayersAndBots } from '@orions-frontier/shared';
import AdminBlock from './AdminBlock.vue';
import BarChart from './BarChart.vue';
import { NEUTRAL_COLOR, OWNER_SERIES, shareRows, type BarRow } from './chart.js';
import { formatCount, formatDay } from './format.js';

// Where they live: sectors and stations.
const { sectors, stations } = defineProps<{
  sectors: AdminWorld['sectors'];
  stations: AdminWorld['stations'];
}>();

const SECTOR_SERIES = [{ label: 'Sectors', color: NEUTRAL_COLOR }];
const SHARE_HEAD = ['Share'];
const inhabitants = computed(() => shareRows(sectors.inhabitants, 'Neither'));
const byStations = computed(() =>
  sectors.byStations.map(({ stations: count, sectors: value }): BarRow => ({
    key: String(count),
    label: String(count),
    values: [value],
    extras: [],
  }))
);
const unlocked = computed(() =>
  sectors.unlocked.map(({ week, sectors: value }): BarRow => ({
    key: week,
    label: formatDay(week),
    values: [value],
    extras: [],
  }))
);

const row = (key: string, label: string, split: PlayersAndBots): BarRow => ({
  key,
  label,
  values: [split.players, split.bots],
  extras: [],
});
const stationRows = computed(() => [
  row('active', 'Active', stations.active),
  row('destroyed', 'Destroyed', stations.destroyed),
]);
const militaryRows = computed(() => [
  row('attacked', 'Attacks on their way, by who is attacked', stations.attacked),
  row('fleets', 'Stationed fleets, by owner', stations.garrisons.fleets),
  row('ships', 'Ships in them, by owner', stations.garrisons.ships),
]);
</script>

<template>
  <AdminBlock :title="`Unlocked sectors: ${formatCount(sectors.inhabitants.total)}`">
    <router-link
      to="/admin/world/sectors"
      class="self-start text-[13px] text-ui-cyan hover:underline"
    >
      All sectors ›
    </router-link>
    <p class="text-[13px]">
      Station slots: {{ formatCount(sectors.slots.free) }} free, taken by players
      {{ formatCount(sectors.slots.taken.players) }}, by bots
      {{ formatCount(sectors.slots.taken.bots) }}.
    </p>
    <div class="grid items-start gap-6 xl:grid-cols-3">
      <BarChart
        :rows="inhabitants"
        :series="SECTOR_SERIES"
        label-head="Stations of"
        :extra-heads="SHARE_HEAD"
      />
      <BarChart :rows="byStations" :series="SECTOR_SERIES" label-head="Active stations" />
      <BarChart :rows="unlocked" :series="SECTOR_SERIES" label-head="Unlocked in the week from" />
    </div>
  </AdminBlock>
  <AdminBlock title="Stations" note="“Destroyed” includes the stations of closed accounts.">
    <div class="grid items-start gap-6 xl:grid-cols-2">
      <BarChart :rows="stationRows" :series="OWNER_SERIES" label-head="Stations" />
      <BarChart :rows="militaryRows" :series="OWNER_SERIES" label-head="Military" />
    </div>
  </AdminBlock>
</template>
