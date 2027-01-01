<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { requireSpacecraft } from '@orions-frontier/game-config';
import type { AsteroidKind, AsteroidVein } from '@orions-frontier/shared';
import { apiClient, apiErrorMessage } from '../../shared/api/api-client';
import UiModal from '../../shared/ui/UiModal.vue';
import { formatCountdown, formatDuration, formatRate } from '../../shared/lib/format';
import { live } from '../../shared/lib/live.js';
import { FleetPlan, planWindow, ShipPickCard } from '../fleet/index.js';
import { useResearchStore } from '../research/index.js';
import { planRecall, recalledPerHour, type Homecoming, type OperationGroup } from './miner-groups';
import ResourceYields from './ResourceYields.vue';

const {
  title,
  asteroidId,
  asteroidKind,
  ownGroups,
  veins,
  currentExtractionPerHour,
  currentYieldPerHour,
} = defineProps<{
  title: string;
  /** Own groups that still have active miners here. */
  ownGroups: OperationGroup[];
  asteroidId: string;
  asteroidKind: AsteroidKind;
  /** What is left per resource; null while it is unknown outside the scanner. */
  veins: readonly AsteroidVein[] | null;
  /** What all miners there take per hour, other players' included. */
  currentExtractionPerHour: number;
  /** What the player's own of them deliver per hour with research, as the panel's Yield shows it. */
  currentYieldPerHour: number;
}>();
const emit = defineEmits<{ close: []; done: []; changed: [] }>();

const crew = computed(() => (asteroidKind === 'asteroid' ? 'miner' : 'salvager'));
const research = useResearchStore();

const rows = computed(() =>
  ownGroups.map((group) => {
    const assignment = group.assignments[0];
    const definition = assignment ? requireSpacecraft(assignment.spacecraftKey) : null;
    return {
      group,
      definition,
      cargo: assignment?.spacecraftCargo ?? 0,
      miningRate: assignment?.spacecraftMiningRate ?? 0,
    };
  })
);
const amounts = ref<Record<string, number>>({});
const amountOf = (group: OperationGroup) => amounts.value[group.key] ?? 0;
// Never go past what still mines, also when the panel reloads its assignments.
watch(
  () => ownGroups,
  (groups) => {
    for (const group of groups) {
      if (amountOf(group) > group.activeAmount) amounts.value[group.key] = group.activeAmount;
    }
  }
);

const selectAll = () => {
  for (const group of ownGroups) amounts.value[group.key] = group.activeAmount;
};

const total = computed(() => ownGroups.reduce((sum, group) => sum + amountOf(group), 0));
const plan = computed(() =>
  ownGroups.flatMap((group) => planRecall(group, amountOf(group), live.now))
);
/** Rates below this are only rounding left over from recalling everyone. */
const NO_RATE = 1e-6;
const rateLeft = (rate: number) => (rate < NO_RATE ? 0 : rate);
/** What stays once the picked ships leave; null while none are picked. */
const after = computed(() => {
  if (total.value === 0) return null;
  const extraction = recalledPerHour(plan.value);
  return {
    extraction: rateLeft(currentExtractionPerHour - extraction),
    yield: rateLeft(currentYieldPerHour - extraction * research.modifiers.yield),
  };
});
const remaining = computed(
  () => veins?.reduce((sum, vein) => sum + vein.remainingAmount, 0) ?? null
);
const emptyIn = (rate: number) => {
  if (remaining.value === null) return 'Unknown';
  return rate > 0 ? formatDuration(remaining.value / rate) : 'Never';
};
const homecomings = computed(() =>
  plan.value
    .flatMap((part) => part.home ?? [])
    .sort((left, right) => left.arrivesAt - right.arrivesAt)
);
const firstHome = computed(() => homecomings.value[0]);
const lastHome = computed(() => homecomings.value.at(-1));
const homeIn = (home: Homecoming) =>
  `${home.estimated ? '~' : ''}${formatCountdown(home.arrivesAt, live.now)}`;

const recalling = ref(false);
const error = ref<string | null>(null);
const submitLabel = computed(() => {
  if (recalling.value) return 'Requesting…';
  if (total.value === 0) return 'Recall';
  return `Recall ${total.value} ${crew.value}${total.value === 1 ? '' : 's'}`;
});

const formatNumber = (value: number) => value.toLocaleString('en-US', { maximumFractionDigits: 0 });

async function submit() {
  recalling.value = true;
  error.value = null;
  try {
    const recalls = plan.value.map(({ assignment, amount }) =>
      apiClient.delete(`/asteroids/${asteroidId}/assignments/${assignment.id}?amount=${amount}`)
    );
    const failed = (await Promise.allSettled(recalls)).find(
      (result): result is PromiseRejectedResult => result.status === 'rejected'
    );
    if (!failed) {
      emit('done');
      return;
    }
    error.value = apiErrorMessage(failed.reason, 'Recall failed');
    // Part of the miners may be recalled already; reload so the modal shows what is left.
    amounts.value = {};
    emit('changed');
  } finally {
    recalling.value = false;
  }
}
</script>

<template>
  <UiModal
    :title="title"
    v-bind="rows.length > 0 ? planWindow(rows.length) : { size: 'sm' }"
    flush
    :dirty="total > 0"
    @close="emit('close')"
  >
    <p v-if="rows.length === 0" class="px-5 py-4 text-ui-soft">No active miner groups assigned.</p>
    <FleetPlan
      v-else
      :label="crew === 'miner' ? 'Mining here' : 'Salvaging here'"
      :types="rows.length"
      :picked="total > 0"
      @all="selectAll"
      @clear="amounts = {}"
    >
      <ShipPickCard
        v-for="row in rows"
        :key="row.group.key"
        :model-value="amountOf(row.group)"
        :ship-key="row.definition?.key"
        :name="row.group.spacecraftName"
        :role="row.definition?.role ?? 'miner'"
        :image="row.definition?.image ?? null"
        :available="row.group.activeAmount"
        :note="`${row.group.activeAmount} ${crew === 'miner' ? 'mining' : 'salvaging'}`"
        :stats="[
          { label: 'Cargo', value: formatNumber(row.cargo) },
          { label: 'Mining', value: formatNumber(row.miningRate) },
        ]"
        verb="recall"
        @update:model-value="amounts[row.group.key] = $event"
      />

      <template #aside>
        <h3 class="font-semibold text-ui-soft">What happens</h3>
        <p class="text-ui-soft">
          Recalled {{ crew }}s finish their current trip, then stay at the station. Those at work or
          flying home bring their cargo; those still on the way out return empty.
        </p>
        <p class="text-ui-soft">The rest keeps working.</p>
        <!-- Always there, so the window does not grow under the pointer while picking. -->
        <dl class="flex flex-col gap-1 text-ui-soft">
          <div class="flex items-baseline justify-between gap-3">
            <dt>First home in</dt>
            <dd class="ui-num font-semibold text-ui-bright">
              {{ firstHome ? homeIn(firstHome) : '—' }}
            </dd>
          </div>
          <div class="flex items-baseline justify-between gap-3">
            <dt>All home in</dt>
            <dd class="ui-num font-semibold text-ui-bright">
              {{ lastHome ? homeIn(lastHome) : '—' }}
            </dd>
          </div>
          <div class="flex items-baseline justify-between gap-3">
            <dt>Empty in</dt>
            <dd class="ui-num flex flex-wrap items-baseline justify-end gap-x-2">
              <template v-if="after && remaining !== null">
                <span>{{ emptyIn(currentExtractionPerHour) }}</span>
                <span class="text-ui-dim" aria-label="becomes">→</span>
              </template>
              <span class="font-semibold text-ui-amber">{{
                emptyIn(after ? after.extraction : currentExtractionPerHour)
              }}</span>
            </dd>
          </div>
        </dl>
      </template>
    </FleetPlan>

    <ResourceYields
      v-if="rows.length > 0"
      :veins="veins"
      :current="currentYieldPerHour"
      :after="after?.yield ?? null"
    />

    <template #footer>
      <dl v-if="rows.length > 0" class="mr-auto" aria-live="polite">
        <dt class="text-xs text-ui-muted">Your yield here</dt>
        <dd class="flex flex-wrap items-baseline gap-x-2">
          <span class="ui-num text-lg text-ui-soft">~{{ formatRate(currentYieldPerHour) }}/h</span>
          <span class="text-ui-dim" aria-label="becomes">→</span>
          <span class="ui-num text-[26px] leading-tight text-ui-cyan">{{
            after ? `~${formatRate(after.yield)}/h` : '—'
          }}</span>
          <span v-if="after" class="text-[13px] text-ui-muted">
            <span class="ui-num text-ui-red"
              >−{{ formatRate(currentYieldPerHour - after.yield) }}/h</span
            >
            without these {{ crew }}s
          </span>
        </dd>
      </dl>
      <p v-if="error" class="ui-error" role="alert">{{ error }}</p>
      <button type="button" class="ui-btn" @click="emit('close')">Cancel</button>
      <button
        v-if="rows.length > 0"
        type="button"
        :disabled="recalling || total === 0"
        class="ui-btn ui-btn-danger h-11 px-5"
        @click="submit"
      >
        {{ submitLabel }}
      </button>
    </template>
  </UiModal>
</template>
