<script setup lang="ts">
import { computed } from 'vue';
import type { LocationQuery } from 'vue-router';
import { entriesOf, type AdminContracts, type ResourceMap } from '@orions-frontier/shared';
import { apiClient } from '../../shared/api/api-client.js';
import { describeReward, describeTarget } from '../../shared/lib/contract-text.js';
import { resourceName } from '../../shared/lib/resources.js';
import AdminBlock from './AdminBlock.vue';
import { formatCount, formatDate, formatDateTime } from './format.js';
import { useLoader } from './loader.js';
import LoadPanel from './LoadPanel.vue';
import { playerPath } from './players-query.js';

const { query } = defineProps<{ query: LocationQuery }>();
const contracts = useLoader(
  () => null,
  () => apiClient.get<AdminContracts>('/admin/contracts')
);

const days = computed(() => contracts.state.data?.days ?? []);
/** The index of the day; an unknown one in the address shows today. */
const shownDay = computed(() => Math.max(0, days.value.indexOf(String(query['day'] ?? ''))));
const tabs = computed(() =>
  days.value.map((day, index) => ({
    day,
    label: index === 0 ? 'Today' : formatDate(day),
    active: index === shownDay.value,
    to: { query: { ...query, day } },
  }))
);

const minedText = (mined: ResourceMap) =>
  entriesOf(mined)
    .map(([key, perHour]) => `${formatCount(Math.round(perHour))} ${resourceName(key)}`)
    .join(', ');
const players = computed(() =>
  (contracts.state.data?.players ?? []).map((player) => ({
    id: player.id,
    name: player.name,
    note: [
      `Influence ${formatCount(player.influence)}`,
      `measured at ${formatCount(Math.round(player.income))} per hour${player.incomeIsFloor ? ' (the least for this Influence)' : ''}`,
      `mines per hour: ${minedText(player.minedPerHour) || 'nothing'}`,
    ].join(' · '),
    offers: (player.offers[shownDay.value] ?? []).map((offer) => ({
      ...describeTarget(offer.target, offer.station),
      effort: `${offer.effort.toFixed(1)} h`,
      hours: `${offer.hours} h`,
      reward: describeReward(offer.reward),
      value: formatCount(offer.value),
    })),
  }))
);
</script>

<template>
  <header class="flex flex-wrap items-center gap-x-6 gap-y-2">
    <h1 class="text-xl font-semibold text-ui-bright">Orion Relay</h1>
    <nav class="flex gap-1.5" aria-label="Day">
      <router-link
        v-for="tab in tabs"
        :key="tab.day"
        :to="tab.to"
        class="ui-tab flex items-center"
        :class="{ 'ui-tab-active': tab.active }"
        :aria-current="tab.active ? 'true' : undefined"
      >
        {{ tab.label }}
      </router-link>
    </nav>
    <p v-if="contracts.state.data" class="ml-auto text-[13px] text-ui-muted">
      As of {{ formatDateTime(contracts.state.data.computedAt) }}, renewed every 5 minutes.
    </p>
  </header>
  <p class="text-[13px] text-ui-muted">
    What the Relay would offer the players of the last 7 days if it drew now. Their real offers were
    drawn when they first came by that day, so they can differ. Effort is hours of the player's own
    income, the reward is worth half of it.
  </p>
  <LoadPanel :loader="contracts">
    <p v-if="players.length === 0" class="ui-card text-ui-muted">
      No player with a station was here in the last 7 days.
    </p>
    <div class="flex flex-col gap-4">
      <AdminBlock
        v-for="player in players"
        :key="player.id"
        :title="player.name"
        :note="player.note"
      >
        <router-link
          :to="playerPath(player.id)"
          class="self-start text-[13px] text-ui-cyan hover:underline"
        >
          Open player ›
        </router-link>
        <p v-if="player.offers.length === 0" class="text-ui-muted">Nothing fits this player.</p>
        <table v-else class="w-full table-fixed border-collapse text-left text-[13px]">
          <thead class="text-xs text-ui-muted">
            <tr>
              <th class="w-24 pb-1 font-normal" scope="col">Kind</th>
              <th class="pb-1 font-normal" scope="col">Contract</th>
              <th class="pb-1 font-normal" scope="col">Reward</th>
              <th class="w-20 pb-1 text-right font-normal" scope="col">Value</th>
              <th class="w-20 pb-1 text-right font-normal" scope="col">Effort</th>
              <th class="w-20 pb-1 text-right font-normal" scope="col">Time</th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="(offer, index) in player.offers"
              :key="index"
              class="border-t border-ui-line align-top"
            >
              <td class="py-1.5">{{ offer.kind }}</td>
              <td class="py-1.5 pr-4">
                {{ offer.text }}
                <span v-if="offer.note" class="block text-ui-muted">{{ offer.note }}</span>
              </td>
              <td class="py-1.5">
                {{ offer.reward.text }}
                <span v-if="offer.reward.note" class="block text-ui-muted">
                  {{ offer.reward.note }}
                </span>
              </td>
              <td class="ui-num py-1.5 text-right">{{ offer.value }}</td>
              <td class="ui-num py-1.5 text-right">{{ offer.effort }}</td>
              <td class="ui-num py-1.5 text-right">{{ offer.hours }}</td>
            </tr>
          </tbody>
        </table>
      </AdminBlock>
    </div>
  </LoadPanel>
</template>
