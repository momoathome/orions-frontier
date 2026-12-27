<script setup lang="ts">
import { computed, reactive, ref } from 'vue';
import {
  colonyCargoProblem,
  defaultColonyCargo,
  missionCraft,
  requireSpacecraft,
  SETTLER_KEY,
  VOYAGER_DRONE,
  warpCost,
} from '@orions-frontier/game-config';
import { entriesOf, type ResourceMap, type SectorMapResponse } from '@orions-frontier/shared';
import { apiClient, apiErrorMessage } from '../../shared/api/api-client';
import { formatDuration } from '../../shared/lib/format';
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
const sending = ref(false);
const error = ref<string | null>(null);

const droneCosts = entriesOf(VOYAGER_DRONE.costs).map(([resourceKey, amount]) => ({
  resourceKey,
  amount,
}));

// The server checks everything again; this only explains a disabled button early.
const blocker = computed(() => {
  if (launch.kind === 'drone') {
    return map.expeditions.canExplore ? null : 'Requires Long-Range Survey research';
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
// One-way flights; the crewless drone warps like one crew place, as on the server.
const warpFuel = computed(() =>
  launch.kind === 'drone'
    ? warpCost(launch.target.distance, 1, 1)
    : warpCost(launch.slot.distance, requireSpacecraft(SETTLER_KEY).crew, 1)
);
// Warp fuel comes on top of the Hydrogenium the launch itself spends.
const launchHydrogenium = computed(() =>
  launch.kind === 'drone' ? VOYAGER_DRONE.costs.hydrogenium : (cargo.hydrogenium ?? 0)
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
    @close="emit('close')"
  >
    <div class="space-y-4">
      <img
        v-if="craft.image"
        :src="craft.image"
        alt=""
        class="aspect-2/1 w-full rounded-md object-cover"
      />
      <template v-if="launch.kind === 'drone'">
        <p class="text-ui-muted">
          The drone flies one way to the unknown sector
          <span class="ui-num text-ui-text"
            >{{ launch.target.sectorX }}, {{ launch.target.sectorY }}</span
          >
          and charts it on arrival.
        </p>
        <CostList :costs="droneCosts" :stock="stock" />
      </template>
      <template v-else>
        <p class="text-ui-muted">
          A settler carries the cargo to a free slot in sector
          <span class="ui-num text-ui-text"
            >{{ launch.slot.sectorX }}, {{ launch.slot.sectorY }}</span
          >
          and becomes the new station.
        </p>
        <input
          v-model="name"
          maxlength="128"
          aria-label="Colony name"
          placeholder="Colony name"
          class="ui-input w-full"
        />
        <div class="grid grid-cols-2 gap-2">
          <label v-for="key in cargoKeys" :key="key" class="flex flex-col gap-1 text-xs">
            <span class="text-ui-muted"
              >{{ resourceName(key) }} ·
              <span class="ui-num">{{ (stock[key] ?? 0).toLocaleString('en-US') }}</span></span
            >
            <input v-model.number="cargo[key]" type="number" min="0" step="1" class="ui-input" />
          </label>
        </div>
      </template>
      <p class="text-xs text-ui-muted">
        Travel time
        <span class="ui-num text-ui-text">{{
          travelHours === null ? 'no ship available' : formatDuration(travelHours)
        }}</span>
      </p>
      <WarpOption
        v-model="warp"
        :flight-hours="travelHours"
        :cost="warpFuel"
        :reserved="launchHydrogenium"
        :station-id="stationId"
      />
      <p v-if="blocker" class="text-xs text-ui-amber">{{ blocker }}</p>
      <p v-if="error" class="ui-error">{{ error }}</p>
      <button
        type="button"
        class="ui-btn ui-btn-primary w-full"
        :disabled="sending || blocker !== null || travelHours === null"
        @click="send"
      >
        {{ launch.kind === 'drone' ? 'Launch drone' : 'Send settler' }}
      </button>
    </div>
  </UiModal>
</template>
