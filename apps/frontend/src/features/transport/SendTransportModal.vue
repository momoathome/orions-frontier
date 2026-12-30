<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue';
import { TRAVEL_SPEED_FACTOR, WARP, resources, warpCost } from '@orions-frontier/game-config';
import {
  entriesOf,
  resourceKeys,
  type ResourceKey,
  type TransportRoute,
} from '@orions-frontier/shared';
import { apiClient, apiErrorMessage } from '../../shared/api/api-client';
import { formatAmount, formatDuration } from '../../shared/lib/format';
import { resourceColor, resourceName } from '../../shared/lib/resources';
import UiModal from '../../shared/ui/UiModal.vue';
import { WarpOption } from '../fleet/index.js';
import { useResearchStore } from '../research/index.js';
import { useStationStore } from '../station/index.js';
import { useTransportStore } from './store.js';

/** Loads freighters at this station for another own one: once, or on a standing route. */
const { stationId } = defineProps<{ stationId: string }>();
const emit = defineEmits<{ close: []; sent: [] }>();
const stationStore = useStationStore();
const research = useResearchStore();
const transport = useTransportStore();

const here = computed(() => stationStore.state.stations.find((s) => s.id === stationId));
const targets = computed(() => stationStore.state.stations.filter((s) => s.id !== stationId));
const detail = computed(() => stationStore.state.details[stationId] ?? null);
const stock = computed(() => detail.value?.resources?.resources ?? {});
const storageCapacity = computed(() => detail.value?.resources?.storageCapacity ?? 0);
// Only what the player can see in the header: researched resources, or any already in stock.
const shippable = computed(() =>
  resourceKeys.filter(
    (key) => research.modifiers.visibleResources.includes(key) || (stock.value[key] ?? 0) > 0
  )
);
const freighters = computed(() =>
  (detail.value?.fleet?.spacecrafts ?? []).filter(
    (entry) => entry.definition.role === 'transport' && entry.amount > 0
  )
);
const ready = (entry: (typeof freighters.value)[number]) => entry.amount - entry.lockedAmount;

const mode = ref<'once' | 'route'>('once');
const targetId = ref('');
watch(
  targets,
  (list) => {
    if (!list.some((s) => s.id === targetId.value)) targetId.value = list[0]?.id ?? '';
  },
  { immediate: true }
);
const target = computed(() => targets.value.find((s) => s.id === targetId.value));

// One freighter type per transport, as on the server; the player picks the type, not the count.
const shipKey = ref('');
watch(
  freighters,
  (list) => {
    if (list.some((e) => e.definition.key === shipKey.value)) return;
    shipKey.value = (list.find((e) => ready(e) > 0) ?? list[0])?.definition.key ?? '';
  },
  { immediate: true }
);
const ship = computed(() => freighters.value.find((e) => e.definition.key === shipKey.value));
const holdOf = (entry: (typeof freighters.value)[number]) =>
  Math.floor(entry.definition.cargo * research.modifiers.cargo);
const hold = computed(() => (ship.value ? holdOf(ship.value) : 0));
const readyCount = computed(() => (ship.value ? ready(ship.value) : 0));
/** What the ready freighters of the chosen type can carry at most. */
const maxLoad = computed(() => readyCount.value * hold.value);

const cargo = reactive<Record<ResourceKey, number>>({
  carbon: 0,
  titanium: 0,
  hydrogenium: 0,
  kyber_crystal: 0,
  astatine: 0,
});
const loaded = computed(() => shippable.value.reduce((sum, key) => sum + (cargo[key] || 0), 0));
/** Loads as much of this resource as the ready freighters still carry, never past the stock. */
function fillUp(key: ResourceKey) {
  const room = maxLoad.value - loaded.value + (cargo[key] || 0);
  cargo[key] = Math.max(0, Math.min(stock.value[key] ?? 0, room));
}
// The cargo bar shows each resource in its own color, scaled to what can fly now.
const segments = computed(() =>
  shippable.value
    .filter((key) => (cargo[key] || 0) > 0)
    .map((key) => ({
      key,
      width: `${(cargo[key] / Math.max(maxLoad.value, loaded.value, 1)) * 100}%`,
      color: resourceColor(key),
    }))
);

const routeResource = ref<ResourceKey>('carbon');
const keepAmount = ref(0);
// A route carries up to this much per trip; one full freighter until the player says otherwise.
const perTrip = ref(0);
const suggestedPerTrip = ref(0);
watch(
  hold,
  (value) => {
    if (!perTrip.value) perTrip.value = suggestedPerTrip.value = value;
  },
  { immediate: true }
);
/** Something is entered, for a single trip or for a route. */
const edited = computed(
  () => loaded.value > 0 || keepAmount.value > 0 || perTrip.value !== suggestedPerTrip.value
);

/** Freighters the load needs: every one full but the last. */
const wanted = computed(() => (mode.value === 'once' ? loaded.value : perTrip.value || 0));
const amount = computed(() => (hold.value > 0 ? Math.ceil(wanted.value / hold.value) : 0));
const plural = (name: string, count: number) => (count === 1 ? name : `${name}s`);
const short = computed(() => Math.max(0, amount.value - readyCount.value));
// One pip per freighter needed, filled by its share of the load; at most a row of them.
const MAX_PIPS = 12;
const pips = computed(() =>
  Array.from({ length: Math.min(amount.value, MAX_PIPS) }, (_, index) => ({
    fill: Math.min(1, (wanted.value - index * hold.value) / hold.value),
    missing: index >= readyCount.value,
  }))
);
const routeLoad = computed(() =>
  Math.max(
    0,
    Math.min(amount.value * hold.value, (stock.value[routeResource.value] ?? 0) - keepAmount.value)
  )
);

const distance = computed(() =>
  here.value && target.value
    ? Math.hypot(target.value.x - here.value.x, target.value.y - here.value.y)
    : 0
);
const flightHours = computed(() =>
  ship.value && distance.value > 0
    ? distance.value /
      (ship.value.definition.speed * TRAVEL_SPEED_FACTOR * research.modifiers.speed)
    : null
);
const warp = ref(false);
const oneWayHours = computed(
  () => (flightHours.value ?? 0) / (mode.value === 'once' && warp.value ? WARP.SPEED : 1)
);
const warpFuel = computed(() =>
  warpCost(distance.value, (ship.value?.definition.crew ?? 0) * amount.value, 2)
);

// The server checks everything again; this only explains a disabled button early.
const blocker = computed(() => {
  if (!target.value) return 'Found a second station to send cargo to.';
  if (!ship.value) return 'Build a Courier or Hauler at this station first.';
  if (wanted.value <= 0)
    return mode.value === 'once' ? 'Load some cargo.' : 'Choose how much each trip carries.';
  if (short.value > 0)
    return `Needs ${amount.value} ${plural(ship.value.definition.name, amount.value)}, only ${readyCount.value} ready.`;
  if (mode.value === 'route') return null;
  const lacking = shippable.value.find((key) => (cargo[key] || 0) > (stock.value[key] ?? 0));
  return lacking ? `Not enough ${resourceName(lacking)} at this station.` : null;
});

const sending = ref(false);
const error = ref<string | null>(null);
const sendLabel = computed(() => {
  if (sending.value) return 'Sending…';
  return mode.value === 'once' ? 'Send cargo' : 'Start route';
});
async function send() {
  if (blocker.value || !target.value) return;
  sending.value = true;
  error.value = null;
  const base = {
    targetStationId: target.value.id,
    spacecraftKey: shipKey.value,
    amount: amount.value,
  };
  try {
    if (mode.value === 'once') {
      await apiClient.post(`/stations/${stationId}/transports`, {
        ...base,
        cargo: Object.fromEntries(entriesOf(cargo).filter(([, value]) => value > 0)),
        warp: warp.value,
      });
    } else {
      transport.state.routes = await apiClient.post<TransportRoute[]>(
        `/stations/${stationId}/transport-routes`,
        { ...base, resourceKey: routeResource.value, keepAmount: keepAmount.value || 0 }
      );
    }
    emit('sent');
  } catch (cause) {
    error.value = apiErrorMessage(cause, 'Transport could not be sent');
  } finally {
    sending.value = false;
  }
}
</script>

<template>
  <UiModal title="Send cargo" size="lg" :dirty="edited" @close="emit('close')">
    <div class="transport">
      <!-- The lane: this station, the flight, the target. -->
      <section
        class="lane col-span-full rounded-lg border border-ui-line px-4 py-3"
        aria-label="Route"
      >
        <div class="lane-stops">
          <div class="flex min-w-0 flex-col">
            <span class="text-[11px] tracking-wider text-ui-dim uppercase">From</span>
            <span class="truncate font-semibold text-ui-bright">{{ here?.name ?? 'Station' }}</span>
          </div>
          <div class="flex flex-col items-center gap-1 text-xs">
            <span class="ui-num text-sky-300">
              {{ flightHours === null ? '—' : formatDuration(oneWayHours) }}
            </span>
            <span class="lane-line" aria-hidden="true" />
            <span class="text-ui-dim">
              {{
                flightHours === null ? 'one way' : `${formatDuration(2 * oneWayHours)} round trip`
              }}
            </span>
          </div>
          <label class="flex min-w-0 flex-col items-end">
            <span class="text-[11px] tracking-wider text-ui-dim uppercase">To</span>
            <select
              v-model="targetId"
              class="ui-input w-full max-w-[24rem] truncate text-right font-semibold"
              :disabled="targets.length === 0"
            >
              <option v-for="station in targets" :key="station.id" :value="station.id">
                {{ station.name }}
              </option>
            </select>
          </label>
        </div>
      </section>

      <div class="flex min-w-0 flex-col gap-4">
        <div class="flex items-center justify-between gap-3">
          <div class="ui-btn-group" role="group" aria-label="Transport kind">
            <button
              type="button"
              class="ui-tab"
              :class="{ 'ui-tab-active': mode === 'once' }"
              :aria-pressed="mode === 'once'"
              @click="mode = 'once'"
            >
              Once
            </button>
            <button
              type="button"
              class="ui-tab"
              :class="{ 'ui-tab-active': mode === 'route' }"
              :aria-pressed="mode === 'route'"
              @click="mode = 'route'"
            >
              Route
            </button>
          </div>
          <p class="text-right text-xs text-ui-muted">
            {{
              mode === 'once'
                ? 'One trip. What the target cannot store flies back.'
                : 'Shuttles one resource until you end the route.'
            }}
          </p>
        </div>

        <!-- Cargo of a single trip -->
        <section v-if="mode === 'once'" class="flex flex-col gap-2" aria-label="Cargo">
          <div class="flex items-baseline justify-between">
            <h3 class="ui-label">Cargo</h3>
            <span class="ui-num text-xs" :class="loaded > maxLoad ? 'text-ui-red' : 'text-ui-soft'">
              {{ formatAmount(loaded) }} / {{ formatAmount(maxLoad) }} ready to fly
            </span>
          </div>
          <div
            class="ui-bar flex overflow-hidden"
            :class="{ 'ring-1 ring-ui-red': loaded > maxLoad }"
          >
            <div
              v-for="segment in segments"
              :key="segment.key"
              class="h-full transition-[width]"
              :style="{ width: segment.width, background: segment.color }"
            />
          </div>
          <ul class="flex flex-col gap-1.5">
            <li
              v-for="key in shippable"
              :key="key"
              class="grid grid-cols-[1.25rem_1fr_7rem_auto] items-center gap-3 rounded-md border border-l-[3px] border-ui-line bg-ui-card px-3 py-1.5"
              :style="{ borderLeftColor: resourceColor(key) }"
            >
              <img :src="resources[key].image" alt="" class="h-5 w-5 object-contain" />
              <div class="flex min-w-0 flex-col leading-tight">
                <span class="text-ui-text">{{ resourceName(key) }}</span>
                <span class="ui-num text-xs text-ui-dim">
                  {{ formatAmount(stock[key] ?? 0) }} in stock
                </span>
              </div>
              <input
                v-model.number="cargo[key]"
                type="number"
                min="0"
                step="1"
                :max="stock[key] ?? 0"
                class="ui-input ui-num text-right"
                :aria-label="`${resourceName(key)} to load`"
              />
              <button
                type="button"
                class="ui-btn text-xs"
                :disabled="maxLoad === 0 || (stock[key] ?? 0) === 0"
                @click="fillUp(key)"
              >
                Fill
              </button>
            </li>
          </ul>
        </section>

        <!-- A standing route -->
        <section v-else class="flex flex-col gap-3" aria-label="Route cargo">
          <h3 class="ui-label">Resource</h3>
          <div class="flex flex-wrap gap-2" role="radiogroup" aria-label="Resource">
            <button
              v-for="key in shippable"
              :key="key"
              type="button"
              role="radio"
              :aria-checked="routeResource === key"
              class="flex items-center gap-2 rounded-md border px-3 py-1.5 transition"
              :class="
                routeResource === key
                  ? 'border-transparent bg-ui-card text-ui-bright'
                  : 'border-ui-line text-ui-soft hover:border-ui-line-strong'
              "
              :style="routeResource === key ? { boxShadow: `0 0 0 1px ${resourceColor(key)}` } : {}"
              @click="routeResource = key"
            >
              <img :src="resources[key].image" alt="" class="h-4 w-4 object-contain" />
              {{ resourceName(key) }}
            </button>
          </div>
          <label class="flex flex-col gap-1 text-xs">
            <span class="text-ui-muted">Carry per trip</span>
            <input
              v-model.number="perTrip"
              type="number"
              min="1"
              :step="hold || 1"
              class="ui-input ui-num w-40"
            />
          </label>
          <label class="flex flex-col gap-1 text-xs">
            <span class="text-ui-muted">Keep at least this much at {{ here?.name ?? 'home' }}</span>
            <input
              v-model.number="keepAmount"
              type="range"
              min="0"
              :max="storageCapacity"
              :step="Math.max(1, Math.round(storageCapacity / 100))"
              class="w-full accent-sky-400"
            />
            <span class="flex justify-between">
              <span class="ui-num text-ui-bright">{{ formatAmount(keepAmount) }}</span>
              <span class="ui-num text-ui-dim">
                {{ formatAmount(stock[routeResource] ?? 0) }} in stock
              </span>
            </span>
          </label>
          <p class="text-xs text-ui-muted">
            Next trip loads
            <span class="ui-num text-ui-bright">{{ formatAmount(routeLoad) }}</span>
            {{ resourceName(routeResource) }}. Freighters fly the loop empty while nothing lies
            above the kept amount.
          </p>
        </section>
      </div>

      <div class="flex min-w-0 flex-col gap-4">
        <!-- Freighters: the load decides how many fly; the player only picks the type. -->
        <section class="flex flex-col gap-2" aria-label="Freighters">
          <h3 class="ui-label">Freighters</h3>
          <template v-if="ship">
            <div v-if="freighters.length > 1" class="grid grid-cols-2 gap-2" role="radiogroup">
              <button
                v-for="entry in freighters"
                :key="entry.definition.key"
                type="button"
                role="radio"
                :aria-checked="shipKey === entry.definition.key"
                class="flex items-center gap-2 rounded-md border px-3 py-2 text-left transition"
                :class="
                  shipKey === entry.definition.key
                    ? 'border-sky-400/70 bg-sky-400/10'
                    : 'border-ui-line hover:border-ui-line-strong'
                "
                @click="shipKey = entry.definition.key"
              >
                <img
                  :src="entry.definition.image ?? undefined"
                  alt=""
                  class="h-8 w-8 object-contain"
                />
                <span class="flex min-w-0 flex-col leading-tight">
                  <span class="text-ui-bright">{{ entry.definition.name }}</span>
                  <span class="ui-num text-xs text-ui-dim">
                    holds {{ formatAmount(holdOf(entry)) }} · {{ ready(entry) }} ready
                  </span>
                </span>
              </button>
            </div>
            <div class="ui-card flex-row items-center gap-4">
              <img
                v-if="freighters.length === 1"
                :src="ship.definition.image ?? undefined"
                alt=""
                class="h-10 w-10 object-contain"
              />
              <div class="flex min-w-0 flex-1 flex-col gap-1.5">
                <div class="flex items-baseline gap-2">
                  <span
                    class="ui-num text-2xl font-semibold"
                    :class="short > 0 ? 'text-ui-red' : 'text-ui-bright'"
                  >
                    {{ amount > 0 ? `${amount}×` : '—' }}
                  </span>
                  <span class="text-ui-text">{{ ship.definition.name }}</span>
                  <span class="ml-auto text-xs" :class="short > 0 ? 'text-ui-red' : 'text-ui-dim'">
                    {{
                      short > 0
                        ? `${short} missing · ${readyCount} ready`
                        : `${readyCount} of ${ship.amount} ready`
                    }}
                  </span>
                </div>
                <div v-if="pips.length > 0" class="flex flex-wrap gap-1" aria-hidden="true">
                  <span
                    v-for="(pip, index) in pips"
                    :key="index"
                    class="relative h-2 w-6 overflow-hidden rounded-sm bg-ui-line"
                    :class="{ 'ring-1 ring-ui-red/70': pip.missing }"
                  >
                    <span
                      class="absolute inset-y-0 left-0"
                      :class="pip.missing ? 'bg-ui-red/70' : 'bg-sky-400'"
                      :style="{ width: `${pip.fill * 100}%` }"
                    />
                  </span>
                  <span v-if="amount > pips.length" class="ui-num text-xs text-ui-dim">
                    +{{ amount - pips.length }}
                  </span>
                </div>
                <span class="text-xs text-ui-dim">
                  Each holds {{ formatAmount(hold) }}.
                  <template v-if="mode === 'once'">Load the cargo; the count follows.</template>
                  <template v-else-if="amount > 0">
                    {{ amount }} {{ plural(ship.definition.name, amount) }} fly full: up to
                    {{ formatAmount(amount * hold) }} per trip.
                  </template>
                  <template v-else>Set the load per trip; the count follows.</template>
                </span>
              </div>
            </div>
          </template>
          <p v-else class="text-ui-soft">
            No freighters at this station. Couriers and Haulers are built in the shipyard.
          </p>
        </section>

        <WarpOption
          v-if="mode === 'once' && ship && amount > 0"
          v-model="warp"
          :flight-hours="flightHours"
          :cost="warpFuel"
          :reserved="cargo.hydrogenium || 0"
          :station-id="stationId"
        />
      </div>
    </div>

    <template #footer>
      <p v-if="error" class="ui-error mr-auto" role="alert">{{ error }}</p>
      <p v-else-if="blocker" class="mr-auto text-xs text-ui-amber">{{ blocker }}</p>
      <button type="button" class="ui-btn" @click="emit('close')">Cancel</button>
      <button
        type="button"
        class="ui-btn ui-btn-primary h-11 px-5"
        :disabled="sending || blocker !== null"
        @click="send"
      >
        {{ sendLabel }}
      </button>
    </template>
  </UiModal>
</template>

<style scoped>
.transport {
  display: grid;
  grid-template-columns: minmax(0, 1.2fr) minmax(0, 1fr);
  align-items: start;
  gap: 16px 24px;
}
@container window (max-width: 800px) {
  .transport {
    grid-template-columns: minmax(0, 1fr);
  }
}
.lane {
  background: linear-gradient(
    90deg,
    rgb(56 189 248 / 0.06),
    transparent 50%,
    rgb(56 189 248 / 0.06)
  );
}
.lane-stops {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr);
  align-items: center;
  gap: 12px;
}
.lane-line {
  position: relative;
  display: block;
  width: 7rem;
  height: 1px;
  background: repeating-linear-gradient(90deg, rgb(125 211 252 / 0.7) 0 6px, transparent 6px 10px);
}
.lane-line::after {
  content: '';
  position: absolute;
  top: -3px;
  right: -1px;
  border: 3.5px solid transparent;
  border-left: 6px solid rgb(125 211 252);
}
/* The target needs the room: its field holds the name, a border and an arrow. */
@container window (max-width: 800px) {
  .lane-stops {
    grid-template-columns: minmax(0, 1fr) auto minmax(0, 1.8fr);
  }
  .lane-line {
    width: 5.5rem;
  }
}
</style>
