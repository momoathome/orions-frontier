<script setup lang="ts">
import { computed, ref, shallowRef } from 'vue';
import type { Ranking, RankingOwners } from '@orions-frontier/shared';
import { guarded } from '../../shared/lib/live.js';
import UiModal from '../../shared/ui/UiModal.vue';
import { MessageButton } from '../messages/index.js';
import { useRankingStore } from './store.js';

/** The table scrolls; the own standing beside it, or above it in a narrow window, always shows. */
const emit = defineEmits<{ close: []; focus: [position: { x: number; y: number }] }>();

const rankingStore = useRankingStore();
void rankingStore.refreshRanking(true);
const OWNERS: Record<RankingOwners, string> = { all: 'All', players: 'Players', bots: 'Bots' };
const owners = ref<RankingOwners>('all');
/** The ranking of the players or bots among themselves; null while it loads. */
const filtered = shallowRef<Ranking | null>(null);
const ranking = computed(() =>
  owners.value === 'all' ? rankingStore.state.ranking : filtered.value
);
const show = (next: RankingOwners) => {
  owners.value = next;
  filtered.value = null;
  if (next === 'all') return;
  void guarded(async () => {
    const loaded = await rankingStore.fetchRanking(next);
    // Another filter may have been picked meanwhile.
    if (owners.value === next) filtered.value = loaded;
  });
};
const VIEWS = { players: 'Commanders', alliances: 'Alliances' };
const view = ref<keyof typeof VIEWS>('players');

const me = computed(() => ranking.value?.me ?? null);
/** The top entries, and the own row below them for a player further down. */
const players = computed(() => {
  const top = ranking.value?.top ?? [];
  const own = me.value;
  return own && !top.some((entry) => entry.userId === own.userId) ? [...top, own] : top;
});
const myAlliance = computed(() => ranking.value?.myAlliance ?? null);
const alliances = computed(() => {
  const top = ranking.value?.alliances ?? [];
  const own = myAlliance.value?.entry;
  return own && !top.some((entry) => entry.allianceId === own.allianceId) ? [...top, own] : top;
});

const format = (value: number) => value.toLocaleString('en-US');
// Only the own row has a breakdown; the server keeps other players' split private.
const breakdown = computed(() => {
  const own = me.value;
  if (!own) return [];
  const { buildings, research, defense, fleet } = own.breakdown;
  const rows = [
    { label: 'Buildings', value: buildings },
    { label: 'Research', value: research },
    { label: 'Defense', value: defense },
    { label: 'Fleet', value: fleet },
  ];
  const most = Math.max(1, ...rows.map((row) => row.value));
  return rows.map((row) => ({ ...row, percent: (row.value / most) * 100 }));
});
const MEDALS = ['text-ui-amber', 'text-ui-bright', 'text-ui-orange'];
const rankClass = (rank: number) => MEDALS[rank - 1] ?? 'text-ui-muted';
</script>

<template>
  <UiModal title="Ranking" size="lg" steady flush @close="emit('close')">
    <template #nav>
      <nav class="flex flex-wrap justify-between gap-1 pt-3" aria-label="Ranking">
        <span class="flex gap-1">
          <button
            v-for="(label, key) in VIEWS"
            :key="key"
            type="button"
            class="ui-tab"
            :class="{ 'ui-tab-active': view === key }"
            :aria-pressed="view === key"
            @click="view = key"
          >
            {{ label }}
          </button>
        </span>
        <span class="flex gap-1" role="group" aria-label="Who is ranked">
          <button
            v-for="(label, key) in OWNERS"
            :key="key"
            type="button"
            class="ui-tab"
            :class="{ 'ui-tab-active': owners === key }"
            :aria-pressed="owners === key"
            @click="show(key)"
          >
            {{ label }}
          </button>
        </span>
      </nav>
    </template>

    <p v-if="ranking === null" class="ui-late m-auto text-ui-muted" role="status">
      Loading ranking…
    </p>
    <div v-else class="ranking">
      <!-- A new tab starts at the top. -->
      <div
        :key="`${view} ${owners}`"
        class="table-area"
        tabindex="0"
        role="region"
        :aria-label="`${VIEWS[view]} by influence`"
      >
        <table v-if="view === 'players'">
          <thead>
            <tr>
              <th class="rank">#</th>
              <th>Commander</th>
              <th class="figure">Stations</th>
              <th class="figure">Influence</th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="entry in players"
              :key="entry.userId"
              :class="{ own: entry.userId === me?.userId }"
            >
              <td class="rank ui-num" :class="rankClass(entry.rank)">{{ entry.rank }}</td>
              <td>
                <span class="flex min-w-0 items-center gap-2">
                  <button
                    type="button"
                    class="name ui-touch hover:text-ui-cyan hover:underline"
                    :title="`Show ${entry.username} on the map`"
                    @click="emit('focus', { x: entry.x, y: entry.y })"
                  >
                    <span v-if="entry.allianceTag" class="text-violet-300"
                      >[{{ entry.allianceTag }}]</span
                    >
                    {{ entry.username }}
                  </button>
                  <span v-if="entry.ownerType === 'bot'" class="bot">Bot</span>
                  <MessageButton
                    v-else-if="entry.userId !== me?.userId"
                    :user-id="entry.userId"
                    :username="entry.username"
                  />
                </span>
              </td>
              <td class="figure ui-num">{{ format(entry.stationCount) }}</td>
              <td class="figure ui-num text-ui-bright">{{ format(entry.influence) }}</td>
            </tr>
          </tbody>
        </table>

        <p v-else-if="alliances.length === 0" class="p-5 text-ui-muted">No alliance ranked yet.</p>
        <table v-else>
          <thead>
            <tr>
              <th class="rank">#</th>
              <th>Alliance</th>
              <th class="figure">Members</th>
              <th class="figure">Average</th>
              <th class="figure">Influence</th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="entry in alliances"
              :key="entry.allianceId"
              :class="{ own: entry.allianceId === myAlliance?.entry.allianceId }"
            >
              <td class="rank ui-num" :class="rankClass(entry.rank)">{{ entry.rank }}</td>
              <td>
                <span class="name">
                  <span class="text-violet-300">[{{ entry.tag }}]</span> {{ entry.name }}
                  <span v-if="entry.ownerType === 'bot'" class="bot">Bots</span>
                </span>
              </td>
              <td class="figure ui-num">{{ format(entry.members) }}</td>
              <td class="figure ui-num">{{ format(entry.averageInfluence) }}</td>
              <td class="figure ui-num text-ui-bright">{{ format(entry.influence) }}</td>
            </tr>
          </tbody>
        </table>
      </div>

      <aside v-if="view === 'players'" class="standing" aria-label="Your standing">
        <template v-if="me">
          <div class="headline">
            <h3 class="ui-label">Your rank</h3>
            <p class="flex items-baseline gap-2">
              <span class="ui-num text-3xl leading-tight font-semibold text-ui-cyan"
                >#{{ me.rank }}</span
              >
              <span class="text-ui-muted">of {{ format(ranking.totalPlayers) }}</span>
            </p>
          </div>
          <div class="headline">
            <h3 class="ui-label">Influence</h3>
            <p class="ui-num text-xl leading-tight text-ui-bright">{{ format(me.influence) }}</p>
          </div>
          <dl class="breakdown">
            <div v-for="row in breakdown" :key="row.label">
              <dt>{{ row.label }}</dt>
              <dd class="ui-num text-ui-bright">{{ format(row.value) }}</dd>
              <dd class="ui-bar" aria-hidden="true">
                <div class="h-full rounded-full bg-ui-cyan" :style="{ width: `${row.percent}%` }" />
              </dd>
            </div>
          </dl>
          <p class="hint">Only you see how your influence is made up.</p>
        </template>
        <p v-else class="text-ui-muted">
          {{
            owners === 'bots'
              ? 'The bots among themselves, without you.'
              : 'Found a station to enter the ranking.'
          }}
        </p>
      </aside>

      <aside v-else class="standing" aria-label="Your alliance">
        <template v-if="myAlliance">
          <div class="headline min-w-0">
            <h3 class="ui-label">Your alliance</h3>
            <p class="flex items-baseline gap-2">
              <span class="ui-num text-3xl leading-tight font-semibold text-ui-cyan"
                >#{{ myAlliance.entry.rank }}</span
              >
              <span class="truncate text-ui-muted">{{ myAlliance.entry.name }}</span>
            </p>
          </div>
          <div class="headline">
            <h3 class="ui-label">Influence</h3>
            <p class="ui-num text-xl leading-tight text-ui-bright">
              {{ format(myAlliance.entry.influence) }}
            </p>
          </div>
          <ol class="members" aria-label="Members by influence">
            <li v-for="member in myAlliance.members" :key="member.userId">
              <span class="truncate" :class="{ 'text-ui-cyan': member.userId === me?.userId }">{{
                member.username
              }}</span>
              <span class="ui-num text-ui-bright">{{ format(member.influence) }}</span>
            </li>
          </ol>
        </template>
        <p v-else class="text-ui-muted">
          {{
            owners === 'bots'
              ? 'Bots form alliances only among themselves.'
              : 'Join or found an alliance to rank together.'
          }}
        </p>
      </aside>
    </div>
  </UiModal>
</template>

<style scoped>
.ranking {
  flex: 1;
  min-height: 0;
  display: grid;
  grid-template: minmax(0, 1fr) / minmax(0, 1fr) 300px;
}
.table-area {
  overflow-y: auto;
  outline-offset: -2px;
}
table {
  width: 100%;
  table-layout: fixed;
  /* Collapsed borders would scroll away from under the sticky head. */
  border-collapse: separate;
  border-spacing: 0;
  text-align: left;
}
th {
  position: sticky;
  top: 0;
  z-index: 1;
  height: 40px;
  font-size: 12px;
  font-weight: 400;
  color: var(--color-ui-muted);
  background: var(--color-ui-panel);
  border-bottom: 1px solid var(--color-ui-line-strong);
}
td {
  height: 44px;
  border-bottom: 1px solid var(--color-ui-line);
}
tbody tr:hover {
  background: var(--color-ui-card);
}
tbody tr.own {
  color: var(--color-ui-cyan);
  background: color-mix(in srgb, var(--color-ui-cyan) 10%, transparent);
}
.rank {
  width: 72px;
  padding-left: 20px;
}
.figure {
  width: 108px;
  text-align: right;
}
.figure:last-child {
  width: 128px;
  padding-right: 20px;
}
.name {
  min-width: 0;
  overflow: hidden;
  text-align: left;
  text-overflow: ellipsis;
  white-space: nowrap;
}
/* Like the mark beside a name on the map: what it is, not who. */
.bot {
  border: 1px solid var(--color-ui-line-strong);
  border-radius: 4px;
  padding-inline: 6px;
  font-size: 11px;
  color: var(--color-ui-muted);
}
td > .name {
  display: block;
}
.standing {
  display: flex;
  flex-direction: column;
  gap: 20px;
  padding: 20px;
  overflow-y: auto;
  border-left: 1px solid var(--color-ui-line);
  background: color-mix(in srgb, var(--color-ui-card) 35%, transparent);
}
.breakdown {
  display: flex;
  flex-direction: column;
  gap: 14px;
}
.breakdown > div {
  display: grid;
  grid-template-columns: 1fr auto;
  gap: 6px 12px;
}
.breakdown dt {
  color: var(--color-ui-soft);
}
.breakdown .ui-bar {
  grid-column: span 2;
}
.hint {
  font-size: 13px;
  color: var(--color-ui-muted);
}
.members {
  display: flex;
  flex-direction: column;
}
.members > li {
  display: flex;
  justify-content: space-between;
  gap: 12px;
  padding-block: 8px;
  border-top: 1px solid var(--color-ui-line);
}
/* No room beside the table: the own standing becomes a strip above it. */
@container window (max-width: 860px) {
  .ranking {
    grid-template: auto minmax(0, 1fr) / minmax(0, 1fr);
  }
  .standing {
    order: -1;
    flex-flow: row wrap;
    align-items: center;
    gap: 10px 28px;
    padding-block: 12px;
    border-left: 0;
    border-bottom: 1px solid var(--color-ui-line);
  }
  .breakdown {
    flex: 1;
    flex-direction: row;
    gap: 16px;
  }
  .breakdown > div {
    flex: 1;
    grid-template-columns: auto;
    gap: 2px;
    font-size: 13px;
  }
  .breakdown .ui-bar {
    grid-column: auto;
  }
  .hint,
  .members {
    display: none;
  }
}
@container window (max-width: 560px) {
  .breakdown {
    display: none;
  }
  .rank {
    width: 44px;
    padding-left: 14px;
  }
  .figure {
    width: 68px;
  }
  .figure:last-child {
    width: 92px;
    padding-right: 14px;
  }
}
</style>
