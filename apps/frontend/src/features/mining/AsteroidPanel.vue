<script setup lang="ts">
import { computed, onUnmounted, ref, watch } from 'vue';
import { ApiError, apiClient } from '../../shared/api/api-client';
import { wsClient } from '../../shared/api/ws-client';
import { debounced } from '../../shared/lib/debounce';
import {
  activeMiners,
  asteroidName,
  estimateAssignmentCycle,
  type AsteroidDetail,
  type AsteroidVein,
  type MiningCycleEstimate,
} from '@orions-frontier/shared';
import {
  MASSIVE_ASTEROID_MINERS,
  canMineAsteroid,
  requireSpacecraft,
} from '@orions-frontier/game-config';
import AssignMinersModal from './AssignMinersModal.vue';
import RecallMinersModal from './RecallMinersModal.vue';
import {
  cargoList,
  groupAssignments,
  phaseDeadline as phaseDeadlineAt,
  phaseDescription as phaseDescriptionAt,
  phaseLabel as phaseLabelAt,
  recalledHomecomings,
  yieldPerVein,
  type Assignment,
  type Homecoming,
  type OperationGroup,
} from './miner-groups';
import { resourceColor, resourceName } from '../../shared/lib/resources';
import CostList from '../../shared/ui/CostList.vue';
import PanelShell from '../../shared/ui/PanelShell.vue';
import { resources } from '@orions-frontier/game-config';
import { formatCountdown, formatDuration, formatRate } from '../../shared/lib/format';
import { live } from '../../shared/lib/live.js';
import { useStationStore } from '../station/index.js';
import { useResearchStore } from '../research/index.js';

const { asteroidId, scannerBypass, stationId, startWith } = defineProps<{
  asteroidId: string;
  stationId: string | null;
  scannerBypass?: boolean;
  /** Opens this window at once; closing it closes the panel too. */
  startWith?: 'assign' | 'recall' | null;
}>();

const emit = defineEmits<{ close: []; refresh: [] }>();

const asteroid = ref<AsteroidDetail | null>(null);
const loading = ref(false);
const error = ref<string | null>(null);

let loadRequest = 0;
async function loadAsteroid(id: string, showLoading = true) {
  // A later click or refresh may start another load meanwhile; only the newest one answers.
  const request = ++loadRequest;
  if (showLoading) loading.value = true;
  error.value = null;
  if (showLoading) asteroid.value = null;
  try {
    const response = await apiClient.get<AsteroidDetail>(`/asteroids/${id}`, {
      params: { scannerBypass: scannerBypass },
    });
    if (request !== loadRequest) return;
    asteroid.value = response;
  } catch (cause) {
    if (request !== loadRequest) return;
    if (cause instanceof ApiError && cause.status === 404) {
      emit('close');
      return;
    }
    error.value = 'Unable to retrieve asteroid data.';
  } finally {
    // The newest load also ends a spinner a superseded first load left on.
    if (request === loadRequest) loading.value = false;
  }
}

watch(
  () => asteroidId,
  (id) => loadAsteroid(id),
  { immediate: true }
);

// Own actions and their realtime echo collapse into one reload.
const refreshAsteroid = debounced(() => loadAsteroid(asteroidId, false), 300);

const unsubMining = wsClient.on('mining_tick_completed', refreshAsteroid);
const unsubTrips = wsClient.on('transport_tick_completed', refreshAsteroid);
onUnmounted(() => {
  refreshAsteroid.cancel();
  unsubMining();
  unsubTrips();
});

const stationStore = useStationStore();
const research = useResearchStore();
const now = computed(() => live.now);
/** Idle ships of the station that may work this target (miners or salvagers, by kind and size). */
const idleCrew = computed(() => {
  const target = asteroid.value;
  const ships = (stationId && stationStore.state.details[stationId]?.fleet?.spacecrafts) || [];
  return target
    ? ships.reduce(
        (idle, s) =>
          canMineAsteroid(s.definition.key, target.size, target.kind)
            ? idle + s.amount - s.lockedAmount
            : idle,
        0
      )
    : 0;
});

// Assigning and recalling open as modals over the panel.
const action = ref<'assign' | 'recall' | null>(null);
watch(
  () => asteroidId,
  () => (action.value = null)
);

function toggleAction(next: 'assign' | 'recall') {
  action.value = action.value === next ? null : next;
}

function closeAction() {
  action.value = null;
  if (startWith) emit('close');
}

function onActionDone() {
  onChanged();
  closeAction();
}

// The windows need the asteroid's size, veins and groups.
watch(
  asteroid,
  (loaded) => {
    if (loaded && startWith) action.value = startWith;
  },
  { once: true }
);

function onChanged() {
  emit('refresh');
  refreshAsteroid();
}

const operationGroups = computed(() =>
  groupAssignments(asteroid.value?.assignments ?? [], stationId)
);

const ownGroups = computed(() =>
  operationGroups.value.filter(
    (group) => group.isOwn && group.recallRequestedAmount < group.totalAmount
  )
);

const totalRemaining = computed(
  () => asteroid.value?.veins.reduce((sum, vein) => sum + vein.remainingAmount, 0) ?? 0
);
const totalInitial = computed(
  () => asteroid.value?.veins.reduce((sum, vein) => sum + vein.initialAmount, 0) ?? 0
);

function remainingPercent(remaining: number, initial: number): number {
  return initial > 0 ? Math.min(100, Math.round((remaining / initial) * 100)) : 100;
}

const activeMinerCount = computed(
  () => asteroid.value?.assignments.reduce((sum, a) => sum + activeMiners(a), 0) ?? 0
);

function cycle(assignment: Assignment): MiningCycleEstimate | null {
  return estimateAssignmentCycle(assignment, totalRemaining.value);
}

function referenceAssignment(group: OperationGroup): Assignment | undefined {
  return group.assignments.find((assignment) => assignment.activeTrip) ?? group.assignments[0];
}

function groupFlightHours(group: OperationGroup): number {
  const assignment = referenceAssignment(group);
  return assignment ? (cycle(assignment)?.oneWayTravelHours ?? 0) : 0;
}

function groupMiningHours(group: OperationGroup): number {
  const assignment = referenceAssignment(group);
  return assignment ? (cycle(assignment)?.miningHours ?? 0) : 0;
}

function groupRoundTripHours(group: OperationGroup): number {
  const assignment = referenceAssignment(group);
  return assignment ? (cycle(assignment)?.roundTripHours ?? 0) : 0;
}

/** Width of one phase in the flight/mining/return bar, as share of the round trip. */
function phaseShare(hours: number, group: OperationGroup): string {
  return `${(hours / groupRoundTripHours(group)) * 100}%`;
}

/** Research makes cargo fractional; a lone miner claims the floored load, like the server. */
function groupLoad(group: OperationGroup): number {
  return Math.floor(referenceAssignment(group)?.spacecraftCargo ?? 0);
}

/** What leaves the asteroid per hour; depletion runs at this rate. */
const totalExtractionPerHour = computed(
  () =>
    asteroid.value?.assignments.reduce(
      (sum, item) => sum + (cycle(item)?.totalDeliveryPerHour ?? 0),
      0
    ) ?? 0
);
/** Assignments of any of the player's stations; other players' stations stay hidden. */
const ownAssignments = computed(() =>
  (asteroid.value?.assignments ?? []).filter((assignment) => assignment.stationId !== null)
);
/**
 * What the player's own miners bring home per hour. Deep Core Drilling grows it but not the
 * asteroid's loss, as in summarizeStationIncome.
 */
const totalDeliveryPerHour = computed(
  () =>
    ownAssignments.value.reduce((sum, item) => sum + (cycle(item)?.totalDeliveryPerHour ?? 0), 0) *
    research.modifiers.yield
);
const recalledCount = computed(() =>
  ownAssignments.value.reduce((sum, item) => sum + item.recallRequestedAmount, 0)
);
/** Every own miner is recalled: the rate is gone, only the last loads still arrive. */
const allRecalled = computed(
  () =>
    ownAssignments.value.length > 0 &&
    ownAssignments.value.every((assignment) => activeMiners(assignment) === 0)
);
const lastLoads = computed(() => {
  const sums: Record<string, number> = {};
  for (const assignment of ownAssignments.value) {
    for (const { resourceKey, amount } of cargoList(assignment.activeTrip?.cargoManifest)) {
      sums[resourceKey] = (sums[resourceKey] ?? 0) + amount;
    }
  }
  return cargoList(sums);
});
/** Own delivery rate that the running recalls take away. */
const recalledPerHour = computed(
  () =>
    ownAssignments.value.reduce((sum, item) => {
      const before = estimateAssignmentCycle(
        { ...item, recallRequestedAmount: 0 },
        totalRemaining.value
      );
      return sum + (before?.deliveryPerHourPerMiner ?? 0) * item.recallRequestedAmount;
    }, 0) * research.modifiers.yield
);

const homecomings = (group: OperationGroup) => recalledHomecomings(group.assignments, now.value);
const homeIn = (home: Homecoming) =>
  `${home.estimated ? '~' : ''}${formatCountdown(home.arrivesAt, now.value)}`;
const totalAmount = (list: readonly { amount: number }[]) =>
  list.reduce((sum, entry) => sum + entry.amount, 0);
/** "home in 1:31", or "first home in 1:31, all in 2:51" when they land at different times. */
function homeSummary(homes: readonly Homecoming[]): string | null {
  const first = homes[0];
  const last = homes.at(-1);
  if (!first || !last) return null;
  return first.arrivesAt === last.arrivesAt
    ? `home in ${homeIn(last)}`
    : `first home in ${homeIn(first)}, all in ${homeIn(last)}`;
}

const veinYields = computed(() =>
  yieldPerVein(asteroid.value?.veins ?? [], totalDeliveryPerHour.value)
);

const estimatedDepletionHours = computed(() =>
  totalExtractionPerHour.value > 0 ? totalRemaining.value / totalExtractionPerHour.value : 0
);

const phaseLabel = (assignment: Assignment) => phaseLabelAt(assignment, now.value);
const phaseDeadline = (assignment: Assignment) => phaseDeadlineAt(assignment, now.value);
const phaseDescription = (assignment: Assignment) => phaseDescriptionAt(assignment, now.value);

function phaseCount(group: OperationGroup, phase: string): number {
  return group.assignments.reduce(
    (sum, assignment) => sum + (phaseLabel(assignment) === phase ? activeMiners(assignment) : 0),
    0
  );
}

const nextDelivery = computed(() => {
  const returning = (asteroid.value?.assignments ?? [])
    .map((assignment) => assignment.activeTrip)
    .filter(
      (trip): trip is NonNullable<Assignment['activeTrip']> =>
        trip?.purpose === 'mining_return' && !!trip.cargoManifest
    )
    .sort((left, right) => Date.parse(left.arrivesAt) - Date.parse(right.arrivesAt));
  return returning[0] ?? null;
});
const nextDeliveryCargo = computed(() => cargoList(nextDelivery.value?.cargoManifest));

const nextEvent = computed(() => {
  const events = (asteroid.value?.assignments ?? []).flatMap((assignment) => {
    // Their card already lists when recalled miners are home.
    if (activeMiners(assignment) === 0) return [];
    const deadline = phaseDeadline(assignment);
    const shownAsDelivery =
      phaseLabel(assignment) === 'RETURNING' &&
      assignment.activeTrip?.id === nextDelivery.value?.id;
    return deadline && deadline > now.value && !shownAsDelivery
      ? [{ assignment, deadline, description: phaseDescription(assignment) }]
      : [];
  });
  return events.sort((left, right) => left.deadline - right.deadline)[0] ?? null;
});

const largeMinerNames = MASSIVE_ASTEROID_MINERS.map((key) => requireSpacecraft(key).name).join(
  ', '
);

const veinHelpOpen = ref(false);

const VEIN_TYPE_LABELS: Record<string, string> = {
  primary: 'Primary',
  secondary: 'Secondary',
  trace: 'Trace',
};

const primaryVein = computed<AsteroidVein | undefined>(() =>
  asteroid.value?.veins.find((v) => v.veinType === 'primary')
);
const name = computed(() => (asteroid.value ? asteroidName(asteroid.value) : ''));
/** Debris and wrecks are worked by salvagers, rock by miners. */
const crew = computed(() =>
  (asteroid.value?.kind ?? 'asteroid') === 'asteroid' ? 'miners' : 'salvagers'
);

function formatCoord(n: number) {
  return n.toFixed(1);
}

const PHASES = [
  { key: 'OUTBOUND', label: 'outbound', style: 'bg-[#0d2238] text-ui-blue' },
  { key: 'MINING', label: 'mining', style: 'bg-[#2a200b] text-ui-amber' },
  { key: 'RETURNING', label: 'returning', style: 'bg-[#2b170c] text-ui-orange' },
  { key: 'WAITING', label: 'waiting', style: 'bg-ui-line text-ui-muted' },
] as const;
</script>

<template>
  <PanelShell label="Asteroid details" @close="emit('close')">
    <template #title>
      <span
        class="mr-2 inline-block h-3 w-3 rounded-full align-middle"
        :style="{ background: primaryVein ? resourceColor(primaryVein.resourceKey) : '#555' }"
      />{{ name }}
    </template>

    <div v-if="loading" class="flex flex-1 items-center justify-center text-ui-muted">
      <span class="animate-pulse">Scanning…</span>
    </div>
    <div v-else-if="error" class="flex flex-1 items-center justify-center text-ui-red">
      {{ error }}
    </div>

    <div v-else-if="asteroid" class="flex flex-1 flex-col gap-5 overflow-y-auto px-[18px] py-4">
      <p v-if="asteroid.size === 'massive' && crew === 'miners'" class="text-[13px] text-ui-amber">
        Massive asteroid: only large miners ({{ largeMinerNames }}) can mine it.
      </p>
      <!-- Reserve -->
      <section class="flex flex-col gap-2">
        <div class="flex items-center justify-between">
          <h3 class="ui-label">Reserve</h3>
          <button
            type="button"
            class="flex h-6 w-6 items-center justify-center rounded-full border border-ui-line text-xs text-ui-soft transition-colors hover:border-ui-cyan hover:text-ui-bright"
            :class="{ 'border-ui-cyan text-ui-bright': veinHelpOpen }"
            aria-label="How veins work"
            :aria-expanded="veinHelpOpen"
            aria-controls="vein-help"
            @click="veinHelpOpen = !veinHelpOpen"
          >
            i
          </button>
        </div>
        <div
          v-if="veinHelpOpen"
          id="vein-help"
          class="flex flex-col gap-1.5 rounded-lg border border-ui-line bg-ui-panel p-3 text-[13px] text-ui-soft"
        >
          <p>
            Veins are ranked by size: <span class="text-ui-text">Primary</span> holds the most,
            <span class="text-ui-text">Secondary</span> less,
            <span class="text-ui-text">Trace</span>
            only a little. On an asteroid that is roughly 70 / 25 / 5 % of the reserve.
          </p>
          <p>
            Every load takes from all veins you can see, in proportion to what is left, so each
            delivery brings mostly the primary resource. A resource you have not researched yet
            stays where it is.
          </p>
        </div>
        <template v-if="asteroid.scanned">
          <div class="flex items-baseline justify-between gap-3">
            <span class="ui-num text-[22px] font-semibold text-ui-bright">
              {{ totalRemaining.toLocaleString('en-US') }}
              <span class="text-sm font-normal text-ui-dim"
                >/ {{ totalInitial.toLocaleString('en-US') }}</span
              >
            </span>
            <span class="text-[13px] text-ui-soft">
              {{ remainingPercent(totalRemaining, totalInitial) }}% left
            </span>
          </div>
          <div
            class="ui-bar"
            role="meter"
            :aria-valuenow="remainingPercent(totalRemaining, totalInitial)"
            aria-valuemin="0"
            aria-valuemax="100"
            aria-label="Reserve left"
          >
            <div
              class="h-full rounded-full transition-[width] duration-700"
              :style="{
                width: `${remainingPercent(totalRemaining, totalInitial)}%`,
                background: primaryVein ? resourceColor(primaryVein.resourceKey) : '#5fd6e6',
              }"
            />
          </div>
          <span v-if="estimatedDepletionHours > 0" class="text-[13px] text-ui-soft">
            Depleted in
            <strong class="ui-num font-semibold text-ui-amber">{{
              formatDuration(estimatedDepletionHours)
            }}</strong>
            at the current rate
          </span>
          <ul v-if="asteroid.veins.length > 0" class="mt-1 flex flex-col gap-1.5">
            <li
              v-for="{ vein, perHour } in veinYields"
              :key="vein.id"
              class="flex items-center justify-between gap-3 text-[13px]"
            >
              <span class="flex min-w-0 flex-1 items-center gap-2">
                <img
                  :src="resources[vein.resourceKey].image"
                  alt=""
                  class="h-4 w-4 shrink-0 object-contain"
                />
                <span class="text-ui-text">{{ resourceName(vein.resourceKey) }}</span>
                <span class="text-xs text-ui-dim">{{ VEIN_TYPE_LABELS[vein.veinType] }}</span>
              </span>
              <span class="ui-num text-ui-soft">{{
                vein.remainingAmount.toLocaleString('en-US')
              }}</span>
              <span
                v-if="totalDeliveryPerHour > 0"
                class="ui-num w-16 text-right"
                :class="perHour >= 1 ? 'text-ui-cyan' : 'text-ui-dim'"
                >~{{ formatRate(perHour) }}/h</span
              >
            </li>
          </ul>
          <p v-if="asteroid.veins.length === 0" class="text-ui-soft">No veins detected.</p>
        </template>
        <p v-else-if="crew === 'miners'" class="text-ui-soft">
          Outside scanner range. Composition and reserve stay unknown until your miners return their
          first cargo, or until a scanner upgrade brings it into range.
        </p>
        <p v-else class="text-ui-soft">
          Outside scanner range. Salvagers need it in scanner range; a scanner upgrade or a station
          nearby reveals its cargo.
        </p>
      </section>

      <template v-if="asteroid.operationsVisible && asteroid.assignments.length > 0">
        <div class="grid grid-cols-2 gap-2.5">
          <div class="ui-card gap-1">
            <span class="text-xs text-ui-muted">Next delivery</span>
            <template v-if="nextDelivery">
              <span class="ui-num text-lg font-semibold text-ui-bright">{{
                formatCountdown(Date.parse(nextDelivery.arrivesAt), now)
              }}</span>
              <CostList :costs="nextDeliveryCargo" aria-label="Cargo" />
            </template>
            <span v-else class="text-[13px] text-ui-soft">Cargo not loaded yet</span>
          </div>
          <div v-if="allRecalled" class="ui-card gap-1">
            <span class="text-xs text-ui-muted">Still coming</span>
            <template v-if="lastLoads.length > 0">
              <span class="ui-num text-lg font-semibold text-ui-cyan">{{
                totalAmount(lastLoads).toLocaleString('en-US')
              }}</span>
              <CostList :costs="lastLoads" aria-label="Last loads" />
            </template>
            <span v-else class="text-[13px] text-ui-soft"
              >Nothing, your {{ crew }} return empty</span
            >
          </div>
          <div v-else class="ui-card gap-1">
            <span class="text-xs text-ui-muted">Yield</span>
            <!-- Mixed asteroids break the yield down per vein in the reserve list. -->
            <span class="ui-num flex items-center gap-1.5 text-lg font-semibold text-ui-cyan">
              <img
                v-if="asteroid.veins.length === 1 && asteroid.veins[0]"
                :src="resources[asteroid.veins[0].resourceKey].image"
                :alt="resourceName(asteroid.veins[0].resourceKey)"
                class="h-5 w-5 object-contain"
              />~{{ formatRate(totalDeliveryPerHour) }}/h</span
            >
            <span class="text-xs text-ui-muted"
              >{{ formatRate(totalExtractionPerHour) }}/h extraction</span
            >
            <span v-if="recalledPerHour > 0" class="text-xs text-ui-amber"
              >was ~{{ formatRate(totalDeliveryPerHour + recalledPerHour) }}/h before recall</span
            >
          </div>
        </div>

        <section class="flex flex-col gap-2">
          <h3 class="ui-label">
            Assigned {{ crew }} ({{ activeMinerCount }})<template v-if="recalledCount > 0">
              · {{ recalledCount }} recalled</template
            >
          </h3>
          <article v-for="group in operationGroups" :key="group.key" class="ui-card">
            <div class="flex items-baseline justify-between gap-2">
              <span class="font-semibold text-ui-bright">
                {{ group.activeAmount || group.totalAmount }}× {{ group.spacecraftName }}
              </span>
              <span v-if="!group.isOwn" class="text-xs text-ui-dim">other station</span>
              <span v-else-if="group.recallRequestedAmount" class="text-xs text-ui-amber">
                {{
                  group.activeAmount === 0 ? 'Recalled' : `${group.recallRequestedAmount} recalled`
                }}
              </span>
            </div>
            <template v-if="group.activeAmount === 0">
              <p v-if="homecomings(group).length > 1" class="text-[13px] text-ui-soft">
                All home in
                <strong
                  v-for="home in homecomings(group).slice(-1)"
                  :key="home.assignment.id"
                  class="ui-num text-ui-bright"
                  >{{ homeIn(home) }}</strong
                >
              </p>
              <ul class="flex flex-col gap-1.5 text-[13px]">
                <li
                  v-for="home in homecomings(group)"
                  :key="home.assignment.id"
                  class="grid grid-cols-[6.5rem_1fr_auto] items-baseline gap-2"
                >
                  <span class="text-ui-text">{{ home.amount }} {{ home.phase }}</span>
                  <span class="text-ui-soft"
                    >home in <span class="ui-num text-ui-bright">{{ homeIn(home) }}</span></span
                  >
                  <span class="text-ui-muted">{{
                    home.cargo.length > 0
                      ? `${totalAmount(home.cargo).toLocaleString('en-US')} cargo`
                      : 'returns empty'
                  }}</span>
                </li>
              </ul>
            </template>
            <template v-else>
              <div class="flex flex-wrap gap-1.5">
                <template v-for="phase in PHASES" :key="phase.key">
                  <span
                    v-if="phaseCount(group, phase.key) > 0"
                    class="ui-num rounded px-2 py-0.5 text-xs"
                    :class="phase.style"
                    >{{ phaseCount(group, phase.key) }} {{ phase.label }}</span
                  >
                </template>
              </div>
              <div
                v-if="groupRoundTripHours(group) > 0"
                class="flex h-1.5 overflow-hidden rounded-full bg-ui-line"
                aria-hidden="true"
              >
                <span
                  class="bg-ui-blue"
                  :style="{ width: phaseShare(groupFlightHours(group), group) }"
                />
                <span
                  class="bg-ui-amber"
                  :style="{ width: phaseShare(groupMiningHours(group), group) }"
                />
                <span
                  class="bg-ui-orange"
                  :style="{ width: phaseShare(groupFlightHours(group), group) }"
                />
              </div>
              <dl class="grid grid-cols-4 gap-2 text-xs text-ui-muted">
                <div class="flex flex-col gap-0.5">
                  <dt>Flight</dt>
                  <dd class="ui-num text-[13px] text-ui-text">
                    {{ formatDuration(groupFlightHours(group)) }}
                  </dd>
                </div>
                <div class="flex flex-col gap-0.5">
                  <dt>Mining</dt>
                  <dd class="ui-num text-[13px] text-ui-text">
                    {{ formatDuration(groupMiningHours(group)) }}
                  </dd>
                </div>
                <div class="flex flex-col gap-0.5">
                  <dt>Round trip</dt>
                  <dd class="ui-num text-[13px] text-ui-text">
                    {{ formatDuration(groupRoundTripHours(group)) }}
                  </dd>
                </div>
                <div class="flex flex-col gap-0.5">
                  <dt>Load each</dt>
                  <dd class="ui-num text-[13px] text-ui-text">{{ groupLoad(group) }}</dd>
                </div>
              </dl>
              <p v-if="homeSummary(homecomings(group))" class="text-[13px] text-ui-amber">
                {{ group.recallRequestedAmount }} recalled, {{ homeSummary(homecomings(group)) }}
              </p>
            </template>
          </article>
          <p v-if="nextEvent" class="text-[13px] text-ui-soft">
            Next: {{ nextEvent.description }} ({{ nextEvent.assignment.spacecraftName }}) in
            <strong class="ui-num text-ui-bright">{{
              formatCountdown(nextEvent.deadline, now)
            }}</strong>
          </p>
        </section>
      </template>

      <section
        v-else
        class="flex flex-col gap-1 rounded-lg border border-dashed border-ui-line-strong p-3.5"
      >
        <span class="font-semibold text-ui-bright">No {{ crew }} here yet</span>
        <span class="text-[13px] text-ui-soft">
          Assign {{ crew }} to see flight times, deliveries and depletion for this
          {{ asteroid.kind === 'asteroid' ? 'asteroid' : name.toLowerCase() }}.
        </span>
      </section>

      <section
        v-if="idleCrew > 0 && asteroid.scanned && totalRemaining > 0"
        class="flex flex-col gap-1 rounded-lg border border-dashed border-[#2b8a99] p-3.5"
      >
        <span class="font-semibold text-ui-cyan">More output possible</span>
        <span class="text-[13px] text-ui-soft">
          {{ idleCrew }} {{ idleCrew === 1 ? `${crew.slice(0, -1)} is` : `${crew} are` }} idle at
          {{ stationId ? stationStore.stationName(stationId) : 'your station' }}.
        </span>
      </section>

      <span class="ui-num mt-auto text-xs text-ui-dim">
        X {{ formatCoord(asteroid.x) }}, Y {{ formatCoord(asteroid.y) }}, chunk
        {{ asteroid.chunkX }}:{{ asteroid.chunkY }}
      </span>
    </div>

    <div class="flex gap-2 border-t border-ui-line px-[18px] py-4">
      <button
        type="button"
        class="ui-btn ui-btn-primary flex-1"
        :disabled="!stationId || (crew === 'salvagers' && asteroid?.scanned === false)"
        @click="toggleAction('assign')"
      >
        {{ ownGroups.length > 0 ? `Assign more ${crew}` : `Assign ${crew}` }}
      </button>
      <button
        v-if="ownGroups.length > 0"
        type="button"
        class="ui-btn ui-btn-danger"
        @click="toggleAction('recall')"
      >
        Recall
      </button>
    </div>

    <AssignMinersModal
      v-if="action === 'assign' && stationId"
      :title="`Assign ${crew} to ${name}`"
      :asteroid-id="asteroidId"
      :asteroid-size="asteroid?.size ?? 'small'"
      :asteroid-kind="asteroid?.kind ?? 'asteroid'"
      :station-id="stationId"
      :veins="asteroid?.scanned ? asteroid.veins : null"
      :current-extraction-per-hour="totalExtractionPerHour"
      :current-yield-per-hour="totalDeliveryPerHour"
      @close="closeAction"
      @done="onActionDone"
      @changed="onChanged"
    />
    <RecallMinersModal
      v-if="action === 'recall'"
      :title="`Recall ${crew} from ${name}`"
      :own-groups="ownGroups"
      :asteroid-id="asteroidId"
      :asteroid-kind="asteroid?.kind ?? 'asteroid'"
      :veins="asteroid?.scanned ? asteroid.veins : null"
      :current-extraction-per-hour="totalExtractionPerHour"
      :current-yield-per-hour="totalDeliveryPerHour"
      @close="closeAction"
      @done="onActionDone"
      @changed="onChanged"
    />
  </PanelShell>
</template>
