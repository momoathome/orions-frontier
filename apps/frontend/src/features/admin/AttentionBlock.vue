<script setup lang="ts">
import type { AdminFeedbackPage, AdminOverview } from '@orions-frontier/shared';
import AdminBlock from './AdminBlock.vue';
import { flightLabel, formatCount, formatDateTime } from './format.js';
import { playerPath } from './players-query.js';

const { attention, feedback } = defineProps<{
  attention: AdminOverview['attention'];
  feedback: AdminFeedbackPage;
}>();
</script>

<template>
  <AdminBlock title="Needs attention">
    <p v-if="attention.count === 0 && feedback.total === 0" class="text-ui-muted">
      <span class="text-ui-green" aria-hidden="true">✓</span> Nothing needs attention
    </p>
    <template v-if="attention.count > 0">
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
    <template v-if="feedback.total > 0">
      <p>
        <span class="text-ui-cyan" aria-hidden="true">●</span>
        Open messages from players: {{ formatCount(feedback.total) }}.
        <router-link to="/admin/feedback" class="text-ui-cyan hover:underline">
          All open messages
        </router-link>
      </p>
      <ul class="text-[13px]" aria-label="Newest open messages">
        <li
          v-for="entry in feedback.entries"
          :key="entry.id"
          class="flex items-baseline gap-4 border-t border-ui-line py-1.5"
        >
          <router-link
            v-if="entry.author.hasPage"
            :to="`${playerPath(entry.author.id)}/account`"
            class="w-40 shrink-0 truncate text-ui-cyan hover:underline"
          >
            {{ entry.author.name }}
          </router-link>
          <span v-else class="w-40 shrink-0 truncate">{{ entry.author.name }}</span>
          <span class="shrink-0 text-ui-muted">{{ formatDateTime(entry.createdAt) }}</span>
          <span class="min-w-0 truncate">{{ entry.body }}</span>
        </li>
      </ul>
    </template>
  </AdminBlock>
</template>
