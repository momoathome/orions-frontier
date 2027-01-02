<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { getSpacecraft, resources } from '@orions-frontier/game-config';
import { entriesOf, isOneOf, resourceKeys, type UserTrip } from '@orions-frontier/shared';
import { apiErrorMessage } from '../../shared/api/api-client';
import { formatAmount, formatCountdown } from '../../shared/lib/format';
import { live } from '../../shared/lib/live';
import { resourceColor, resourceName } from '../../shared/lib/resources';
import CostList from '../../shared/ui/CostList.vue';
import { useStationStore } from '../station/index.js';
import SendTransportModal from './SendTransportModal.vue';
import { useTransportStore } from './store.js';

/** Transports of one station inside Logistics: its routes, freighters in flight, and a send dialog. */
const { stationId, trips } = defineProps<{
  stationId: string;
  /** The account's trips in flight; the section shows the transports of this station. */
  trips: UserTrip[];
}>();
const emit = defineEmits<{ sent: [] }>();
const stationStore = useStationStore();
const transport = useTransportStore();
onMounted(() => void transport.refreshRoutes());

const name = (id: string) => stationStore.stationName(id);
const shipName = (key: string) => getSpacecraft(key)?.name ?? key;
const hasTarget = computed(() => stationStore.state.stations.length > 1);
const sending = ref(false);
function onSent() {
  sending.value = false;
  emit('sent');
}

const routes = computed(() =>
  transport.state.routes
    .filter((route) => route.fromStationId === stationId)
    .map((route) => ({
      ...route,
      image: isOneOf(resourceKeys, route.resourceKey) ? resources[route.resourceKey].image : '',
      color: resourceColor(route.resourceKey),
    }))
);
const ending = ref<string | null>(null);
const error = ref<string | null>(null);
async function endRoute(id: string) {
  ending.value = id;
  error.value = null;
  try {
    await transport.endRoute(id);
  } catch (cause) {
    error.value = apiErrorMessage(cause, 'Route could not be ended');
  } finally {
    ending.value = null;
  }
}

// Each leg as a lane from where it left to where it lands, with the ship's progress on it.
const inFlight = computed(() =>
  trips
    .filter(
      (trip) =>
        trip.purpose.startsWith('transport') &&
        (trip.fromId === stationId || trip.toId === stationId)
    )
    .map((trip) => {
      const departedAt = Date.parse(trip.departedAt);
      const arrivesAt = Date.parse(trip.arrivesAt);
      return {
        id: trip.id,
        arrivesAt,
        progress: Math.min(1, Math.max(0, (live.now - departedAt) / (arrivesAt - departedAt || 1))),
        from: name(trip.fromId),
        to: name(trip.toId),
        returning: trip.purpose === 'transport_return',
        incoming: trip.purpose === 'transport' && trip.toId === stationId,
        ships: `${trip.groupSize}× ${trip.spacecraft?.name ?? 'freighter'}`,
        cargo: entriesOf(trip.cargoManifest ?? {})
          .filter(([, value]) => value > 0)
          .map(([resourceKey, value]) => ({ resourceKey, amount: value })),
      };
    })
    .filter((trip) => trip.arrivesAt > live.now)
    .sort((a, b) => a.arrivesAt - b.arrivesAt)
);
</script>

<template>
  <section class="flex flex-col gap-2" aria-label="Transport">
    <div class="flex items-center justify-between gap-2">
      <h3 class="ui-label">Transport</h3>
      <button
        type="button"
        class="ui-btn ui-btn-primary text-xs"
        :disabled="!hasTarget"
        :title="hasTarget ? undefined : 'Found a second station first'"
        @click="sending = true"
      >
        Send cargo
      </button>
    </div>

    <ul v-if="routes.length > 0" class="flex flex-col gap-2" aria-label="Routes">
      <li
        v-for="route in routes"
        :key="route.id"
        class="flex items-center gap-3 rounded-md border border-l-[3px] border-ui-line bg-ui-card px-3 py-2"
        :style="{ borderLeftColor: route.color }"
      >
        <img :src="route.image" alt="" class="h-6 w-6 shrink-0 object-contain" />
        <div class="flex min-w-0 flex-1 flex-col">
          <span class="truncate text-ui-bright">
            {{ resourceName(route.resourceKey) }}
            <span class="text-ui-dim" aria-label="to">→</span>
            {{ name(route.toStationId) }}
          </span>
          <span class="truncate text-xs text-ui-dim">
            {{ route.amount }}× {{ shipName(route.spacecraftKey) }} · keeps
            {{ formatAmount(route.keepAmount) }} here
          </span>
          <span v-if="route.waiting" class="text-xs text-ui-amber">
            Grounded until the Dock has room for these freighters
          </span>
        </div>
        <button
          type="button"
          class="ui-btn text-xs"
          :disabled="ending === route.id"
          title="Freighters finish the current round trip, then stay home"
          @click="endRoute(route.id)"
        >
          {{ ending === route.id ? 'Ending…' : 'End route' }}
        </button>
      </li>
    </ul>

    <ol v-if="inFlight.length > 0" class="flex flex-col gap-2" aria-label="Transports in flight">
      <li
        v-for="trip in inFlight"
        :key="trip.id"
        class="flex flex-col gap-1.5 rounded-md border border-ui-line bg-ui-card px-3 py-2"
      >
        <div class="flex items-center gap-2 text-xs">
          <span class="truncate text-ui-soft">{{ trip.from }}</span>
          <div class="relative h-1 flex-1 rounded-full bg-ui-line" aria-hidden="true">
            <div
              class="absolute inset-y-0 left-0 rounded-full"
              :class="trip.returning ? 'bg-sky-700' : 'bg-sky-400'"
              :style="{ width: `${trip.progress * 100}%` }"
            />
            <span
              class="absolute top-1/2 h-2 w-2 -translate-x-1/2 -translate-y-1/2 rounded-full shadow-[0_0_6px] shadow-sky-300"
              :class="trip.returning ? 'bg-sky-600' : 'bg-sky-300'"
              :style="{ left: `${trip.progress * 100}%` }"
            />
          </div>
          <span class="truncate text-ui-soft">{{ trip.to }}</span>
          <span class="ui-num w-16 shrink-0 text-right font-semibold text-ui-bright">
            {{ formatCountdown(trip.arrivesAt, live.now) }}
          </span>
        </div>
        <div class="flex items-center justify-between gap-2">
          <CostList v-if="trip.cargo.length > 0" :costs="trip.cargo" aria-label="Cargo" />
          <span v-else class="text-xs text-ui-dim">Empty hold</span>
          <span class="truncate text-xs text-ui-dim">
            {{ trip.ships }}
            <template v-if="trip.incoming">· incoming</template>
            <template v-else-if="trip.returning">· returning</template>
          </span>
        </div>
      </li>
    </ol>

    <p v-if="routes.length === 0 && inFlight.length === 0" class="text-[13px] text-ui-soft">
      {{
        hasTarget
          ? 'No freighters on the move. Send cargo to even out storage between your stations.'
          : 'Found a second station to move resources between them.'
      }}
    </p>
    <p v-if="error" class="ui-error" role="alert">{{ error }}</p>

    <SendTransportModal
      v-if="sending"
      :station-id="stationId"
      @close="sending = false"
      @sent="onSent"
    />
  </section>
</template>
