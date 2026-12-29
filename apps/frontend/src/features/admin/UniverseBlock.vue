<script setup lang="ts">
import { computed } from 'vue';
import { flightKinds, type AdminOverview, type OwnerShare } from '@orions-frontier/shared';
import AdminBlock from './AdminBlock.vue';
import BarChart from './BarChart.vue';
import { BOTS_COLOR, NEUTRAL_COLOR, PLAYERS_COLOR, type BarRow } from './chart.js';
import { flightLabel, formatCount } from './format.js';

const { universe } = defineProps<{ universe: AdminOverview['universe'] }>();

const FLIGHT_SERIES = [
  { label: 'Players', color: PLAYERS_COLOR },
  { label: 'Bots', color: BOTS_COLOR },
];
const flights = computed(() =>
  flightKinds.map((kind): BarRow => {
    const { flights: count, ships } = universe.flights[kind];
    return {
      key: kind,
      label: flightLabel(kind),
      values: [count.players, count.bots],
      extras: [`${formatCount(ships.players)} / ${formatCount(ships.bots)}`],
    };
  })
);
const flightCount = computed(() =>
  flights.value.flatMap((row) => row.values).reduce((sum, value) => sum + value, 0)
);

const shareRows = (
  { total, playersOnly, botsOnly, both, neither }: OwnerShare,
  neitherLabel: string
): BarRow[] =>
  [
    { key: 'players', label: 'Players only', value: playersOnly },
    { key: 'bots', label: 'Bots only', value: botsOnly },
    { key: 'both', label: 'Both', value: both },
    { key: 'neither', label: neitherLabel, value: neither },
  ].map(({ value, ...row }) => ({
    ...row,
    values: [value],
    extras: [total > 0 ? `${((value / total) * 100).toFixed(1)}%` : '–'],
  }));
const SHIPS_HEAD = ['Ships'];
const SHARE_HEAD = ['Share'];
const ASTEROID_SERIES = [{ label: 'Asteroids', color: NEUTRAL_COLOR }];
const SECTOR_SERIES = [{ label: 'Sectors', color: NEUTRAL_COLOR }];
const asteroidRows = computed(() => shareRows(universe.asteroids, 'Nobody'));
const sectorRows = computed(() => shareRows(universe.sectors, 'Neither'));
const mined = computed(() => universe.asteroids.total - universe.asteroids.neither);
</script>

<template>
  <div class="grid grid-cols-2 gap-4 xl:grid-cols-3">
    <AdminBlock
      class="max-xl:col-span-2"
      :title="`Flights under way: ${formatCount(flightCount)}`"
      note="Out and back; ships as players / bots."
    >
      <BarChart
        :rows="flights"
        :series="FLIGHT_SERIES"
        label-head="Kind"
        :extra-heads="SHIPS_HEAD"
      />
    </AdminBlock>
    <AdminBlock
      :title="`Asteroids mined: ${formatCount(mined)} of ${formatCount(universe.asteroids.total)}`"
      note="By who has miners assigned to them."
    >
      <BarChart
        :rows="asteroidRows"
        :series="ASTEROID_SERIES"
        label-head="Mined by"
        :extra-heads="SHARE_HEAD"
      />
    </AdminBlock>
    <AdminBlock
      :title="`Unlocked sectors: ${formatCount(universe.sectors.total)}`"
      note="By whose stations stand in them."
    >
      <BarChart
        :rows="sectorRows"
        :series="SECTOR_SERIES"
        label-head="Stations of"
        :extra-heads="SHARE_HEAD"
      />
    </AdminBlock>
  </div>
</template>
