<script setup lang="ts">
import { computed, reactive, ref } from 'vue';
import {
  colonyCargoProblem,
  defaultColonyCargo,
  missionCraft,
  requireSpacecraft,
  resources,
  SETTLER_KEY,
  VOYAGER_DRONE,
  WARP,
  warpCost,
} from '@orions-frontier/game-config';
import { entriesOf, type ResourceMap, type SectorMapResponse } from '@orions-frontier/shared';
import { apiClient, apiErrorMessage } from '../../shared/api/api-client';
import { formatCountdown, formatDuration } from '../../shared/lib/format';
import { live } from '../../shared/lib/live.js';
import { resourceName } from '../../shared/lib/resources';
import CostList from '../../shared/ui/CostList.vue';
import UiModal from '../../shared/ui/UiModal.vue';
import { WarpOption } from '../fleet/index.js';
import { useStationStore } from '../station/index.js';
import type { MissionLaunch } from './mission-launch.js';

const { stationId, map, launch } = defineProps<{
  stationId: string;
  map: SectorMapResponse;
  launch: MissionLaunch;
}>();
const emit = defineEmits<{ close: []; launched: [] }>();
const stationStore = useStationStore();
const stock = computed(() => stationStore.state.details[stationId]?.resources?.resources ?? {});

const craft = computed(() =>
  missionCraft(launch.kind === 'drone' ? VOYAGER_DRONE.key : SETTLER_KEY)
);

const name = ref('');
const cargo = reactive<ResourceMap>(defaultColonyCargo());
const cargoKeys = entriesOf(cargo).map(([key]) => key);
const suggested = defaultColonyCargo();
const edited = computed(
  () => name.value !== '' || cargoKeys.some((key) => cargo[key] !== suggested[key])
);
const sending = ref(false);
const error = ref<string | null>(null);

const price = computed(() => map.expeditions.price);
const droneCosts = computed(() =>
  entriesOf(price.value.costs).map(([resourceKey, amount]) => ({ resourceKey, amount }))
);

// The server checks everything again; this only explains a disabled button early.
const blocker = computed(() => {
  if (launch.kind === 'drone') {
    return map.expeditions.canExplore ? null : 'Requires Long-Range Survey research';
  }
  // The map reloads while the window is open, the picked slot does not.
  const slot = map.slots.find(({ id }) => id === launch.slot.id) ?? launch.slot;
  if (slot.blockedBy) {
    return slot.blockedBy === 'station'
      ? 'You already have a station in this sector. Pick a slot in another one.'
      : 'Your settler is already on its way to this sector. Pick a slot in another one.';
  }
  const { colonization } = map;
  if (colonization.stations >= colonization.limit) {
    return `Colony limit reached (${colonization.stations}/${colonization.limit})`;
  }
  return colonyCargoProblem(cargo, stock.value) ?? (name.value.trim() ? null : 'Name the colony');
});

const travelHours = computed(() =>
  launch.kind === 'drone' ? launch.target.travelHours : launch.slot.travelHours
);

const warp = ref(false);
const shownHours = computed(() => (travelHours.value ?? 0) / (warp.value ? WARP.SPEED : 1));
// One-way flights; the crewless drone warps like one crew place, as on the server.
const warpFuel = computed(() =>
  launch.kind === 'drone'
    ? warpCost(launch.target.distance, 1, 1)
    : warpCost(launch.slot.distance, requireSpacecraft(SETTLER_KEY).crew, 1)
);
// Warp fuel comes on top of the Hydrogenium the launch itself spends.
const launchHydrogenium = computed(() =>
  launch.kind === 'drone' ? (price.value.costs.hydrogenium ?? 0) : (cargo.hydrogenium ?? 0)
);

async function send() {
  sending.value = true;
  error.value = null;
  try {
    if (launch.kind === 'drone') {
      await apiClient.post(`/stations/${stationId}/expeditions`, {
        sectorX: launch.target.sectorX,
        sectorY: launch.target.sectorY,
        warp: warp.value,
      });
    } else {
      await apiClient.post(`/stations/${stationId}/colonies`, {
        slotId: launch.slot.id,
        cargo: { ...cargo },
        name: name.value.trim(),
        warp: warp.value,
      });
    }
    emit('launched');
    emit('close');
  } catch (cause) {
    error.value = apiErrorMessage(cause, 'Mission could not be started');
  } finally {
    sending.value = false;
  }
}
</script>

<template>
  <UiModal
    :title="launch.kind === 'drone' ? 'Launch voyager drone' : 'Found a colony'"
    size="md"
    flush
    :dirty="edited"
    @close="emit('close')"
  >
    <div class="mission">
      <div class="picture">
        <img
          v-if="craft.image"
          :src="craft.image"
          alt=""
          class="absolute inset-0 h-full w-full object-cover"
        />
        <div
          class="absolute inset-0 bg-linear-to-t from-ui-panel/95 via-ui-panel/50 via-40% to-transparent to-75%"
        />
        <p class="relative text-ui-text text-shadow-[0_1px_4px_#000]">
          <template v-if="launch.kind === 'drone'">
            The drone flies one way to the unknown sector
            <span class="ui-num text-ui-bright"
              >{{ launch.target.sectorX }}, {{ launch.target.sectorY }}</span
            >
            and charts it on arrival.
          </template>
          <template v-else>
            A settler carries the cargo to a free slot in sector
            <span class="ui-num text-ui-bright"
              >{{ launch.slot.sectorX }}, {{ launch.slot.sectorY }}</span
            >
            and becomes the new station.
          </template>
        </p>
      </div>

      <div class="flex min-w-0 flex-col gap-4 px-5 py-4 low:gap-3">
        <section v-if="launch.kind === 'drone'" class="flex flex-col gap-2">
          <h3 class="ui-label">Cost</h3>
          <CostList :costs="droneCosts" :stock="stock" />
          <p v-if="price.halvesAt" class="text-[13px] text-ui-amber">
            Price ×{{ price.factor }} · halves in
            <span class="ui-num">{{ formatCountdown(Date.parse(price.halvesAt), live.now) }}</span>
          </p>
          <p class="text-xs text-ui-muted">
            Each launch doubles the price of your next drone. It halves again every 48 hours.
          </p>
        </section>
        <template v-else>
          <label class="flex flex-col gap-1.5">
            <span class="ui-label">Colony name</span>
            <input v-model="name" maxlength="128" class="ui-input w-full" />
          </label>
          <section class="flex flex-col gap-1.5" aria-label="Cargo">
            <h3 class="ui-label">Cargo</h3>
            <label v-for="key in cargoKeys" :key="key" class="flex items-center gap-3">
              <img :src="resources[key].image" alt="" class="h-5 w-5 object-contain" />
              <span class="flex min-w-0 flex-1 flex-col leading-tight">
                {{ resourceName(key) }}
                <span class="ui-num text-xs text-ui-muted"
                  >{{ Math.floor(stock[key] ?? 0).toLocaleString('en-US') }} in stock</span
                >
              </span>
              <input
                v-model.number="cargo[key]"
                type="number"
                min="0"
                step="1"
                class="ui-input ui-num w-28 text-right"
              />
            </label>
          </section>
        </template>
        <dl class="mt-auto">
          <dt class="text-xs text-ui-muted">Flight</dt>
          <dd class="ui-num text-base text-ui-bright">
            {{ travelHours === null ? 'No ship available' : formatDuration(shownHours) }}
          </dd>
        </dl>
        <WarpOption
          v-model="warp"
          :flight-hours="travelHours"
          :cost="warpFuel"
          :reserved="launchHydrogenium"
          :station-id="stationId"
        />
      </div>
    </div>

    <template #footer>
      <p v-if="error" class="ui-error mr-auto" role="alert">{{ error }}</p>
      <p v-else-if="blocker" class="mr-auto text-[13px] text-ui-amber">{{ blocker }}</p>
      <button type="button" class="ui-btn" @click="emit('close')">Cancel</button>
      <button
        type="button"
        class="ui-btn ui-btn-primary h-11 px-5"
        :disabled="sending || blocker !== null || travelHours === null"
        @click="send"
      >
        {{ launch.kind === 'drone' ? 'Launch drone' : 'Send settler' }}
      </button>
    </template>
  </UiModal>
</template>

<style scoped>
.mission {
  flex: 1;
  min-height: 0;
  display: grid;
  grid-template-columns: minmax(0, 1.15fr) minmax(0, 1fr);
  overflow-y: auto;
}
.picture {
  position: relative;
  display: flex;
  align-items: flex-end;
  min-height: 300px;
  padding: 16px 20px;
}
@container window (max-width: 600px) {
  .mission {
    grid-template-columns: minmax(0, 1fr);
  }
  .picture {
    min-height: 180px;
  }
}
</style>
