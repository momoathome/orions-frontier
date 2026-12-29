<script setup lang="ts">
import { computed } from 'vue';
import { flightKinds, type AdminWorld } from '@orions-frontier/shared';
import { formatCount } from './format.js';
import { flightsLink } from './world-query.js';

// The figures looked for first, each with the way to its block or list.
const { world } = defineProps<{ world: AdminWorld }>();

const LINK = 'text-ui-cyan hover:underline';
const allFlights = flightsLink({});
const failingFlights = flightsLink({ failing: true });
const flights = computed(() =>
  flightKinds
    .flatMap((kind) => [world.flights[kind].out.flights, world.flights[kind].back.flights])
    .reduce((sum, { players, bots }) => sum + players + bots, 0)
);
const mined = computed(() => world.asteroids.total.total - world.asteroids.total.neither);
</script>

<template>
  <nav class="flex flex-wrap gap-x-8 gap-y-1" aria-label="At a glance">
    <router-link :to="allFlights" :class="LINK">
      Flights under way: {{ formatCount(flights) }} ›
    </router-link>
    <a href="#world-asteroids" :class="LINK">Asteroids being mined: {{ formatCount(mined) }} ↓</a>
    <router-link to="/admin/world/sectors" :class="LINK">
      Unlocked sectors: {{ formatCount(world.sectors.inhabitants.total) }} ›
    </router-link>
    <router-link :to="failingFlights" :class="LINK">
      <span v-if="world.problems.failing > 0" class="text-ui-orange" aria-hidden="true">⚠</span>
      Failing flights: {{ formatCount(world.problems.failing) }} ›
    </router-link>
  </nav>
</template>
