<script setup lang="ts">
import { computed, shallowRef } from 'vue';
import { useRouter, type LocationQuery } from 'vue-router';
import {
  flightKinds,
  FlightKindSchema,
  FlightOwnerSchema,
  type AdminFlightFilters,
  type AdminFlightPage,
} from '@orions-frontier/shared';
import ActiveFilters from './ActiveFilters.vue';
import FlightList from './FlightList.vue';
import { flightLabel } from './format.js';
import { flightsLink, parseFlightQuery } from './world-query.js';

const { query } = defineProps<{ query: LocationQuery }>();
const router = useRouter();

const shown = computed(() => parseFlightQuery(query));
const KINDS = flightKinds.map((kind) => ({ kind, label: flightLabel(kind) }));
const linkWith = (change: AdminFlightFilters) => flightsLink({ ...shown.value.filters, ...change });
const kind = computed({
  get: () => shown.value.filters.kind ?? '',
  set: (value) => void router.push(linkWith({ kind: FlightKindSchema.safeParse(value).data })),
});
const owner = computed({
  get: () => shown.value.filters.owner ?? '',
  set: (value) => void router.push(linkWith({ owner: FlightOwnerSchema.safeParse(value).data })),
});
const failing = computed({
  get: () => shown.value.filters.failing ?? false,
  set: (value) => void router.push(linkWith({ failing: value || undefined })),
});
const openPage = (page: number) => router.push(flightsLink(shown.value.filters, page));

const loaded = shallowRef<AdminFlightPage | null>(null);
const sectorLabel = computed(() => {
  const sector = loaded.value?.sector;
  return sector ? `Sector ${sector.sectorX}, ${sector.sectorY}` : 'One sector';
});
const activeFilters = computed(() => {
  const { filters } = shown.value;
  return [
    ...(filters.kind
      ? [{ label: `Kind: ${flightLabel(filters.kind)}`, to: linkWith({ kind: undefined }) }]
      : []),
    ...(filters.owner
      ? [
          {
            label: filters.owner === 'players' ? 'Of players' : 'Of bots',
            to: linkWith({ owner: undefined }),
          },
        ]
      : []),
    ...(filters.sectorId
      ? [{ label: sectorLabel.value, to: linkWith({ sectorId: undefined }) }]
      : []),
    ...(filters.failing
      ? [{ label: 'Failed to settle', to: linkWith({ failing: undefined }) }]
      : []),
  ];
});
</script>

<template>
  <router-link to="/admin/world" class="self-start text-[13px] text-ui-muted hover:text-ui-text">
    ← World & bots
  </router-link>
  <h1 class="text-xl font-semibold text-ui-bright">Flights under way</h1>
  <div class="flex flex-wrap items-center gap-x-5 gap-y-2 text-[13px] text-ui-muted">
    <label class="flex items-center gap-2">
      Kind
      <select v-model="kind" class="ui-input w-44">
        <option value="">All</option>
        <option v-for="option in KINDS" :key="option.kind" :value="option.kind">
          {{ option.label }}
        </option>
      </select>
    </label>
    <label class="flex items-center gap-2">
      Owner
      <select v-model="owner" class="ui-input w-44">
        <option value="">Players and bots</option>
        <option value="players">Players</option>
        <option value="bots">Bots</option>
      </select>
    </label>
    <label class="flex items-center gap-2">
      <input v-model="failing" type="checkbox" />
      Only those that failed to settle
    </label>
  </div>
  <ActiveFilters :filters="activeFilters" />
  <p class="text-[13px] text-ui-muted">
    As of now, next arrival first.
    <template v-if="failing">
      Flights with at least one failed settlement, your own included.
    </template>
    <template v-else
      >Groups working at their asteroid are no flights; your own are left out.</template
    >
  </p>
  <FlightList
    :filters="shown.filters"
    :page="shown.page"
    @page="openPage"
    @loaded="(list) => (loaded = list)"
  />
</template>
