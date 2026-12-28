<script setup lang="ts">
import type { AdminOverview } from '@orions-frontier/shared';
import AdminBlock from './AdminBlock.vue';
import { flightLabel, formatDateTime } from './format.js';
import { playerPath } from './players-query.js';

const { attention } = defineProps<{ attention: AdminOverview['attention'] }>();
</script>

<template>
  <AdminBlock title="Needs attention">
    <p v-if="attention.count === 0" class="text-ui-muted">
      <span class="text-ui-green" aria-hidden="true">✓</span> Nothing needs attention
    </p>
    <template v-else>
      <p>
        <span class="text-ui-orange" aria-hidden="true">⚠</span>
        Flights that keep failing to settle and need a repair: {{ attention.count }}.
        <span v-if="attention.count > attention.oldest.length" class="text-ui-muted">
          The {{ attention.oldest.length }} oldest:
        </span>
      </p>
      <table class="w-full border-collapse text-left text-[13px]">
        <thead class="text-xs text-ui-muted">
          <tr>
            <th class="pb-1 font-normal" scope="col">Kind</th>
            <th class="pb-1 font-normal" scope="col">Owner</th>
            <th class="pb-1 text-right font-normal" scope="col">Failures</th>
            <th class="pb-1 text-right font-normal" scope="col">Due since</th>
            <th class="pb-1 pl-6 font-normal" scope="col">Id in the log</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="flight in attention.oldest" :key="flight.id" class="border-t border-ui-line">
            <td class="py-1.5">{{ flightLabel(flight.kind) }}</td>
            <td class="py-1.5">
              <router-link
                v-if="flight.owner.role === 'player'"
                :to="playerPath(flight.owner.id)"
                class="text-ui-cyan hover:underline"
              >
                {{ flight.owner.name }}
              </router-link>
              <template v-else>{{ flight.owner.name }} ({{ flight.owner.role }})</template>
            </td>
            <td class="ui-num py-1.5 text-right">{{ flight.failures }}</td>
            <td class="py-1.5 text-right">{{ formatDateTime(flight.dueAt) }}</td>
            <td class="py-1.5 pl-6 font-mono text-xs text-ui-muted">{{ flight.id }}</td>
          </tr>
        </tbody>
      </table>
    </template>
  </AdminBlock>
</template>
