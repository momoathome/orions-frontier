<script setup lang="ts">
import { computed } from 'vue';
import {
  AsteroidSizeSchema,
  flightKinds,
  minerPhases,
  resourceKeys,
  type AdminWorld,
  type MinerPhase,
  type PlayersAndBots,
} from '@orions-frontier/shared';
import { resourceName } from '../../shared/lib/resources.js';
import AdminBlock from './AdminBlock.vue';
import BarChart from './BarChart.vue';
import { OWNER_SERIES, type BarRow } from './chart.js';
import { flightLabel, formatCount, typeLabel } from './format.js';
import MinedTable from './MinedTable.vue';
import { flightsLink } from './world-query.js';

// What moves and what is mined: flights, asteroids, salvage, miners.
const { world } = defineProps<{ world: AdminWorld }>();

const sum = ({ players, bots }: PlayersAndBots) => players + bots;
const pair = ({ players, bots }: PlayersAndBots) =>
  `${formatCount(players)} / ${formatCount(bots)}`;
const row = (key: string, label: string, split: PlayersAndBots): BarRow => ({
  key,
  label,
  values: [split.players, split.bots],
  extras: [],
});

const FLIGHT_HEADS = ['Out', 'Back', 'Ships out', 'Ships back'];
const flights = computed(() =>
  flightKinds.map((kind): BarRow => {
    const { out, back } = world.flights[kind];
    return {
      key: kind,
      label: flightLabel(kind),
      to: flightsLink({ kind }),
      values: [out.flights.players + back.flights.players, out.flights.bots + back.flights.bots],
      extras: [pair(out.flights), pair(back.flights), pair(out.ships), pair(back.ships)],
    };
  })
);
const flightCount = computed(() =>
  flightKinds
    .map((kind) => sum(world.flights[kind].out.flights) + sum(world.flights[kind].back.flights))
    .reduce((total, count) => total + count, 0)
);

const sizes = computed(() => [
  ...AsteroidSizeSchema.options.map((size) => ({
    key: size,
    label: typeLabel(size),
    objects: world.asteroids.sizes[size],
  })),
  { key: 'total', label: 'All sizes', objects: world.asteroids.total },
]);
const mined = computed(() => world.asteroids.total.total - world.asteroids.total.neither);
const SALVAGE = [
  { key: 'debris', label: 'Debris fields' },
  { key: 'freighter', label: 'Freighters' },
  { key: 'ruin', label: 'Ruins' },
  { key: 'megastructure', label: 'Megastructures' },
] as const;
const salvage = computed(() =>
  SALVAGE.map((kind) => ({ ...kind, objects: world.salvage[kind.key] }))
);

const PHASE_LABEL: Record<MinerPhase, string> = {
  out: 'Flying out',
  working: 'Working',
  back: 'Flying back',
};
const assigned = computed(() => [
  row('asteroids', 'On asteroids', world.miners.onAsteroids),
  row('salvage', 'On salvage', world.miners.onSalvage),
]);
const phases = computed(() =>
  minerPhases.map((phase) => row(phase, PHASE_LABEL[phase], world.miners.phases[phase]))
);
const loads = computed(() =>
  resourceKeys.map((key) => row(key, resourceName(key), world.miners.loads[key]))
);
</script>

<template>
  <AdminBlock
    :title="`Flights under way: ${formatCount(flightCount)}`"
    note="Out, back and ships as players / bots. A kind opens its list."
  >
    <BarChart
      :rows="flights"
      :series="OWNER_SERIES"
      label-head="Kind"
      :extra-heads="FLIGHT_HEADS"
    />
  </AdminBlock>
  <AdminBlock
    id="world-asteroids"
    :title="`Asteroids mined: ${formatCount(mined)} of ${formatCount(world.asteroids.total.total)}`"
    note="By who has miners assigned to them, on their way included."
  >
    <MinedTable :kinds="sizes" label-head="Size" />
    <p class="text-[13px] text-ui-muted">
      Mined out and gone since counting began:
      {{ formatCount(world.asteroids.minedOut.asteroids) }} asteroids with
      {{ formatCount(world.asteroids.minedOut.units) }} units.
    </p>
  </AdminBlock>
  <AdminBlock title="Salvage" note="By who has miners assigned to it.">
    <MinedTable :kinds="salvage" label-head="Kind" />
  </AdminBlock>
  <AdminBlock
    title="Miners"
    note="Assigned ships. The loads are the units on board, those of groups still working included."
  >
    <div class="grid items-start gap-6 xl:grid-cols-3">
      <BarChart :rows="assigned" :series="OWNER_SERIES" label-head="Assigned" />
      <BarChart :rows="phases" :series="OWNER_SERIES" label-head="Doing now" />
      <BarChart :rows="loads" :series="OWNER_SERIES" label-head="Loads" />
    </div>
  </AdminBlock>
</template>
