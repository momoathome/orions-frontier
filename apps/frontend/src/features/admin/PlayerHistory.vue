<script setup lang="ts">
import { computed } from 'vue';
import { useRouter, type LocationQuery } from 'vue-router';
import { LogbookEntryTypeSchema, type AdminHistoryEntry } from '@orions-frontier/shared';
import { apiClient } from '../../shared/api/api-client.js';
import { formatDateTime, typeLabel } from './format.js';
import { useLoader } from './loader.js';
import LoadPanel from './LoadPanel.vue';
import PagerBar from './PagerBar.vue';
import { parseHistoryQuery, playerPath } from './players-query.js';

const { playerId, query } = defineProps<{ playerId: string; query: LocationQuery }>();
const router = useRouter();
const PAGE_SIZE = 50;
const TYPES = LogbookEntryTypeSchema.options.map((type) => ({ type, label: typeLabel(type) }));

const shown = computed(() => parseHistoryQuery(query));
const show = (type: string | undefined, page = 1) =>
  router.push({ query: { type, page: page > 1 ? page : undefined } });
const type = computed({
  get: () => shown.value.type ?? '',
  set: (value) => void show(value || undefined),
});
const openPage = (page: number) => show(shown.value.type, page);
const history = useLoader(
  () => ({ id: playerId, ...shown.value }),
  ({ id, type: only, page }) =>
    apiClient.get<AdminHistoryEntry[]>(`/admin/players/${id}/history`, {
      params: {
        limit: PAGE_SIZE,
        offset: (page - 1) * PAGE_SIZE,
        ...(only ? { type: only } : {}),
      },
    })
);

const entries = computed(() =>
  (history.state.data ?? []).map(({ id, type: kind, summary, occurredAt, combat }) => ({
    id,
    summary,
    label: typeLabel(kind),
    time: formatDateTime(occurredAt),
    combat: combat && {
      side: combat.side === 'attacker' ? 'Attacked' : 'Defended against',
      opponent: combat.opponent.name,
      to: combat.opponent.hasPage ? playerPath(combat.opponent.id) : null,
      stations: `${combat.attackerStation} → ${combat.defenderStation}`,
    },
  }))
);
const emptyText = computed(() => (shown.value.page > 1 ? 'No older entries.' : 'No entries.'));
const hasNext = computed(() => entries.value.length === PAGE_SIZE);
</script>

<template>
  <div class="flex flex-col gap-3">
    <label class="flex items-center gap-3 text-[13px] text-ui-muted">
      Show
      <select v-model="type" class="ui-input w-72">
        <option value="">Everything</option>
        <option v-for="option in TYPES" :key="option.type" :value="option.type">
          {{ option.label }}
        </option>
      </select>
    </label>
    <LoadPanel :loader="history">
      <p v-if="entries.length === 0" class="ui-card text-ui-muted">{{ emptyText }}</p>
      <div v-else class="ui-card">
        <table class="w-full border-collapse text-left text-[13px]">
          <thead class="text-xs text-ui-muted">
            <tr>
              <th class="pb-1 font-normal" scope="col">Time</th>
              <th class="pb-1 font-normal" scope="col">Type</th>
              <th class="pb-1 font-normal" scope="col">What happened</th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="entry in entries"
              :key="entry.id"
              class="border-t border-ui-line align-baseline"
            >
              <td class="whitespace-nowrap py-1.5 pr-6 text-ui-soft">{{ entry.time }}</td>
              <td class="whitespace-nowrap py-1.5 pr-6 text-ui-muted">{{ entry.label }}</td>
              <td class="w-full py-1.5">
                {{ entry.summary }}
                <span v-if="entry.combat" class="block text-ui-soft">
                  {{ entry.combat.side }}
                  <router-link
                    v-if="entry.combat.to"
                    :to="entry.combat.to"
                    class="text-ui-cyan hover:underline"
                    >{{ entry.combat.opponent }}</router-link
                  >
                  <template v-else>{{ entry.combat.opponent }}</template>
                  · {{ entry.combat.stations }}
                </span>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </LoadPanel>
    <PagerBar
      :page="shown.page"
      :has-next="hasNext"
      :busy="history.state.loading"
      @change="openPage"
    />
  </div>
</template>
