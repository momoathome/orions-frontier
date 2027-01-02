<script setup lang="ts">
import { computed, ref } from 'vue';
import { getBuilding } from '@orions-frontier/game-config';
import type { CrewPlaces, StationSpacecraftWithDefinition } from '@orions-frontier/shared';
import { apiClient, apiErrorMessage } from '../../shared/api/api-client';
import { formatBuildTime } from '../../shared/lib/format';
import { useStationStore } from '../station/index.js';
import CostList from '../../shared/ui/CostList.vue';
import { RequirementChips } from '../research/index.js';

const { crew, ship, stationId, buildTimeFactor } = defineProps<{
  stationId: string;
  ship: StationSpacecraftWithDefinition;
  /** Crew places of the building this ship belongs in, Dock or Hangar. */
  crew: CrewPlaces;
  /** Server factor from the Shipyard bonus and Fabrication Lines. */
  buildTimeFactor: number;
}>();

const stationStore = useStationStore();

const buildAmount = ref(1);
const buildSubmitting = ref(false);
const buildError = ref<string | null>(null);
const buildSuccess = ref(false);
const playerResources = computed(
  () => stationStore.state.details[stationId]?.resources?.resources ?? null
);

const maxBuildable = computed(() => {
  const resourceMaximum = Math.min(
    ...ship.definition.costs.map((cost) =>
      cost.amount > 0
        ? Math.floor((playerResources.value?.[cost.resourceKey] ?? 0) / cost.amount)
        : Infinity
    )
  );
  const crewMaximum = Math.floor(Math.max(0, crew.capacity - crew.used) / ship.definition.crew);
  return Math.max(0, Math.min(resourceMaximum, crewMaximum));
});

const hasValidAmount = computed(
  () => Number.isInteger(buildAmount.value) && buildAmount.value >= 1
);
const amount = computed(() => (hasValidAmount.value ? buildAmount.value : 1));
const crewNeeded = computed(() => ship.definition.crew * amount.value);
const crewBuilding = computed(() => getBuilding(ship.definition.crewBuilding).name);
const exceedsCapacity = computed(
  () => hasValidAmount.value && crew.used + crewNeeded.value > crew.capacity
);
const totalCosts = computed(() =>
  ship.definition.costs
    .filter((cost) => cost.amount > 0)
    .map((cost) => ({ resourceKey: cost.resourceKey, amount: cost.amount * amount.value }))
);
const lacksResources = computed(
  () =>
    playerResources.value !== null &&
    totalCosts.value.some((cost) => (playerResources.value?.[cost.resourceKey] ?? 0) < cost.amount)
);
const locked = computed(() => ship.blockers.length > 0);
// An order runs in one slot, its ships one after another, as on the server.
const buildSeconds = computed(
  () => amount.value * Math.ceil(ship.definition.buildTime * buildTimeFactor)
);
const canSubmit = computed(
  () =>
    !locked.value &&
    !buildSubmitting.value &&
    playerResources.value !== null &&
    hasValidAmount.value &&
    !exceedsCapacity.value &&
    !lacksResources.value
);
const blocker = computed(() => {
  if (exceedsCapacity.value)
    return `Not enough room in the ${crewBuilding.value}: ${crew.used}/${crew.capacity} crew places occupied, ${crewNeeded.value} needed`;
  if (lacksResources.value) return 'Not enough resources for this amount';
  return null;
});
const crewPercent = (value: number) =>
  crew.capacity > 0 ? Math.min(100, (value / crew.capacity) * 100) : 0;

function setMaxAmount() {
  buildAmount.value = Math.max(1, maxBuildable.value);
}

async function submitBuild() {
  if (!canSubmit.value) return;
  buildSubmitting.value = true;
  buildError.value = null;
  buildSuccess.value = false;
  try {
    await apiClient.post(`/stations/${stationId}/spacecrafts/build`, {
      orders: [{ spacecraftKey: ship.definition.key, amount: Math.floor(buildAmount.value) }],
    });
    buildSuccess.value = true;
    // Not left to the card around it: that may be closed by now.
    void stationStore.refreshStation(stationId);
    setTimeout(() => {
      buildSuccess.value = false;
    }, 3000);
  } catch (error) {
    buildError.value = apiErrorMessage(error, 'Build order failed');
    setTimeout(() => {
      buildError.value = null;
    }, 4000);
  } finally {
    buildSubmitting.value = false;
  }
}
</script>

<template>
  <section class="flex flex-col gap-2.5" :aria-label="`Build ${ship.definition.name}`">
    <template v-if="locked">
      <p class="text-[13px] text-ui-soft">Unlocks with:</p>
      <RequirementChips :blockers="ship.blockers" />
      <CostList :costs="ship.definition.costs" />
    </template>

    <template v-else>
      <div class="flex items-center gap-2">
        <div class="flex items-center gap-1" role="group" aria-label="Amount">
          <button
            type="button"
            class="ui-btn w-10 px-0"
            aria-label="Decrease amount"
            @click="buildAmount = Math.max(1, buildAmount - 1)"
          >
            −
          </button>
          <input
            v-model.number="buildAmount"
            type="number"
            min="1"
            step="1"
            aria-label="Amount"
            class="ui-input ui-num w-16 text-center"
            @change="buildAmount = Math.max(1, Math.floor(buildAmount || 1))"
          />
          <button
            type="button"
            class="ui-btn w-10 px-0"
            aria-label="Increase amount"
            @click="buildAmount = buildAmount + 1"
          >
            +
          </button>
          <button type="button" class="ui-btn" @click="setMaxAmount">Max</button>
        </div>
        <button
          type="button"
          class="ui-btn ui-btn-primary flex-1"
          :disabled="!canSubmit"
          @click="submitBuild"
        >
          <template v-if="buildSuccess">Queued ✓</template>
          <template v-else-if="buildSubmitting">Submitting…</template>
          <template v-else-if="playerResources === null">Loading…</template>
          <template v-else>Build {{ amount }}</template>
        </button>
      </div>

      <CostList
        :costs="totalCosts"
        :stock="playerResources"
        :duration="formatBuildTime(buildSeconds)"
      />

      <div class="flex flex-col gap-1.5">
        <div class="flex items-baseline justify-between text-[13px]">
          <span class="text-ui-soft">
            Crew <span class="ui-num text-ui-bright">{{ crewNeeded }}</span>
          </span>
          <span class="text-ui-muted">
            {{ crewBuilding }}
            <span class="ui-num" :class="exceedsCapacity ? 'text-ui-red' : 'text-ui-bright'"
              >{{ crew.used + crewNeeded }} / {{ crew.capacity }}</span
            >
          </span>
        </div>
        <div class="ui-bar flex">
          <div class="h-full bg-ui-soft/50" :style="{ width: `${crewPercent(crew.used)}%` }" />
          <div
            class="h-full"
            :class="exceedsCapacity ? 'bg-ui-red' : 'bg-ui-cyan'"
            :style="{ width: `${crewPercent(crewNeeded)}%` }"
          />
        </div>
      </div>

      <p v-if="blocker" class="text-xs text-ui-amber">{{ blocker }}</p>
      <p v-if="buildError" class="text-xs text-ui-red">{{ buildError }}</p>
    </template>
  </section>
</template>
