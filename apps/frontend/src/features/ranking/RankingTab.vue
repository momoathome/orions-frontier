<script setup lang="ts">
import { computed, ref } from 'vue';
import type { InfluenceBreakdown } from '@orions-frontier/shared';
import { MessageButton } from '../messages/index.js';
import { useRankingStore } from './store.js';

defineEmits<{ focus: [position: { x: number; y: number }] }>();

const rankingStore = useRankingStore();
void rankingStore.refreshRanking(true);
const ranking = computed(() => rankingStore.state.ranking);
const view = ref<'players' | 'alliances'>('players');

// The own row is pinned below the list when the player is outside the top entries.
const meOutsideTop = computed(() => {
  const value = ranking.value;
  if (!value?.me) return null;
  return value.top.some((entry) => entry.userId === value.me?.userId) ? null : value.me;
});

// Only the own row has a breakdown; the server keeps other players' split private.
const breakdownRows = (influence: InfluenceBreakdown) => [
  ['Buildings', influence.buildings],
  ['Research', influence.research],
  ['Defense', influence.defense],
  ['Fleet', influence.fleet],
];
</script>

<template>
  <div class="flex flex-col text-sm">
    <div v-if="ranking" class="mb-3 flex gap-1.5" role="tablist" aria-label="Ranking">
      <button
        v-for="option in ['players', 'alliances'] as const"
        :key="option"
        type="button"
        role="tab"
        class="ui-btn h-7 px-3 text-xs capitalize"
        :class="view === option ? 'ui-btn-primary' : ''"
        :aria-selected="view === option"
        @click="view = option"
      >
        {{ option }}
      </button>
    </div>
    <template v-if="ranking && view === 'alliances'">
      <p v-if="ranking.alliances.length === 0" class="text-ui-muted">No alliance ranked yet.</p>
      <table v-else class="w-full border-collapse text-left">
        <thead class="text-left text-xs uppercase tracking-[0.08em] text-ui-dim">
          <tr>
            <th class="w-12 pb-1 pl-3 font-normal">#</th>
            <th class="pb-1 font-normal">Alliance</th>
            <th class="w-20 pb-1 text-right font-normal">Members</th>
            <th class="w-24 pb-1 text-right font-normal">Average</th>
            <th class="w-24 pb-1 pr-3 text-right font-normal">Influence</th>
          </tr>
        </thead>
        <tbody>
          <tr
            v-for="entry in ranking.alliances"
            :key="entry.allianceId"
            class="border-t border-ui-line text-ui-text"
          >
            <td class="py-2 pl-3 tabular-nums text-ui-muted">{{ entry.rank }}</td>
            <td class="py-2">
              <span class="text-violet-300">[{{ entry.tag }}]</span> {{ entry.name }}
            </td>
            <td class="py-2 text-right tabular-nums">{{ entry.members }}</td>
            <td class="py-2 text-right tabular-nums">{{ entry.averageInfluence }}</td>
            <td class="py-2 pr-3 text-right tabular-nums">{{ entry.influence }}</td>
          </tr>
        </tbody>
      </table>
    </template>
    <template v-else-if="ranking">
      <div class="mb-3 flex items-baseline justify-between text-ui-muted">
        <span class="text-xs uppercase tracking-[0.08em]">Server ranking by influence</span>
        <span v-if="ranking.me" class="tabular-nums">
          Your rank <span class="text-ui-cyan">#{{ ranking.me.rank }}</span> of
          {{ ranking.totalPlayers }}
        </span>
        <span v-else>Found a station to enter the ranking</span>
      </div>
      <table class="w-full border-collapse text-left">
        <thead class="text-left text-xs uppercase tracking-[0.08em] text-ui-dim">
          <tr>
            <th class="w-12 pb-1 pl-3 font-normal">#</th>
            <th class="pb-1 font-normal">Commander</th>
            <th class="w-20 pb-1 text-right font-normal">Stations</th>
            <th class="w-24 pb-1 pr-3 text-right font-normal">Influence</th>
          </tr>
        </thead>
        <tbody>
          <tr
            v-for="entry in [...ranking.top, ...(meOutsideTop ? [meOutsideTop] : [])]"
            :key="entry.userId"
            class="border-t border-ui-line"
            :class="
              entry.userId === ranking.me?.userId ? 'bg-cyan-500/10 text-cyan-200' : 'text-ui-text'
            "
          >
            <td class="py-2 pl-3 tabular-nums text-ui-muted">{{ entry.rank }}</td>
            <td class="py-2 text-left">
              <button
                type="button"
                class="hover:text-cyan-200 hover:underline"
                :title="`${entry.username} auf der Karte zeigen`"
                @click="$emit('focus', { x: entry.x, y: entry.y })"
              >
                <span v-if="entry.allianceTag" class="text-violet-300"
                  >[{{ entry.allianceTag }}]</span
                >
                {{ entry.username }}
              </button>
              <span
                v-if="entry.ownerType === 'bot'"
                class="ml-1 text-xs uppercase tracking-[0.08em] text-emerald-300/60"
                >bot</span
              >
              <MessageButton
                v-else-if="entry.userId !== ranking.me?.userId"
                class="ml-1"
                :user-id="entry.userId"
                :username="entry.username"
              />
            </td>
            <td class="py-2 text-right tabular-nums">{{ entry.stationCount }}</td>
            <td class="py-2 pr-3 text-right tabular-nums">
              <span
                v-if="entry.userId === ranking.me?.userId"
                class="group relative cursor-help underline decoration-dotted underline-offset-4 outline-none"
                tabindex="0"
                aria-describedby="own-influence-breakdown"
              >
                {{ entry.influence }}
                <span
                  id="own-influence-breakdown"
                  role="tooltip"
                  class="pointer-events-none absolute bottom-0 right-full z-10 mr-3 hidden w-44 rounded border border-ui-line bg-ui-panel px-3 py-2 text-left text-xs text-ui-text no-underline shadow-lg group-hover:block group-focus:block"
                >
                  <span
                    v-for="[label, value] in breakdownRows(ranking.me.breakdown)"
                    :key="label"
                    class="flex justify-between gap-4"
                  >
                    <span class="text-ui-muted">{{ label }}</span>
                    <span class="tabular-nums">{{ value }}</span>
                  </span>
                </span>
              </span>
              <template v-else>{{ entry.influence }}</template>
            </td>
          </tr>
        </tbody>
      </table>
    </template>
  </div>
</template>
