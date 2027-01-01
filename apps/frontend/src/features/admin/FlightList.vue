<script setup lang="ts">
import { computed, shallowRef, watch } from 'vue';
import type {
  AdminFlight,
  AdminFlightAction,
  AdminFlightFilters,
  AdminFlightPage,
  FlightKind,
} from '@orions-frontier/shared';
import { apiClient } from '../../shared/api/api-client.js';
import ActionOutcome from './ActionOutcome.vue';
import ActionWindow from './ActionWindow.vue';
import { flightLabel, formatCount, formatDateTime } from './format.js';
import { useLoader } from './loader.js';
import OwnerName from './OwnerName.vue';
import PagedPanel from './PagedPanel.vue';
import PlaceLink from './PlaceLink.vue';
import { useAction } from './use-action.js';

const { filters, page } = defineProps<{
  filters: AdminFlightFilters;
  /** From 1. */
  page: number;
}>();
const emit = defineEmits<{ page: [page: number]; loaded: [list: AdminFlightPage] }>();
const PAGE_SIZE = 50;
const NOUNS = ['flight', 'flights'] as const;

const list = useLoader(
  () => ({ ...filters, page }),
  ({ page: shown, failing, ...rest }) =>
    apiClient.get<AdminFlightPage>('/admin/world/flights', {
      params: {
        ...rest,
        failing: failing ? 'true' : undefined,
        limit: PAGE_SIZE,
        offset: (shown - 1) * PAGE_SIZE,
      },
    })
);
watch(
  () => list.state.data,
  (data) => {
    if (data) emit('loaded', data);
  }
);
const emptyText = computed(() =>
  filters.failing ? 'Nothing keeps failing.' : 'No flights under way.'
);
const rows = computed(() =>
  (list.state.data?.flights ?? []).map((flight) => ({
    ...flight,
    kindText: flightLabel(flight.kind),
    legText: flight.leg === 'out' ? 'Out' : 'Back',
    shipsText: formatCount(flight.ships),
    departed: formatDateTime(flight.departedAt),
    arrives: formatDateTime(flight.arrivesAt),
    retry: flight.retryAt
      ? `next attempt ${formatDateTime(flight.retryAt)}`
      : flight.failures > 0
        ? 'next attempt now'
        : null,
  }))
);
const anyFailing = computed(() => rows.value.some((flight) => flight.failures > 0));

const TEXTS: Record<AdminFlightAction, { button: string; explains: string; done: string }> = {
  retry_flight: {
    button: 'Try again',
    explains:
      'The flight is settled again within seconds instead of at its next attempt. This only helps once the cause is gone, for example after an update.',
    done: 'The flight is being tried again',
  },
  flight_home: {
    button: 'Bring home',
    explains: '',
    done: 'The flight is over, and its ships are home',
  },
};
/** What ends with the flight. */
const ENDS: Record<FlightKind, string> = {
  mining:
    'The group docks at its station at once, its load is stored as far as it fits, and its mining job ends.',
  transport:
    'The freighters dock at their own station at once, and what they still carry is stored there as far as it fits. A standing route ends.',
  attack:
    'The fleet docks at its station at once, and loot on board is stored as far as it fits. An attack that was not fought yet is called off.',
  support: 'The fleet docks at its own station at once and defends nobody any more.',
  expedition:
    'The drone is given up and finds no sector. The owner gets its basic price back, as far as it fits.',
  colonization:
    'No colony is founded. The settler docks at the station it came from, and its cargo is stored as far as it fits.',
  relocation:
    'The ships dock at their new station at once, and what they carry is stored as far as it fits.',
};
const target = shallowRef<AdminFlight | null>(null);
/** A new try takes a moment, so the list is loaded once more after it. */
const TRIED_AFTER_MS = 4_000;
const action = useAction<AdminFlightAction>({
  initial: () => ({}),
  check: () => ({}),
  send: (key) =>
    apiClient.post(`/admin/world/flights/${target.value?.id}/actions`, { action: key }),
  button: (key) => TEXTS[key].button,
  done: (key) => TEXTS[key].done,
  changed: () => {
    void list.refresh();
    setTimeout(() => void list.refresh(), TRIED_AFTER_MS);
  },
  stale: () => void list.refresh(),
});
const { form, open, state } = action;
function start(key: AdminFlightAction, flight: AdminFlight) {
  target.value = flight;
  action.start(key);
}
const windowText = computed(() => {
  const flight = target.value;
  if (!open.value || !flight) return null;
  const { button, explains } = TEXTS[open.value];
  return {
    button,
    title: `${button}: ${flightLabel(flight.kind)} of ${flight.owner.name}`,
    explains: explains || ENDS[flight.kind],
    hint: open.value === 'flight_home' ? 'The owner finds it in the logbook.' : '',
  };
});
</script>

<template>
  <ActionOutcome :outcome="state.outcome" />
  <PagedPanel
    :loader="list"
    :page="page"
    :page-size="PAGE_SIZE"
    :nouns="NOUNS"
    :empty-text="emptyText"
    missing="No such sector."
    @page="(next) => emit('page', next)"
  >
    <table class="w-full border-collapse text-left text-[13px]">
      <thead class="text-xs text-ui-muted">
        <tr>
          <th class="px-2 py-2 font-normal" scope="col">Kind</th>
          <th class="px-2 py-2 font-normal" scope="col">Leg</th>
          <th class="px-2 py-2 font-normal" scope="col">Owner</th>
          <th class="px-2 py-2 font-normal" scope="col">From</th>
          <th class="px-2 py-2 font-normal" scope="col">To</th>
          <th class="px-2 py-2 text-right font-normal" scope="col">Ships</th>
          <th class="px-2 py-2 font-normal" scope="col">Departed</th>
          <th class="px-2 py-2 font-normal" scope="col">Arrives</th>
          <th class="px-2 py-2 text-right font-normal" scope="col">Failures</th>
          <th v-if="anyFailing" class="px-2 py-2 font-normal" scope="col">Actions</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="flight in rows" :key="flight.id" class="border-t border-ui-line">
          <td class="px-2 py-2">{{ flight.kindText }}</td>
          <td class="px-2 py-2">{{ flight.legText }}</td>
          <td class="px-2 py-2"><OwnerName :owner="flight.owner" /></td>
          <td class="px-2 py-2"><PlaceLink v-bind="flight.origin" /></td>
          <td class="px-2 py-2"><PlaceLink v-bind="flight.target" /></td>
          <td class="ui-num px-2 py-2 text-right">{{ flight.shipsText }}</td>
          <td class="whitespace-nowrap px-2 py-2">{{ flight.departed }}</td>
          <td class="whitespace-nowrap px-2 py-2">{{ flight.arrives }}</td>
          <td class="px-2 py-2 text-right">
            <span class="ui-num" :class="{ 'text-ui-orange': flight.failures > 0 }">{{
              flight.failures
            }}</span>
            <span v-if="flight.retry" class="block text-xs text-ui-muted">{{ flight.retry }}</span>
          </td>
          <td v-if="anyFailing" class="px-2 py-2">
            <div v-if="flight.failures > 0" class="flex gap-2">
              <button
                v-for="(text, key) in TEXTS"
                :key="key"
                type="button"
                class="ui-btn h-8 whitespace-nowrap px-3 text-xs"
                :disabled="state.sending"
                :aria-label="`${text.button}: ${flight.kindText} of ${flight.owner.name}`"
                @click="start(key, flight)"
              >
                {{ text.button }}
              </button>
            </div>
          </td>
        </tr>
      </tbody>
    </table>
  </PagedPanel>
  <ActionWindow
    v-if="windowText"
    v-model:name="form.name"
    :action="action"
    v-bind="windowText"
    :danger="open === 'flight_home'"
  />
</template>
