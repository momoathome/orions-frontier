<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import {
  getBuilding,
  getResearchDefinition,
  researchDefinitions,
} from '@orions-frontier/game-config';
import {
  buildingKeys,
  getCostShortfall,
  QUEUE_LIMIT,
  researchKeys,
  type BuildingKey,
  type Requirements,
  type Station,
  type StationBuildingWithDefinition,
  type UserResourceSummary,
} from '@orions-frontier/shared';
import { apiErrorMessage } from '../../shared/api/api-client';
import {
  formatBlockers,
  formatBuildTime,
  formatResearchEffect,
  formatShortfall,
} from '../../shared/lib/format';
import { useResearchStore } from './store.js';
import CostList from '../../shared/ui/CostList.vue';
import ResearchDock from './ResearchDock.vue';
import { LANES, leaves, revealedResources, unlocks } from './research-layout';

// Stations come in as props: research sits below the station feature and does not import it.
const { nodeId, stationId, stations, details } = defineProps<{
  nodeId: string | null;
  stationId: string;
  stations: readonly Station[];
  details: Readonly<
    Record<
      string,
      { buildings: StationBuildingWithDefinition[]; resources: UserResourceSummary | null }
    >
  >;
}>();
const emit = defineEmits<{
  ship: [key: string];
  defense: [];
  building: [key: BuildingKey];
  close: [];
}>();
const research = useResearchStore();
// Pays from the open station until the player picks another one.
const chosenStationId = ref<string | null>(null);
const payingStationId = computed({
  get: () => chosenStationId.value ?? stationId,
  set: (value: string) => (chosenStationId.value = value),
});
const busy = ref(false);
const error = ref<string | null>(null);
watch(
  () => nodeId,
  () => (error.value = null)
);

const tech = computed(
  () =>
    research.state.research?.technologies.find((entry) => entry.definition.key === nodeId) ?? null
);
const leaf = computed(() => leaves.find((entry) => entry.id === nodeId) ?? null);

// Research checks the account's highest building; ships and defenses the building station (E2).
const highestBuilding = (key: BuildingKey) =>
  Math.max(
    key === 'laboratory' ? (research.state.research?.highestLaboratory ?? 0) : 0,
    ...Object.values(details).map(
      (detail) => detail.buildings.find((b) => b.definition.key === key)?.level ?? 0
    )
  );
const stationBuilding = (key: BuildingKey) =>
  details[stationId]?.buildings.find((b) => b.definition.key === key)?.level ?? 0;

function requirementRows(requirements: Requirements, buildingLevel: (key: BuildingKey) => number) {
  return [
    ...researchKeys.flatMap((key) => {
      const level = requirements.research?.[key];
      return level === undefined
        ? []
        : [
            {
              id: key,
              open: () => {
                research.openView(key);
              },
              label: `${getResearchDefinition(key)?.name ?? key} ${level}`,
              current: research.levels[key] ?? 0,
              level,
            },
          ];
    }),
    ...buildingKeys.flatMap((key) => {
      const level = requirements.buildings?.[key];
      return level === undefined
        ? []
        : [
            {
              id: key,
              open: () => {
                emit('building', key);
              },
              label: `${getBuilding(key).name} ${level}`,
              current: buildingLevel(key),
              level,
            },
          ];
    }),
  ];
}

const requirements = computed(() => {
  const next = tech.value?.next;
  if (next) {
    // Every research level is capped by the Laboratory level, on top of the tier gate.
    const laboratory = Math.max(next.requirements.buildings?.laboratory ?? 0, next.level);
    return requirementRows(
      { ...next.requirements, buildings: { ...next.requirements.buildings, laboratory } },
      highestBuilding
    );
  }
  return leaf.value ? requirementRows(leaf.value.requirements, stationBuilding) : [];
});

const laneOf = (key: string | undefined) => LANES.find((entry) => entry.key === key);
/** "Level 2 of 5", or for a one-level research whether it is done. */
const levelText = computed(() => {
  const value = tech.value;
  if (!value) return '';
  if (value.definition.maxLevel > 1) return `Level ${value.level} of ${value.definition.maxLevel}`;
  return value.level > 0 ? 'Researched' : 'Not researched';
});
/** Heads the cost card: the level it buys, or just "Research" for a one-level research. */
const costTitle = computed(() => {
  const value = tech.value;
  return value?.next && value.definition.maxLevel > 1 ? `Level ${value.next.level}` : 'Research';
});
const lane = computed(() => laneOf(tech.value?.definition.lane ?? leaf.value?.lane));
/** Research that asks for this one, with the level it asks for. */
const leadsTo = computed(() => {
  const key = tech.value?.definition.key;
  if (!key) return [];
  return researchDefinitions.flatMap((definition) => {
    const level = definition.requirements.research?.[key];
    return level === undefined
      ? []
      : [
          {
            key: definition.key,
            name: definition.name,
            level,
            color: laneOf(definition.lane)?.color,
          },
        ];
  });
});
const opens = computed(() => {
  const key = tech.value?.definition.key;
  return key ? (unlocks.get(key) ?? []) : [];
});
const reveals = computed(() => (tech.value ? revealedResources(tech.value.definition.key) : []));
const effect = computed(() => {
  const value = tech.value;
  const definition = value?.definition;
  if (!value || !definition?.effect) return null;
  return {
    label: definition.effect.label,
    now: formatResearchEffect(definition.effect, value.level),
    next: value.next ? formatResearchEffect(definition.effect, value.next.level) : null,
  };
});

const payingStock = computed(() => details[payingStationId.value]?.resources ?? null);
const shortfall = computed(() => {
  const next = tech.value?.next;
  const stock = payingStock.value;
  return next && stock
    ? formatShortfall(getCostShortfall(next.costs, stock.resources, stock.rates))
    : null;
});

const queue = computed(() => research.state.research?.queue ?? []);
/** A new level waits in the queue while every slot is busy or an earlier level is still pending. */
const startsNow = computed(() => {
  const value = tech.value;
  const slots = research.state.research?.slots ?? 1;
  return value !== null && research.running.length < slots && value.queuedLevel === value.level;
});

const startLabel = computed(() => (startsNow.value ? 'Start research' : 'Add to queue'));

/** The exact reason the start button is disabled, in the order a player fixes it. */
const lockReason = computed(() => {
  const value = tech.value;
  if (!value?.next) return null;
  if (value.blockers.length > 0) return formatBlockers(value.blockers);
  // The server refuses a full queue even when the level would start at once.
  if (queue.value.length >= QUEUE_LIMIT) {
    return `Queue is full (${QUEUE_LIMIT} jobs)`;
  }
  return shortfall.value;
});

async function act(action: () => Promise<void>, fallback: string) {
  busy.value = true;
  error.value = null;
  try {
    await action();
  } catch (cause) {
    error.value = apiErrorMessage(cause, fallback);
  } finally {
    busy.value = false;
  }
}

const startResearch = () => {
  const key = tech.value?.definition.key;
  if (key)
    void act(
      () => research.startResearch(key, payingStationId.value),
      'Research could not be started'
    );
};
const shipStats = computed(() => {
  const value = leaf.value;
  if (value?.kind !== 'ship') return [];
  const { ship } = value;
  return [
    { label: 'Attack', value: ship.attack },
    { label: 'Defense', value: ship.defense },
    { label: 'Speed', value: ship.speed },
    { label: 'Cargo', value: ship.cargo },
    { label: 'Mining', value: ship.miningRate },
    { label: 'Crew', value: ship.crew },
  ].filter((stat) => stat.value > 0);
});
</script>

<template>
  <aside class="flex flex-col border-ui-line bg-ui-panel text-sm" aria-label="Research details">
    <!-- In a narrow window only the dock stays until a node is picked. -->
    <div
      class="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-5"
      :class="{ '@max-[860px]/window:hidden': !nodeId }"
    >
      <p v-if="!tech && !leaf" class="text-ui-muted">
        Select a research to see what it does, what it needs and what it costs.
      </p>

      <template v-if="tech">
        <header class="flex items-start justify-between gap-3">
          <div class="flex flex-col gap-1">
            <span class="text-xs font-semibold" :style="{ color: lane?.color }"
              >{{ lane?.label }} · Tier {{ tech.definition.tier }}</span
            >
            <h3 class="text-[22px] font-semibold leading-tight text-ui-bright">
              {{ tech.definition.name }}
            </h3>
            <span class="ui-num text-[13px] text-ui-muted"
              >{{ levelText
              }}<span v-if="tech.queuedLevel > tech.level" class="text-ui-amber">
                · queued to {{ tech.queuedLevel }}</span
              ></span
            >
          </div>
          <button
            type="button"
            class="ui-btn ui-btn-icon @min-[861px]/window:hidden"
            aria-label="Close details"
            @click="emit('close')"
          >
            ✕
          </button>
        </header>
        <p class="leading-relaxed text-ui-soft">{{ tech.definition.description }}</p>

        <div
          v-if="effect"
          class="flex items-baseline justify-between gap-3 rounded-md border border-ui-line bg-ui-card px-3 py-2 text-[13px] text-ui-soft"
        >
          <span>{{ effect.label }}</span>
          <span class="flex items-baseline gap-2">
            <span class="ui-num text-ui-bright">{{ effect.now }}</span>
            <template v-if="effect.next">
              <span class="text-ui-dim">→</span>
              <span class="ui-num font-semibold text-ui-green">{{ effect.next }}</span>
            </template>
          </span>
        </div>
      </template>

      <template v-else-if="leaf">
        <header class="flex items-start justify-between gap-3">
          <div class="flex flex-col gap-1">
            <span class="text-xs font-semibold" :style="{ color: lane?.color }">{{
              leaf.kind === 'ship' ? 'Spacecraft' : 'Defense'
            }}</span>
            <h3 class="text-[22px] font-semibold leading-tight text-ui-bright">{{ leaf.name }}</h3>
          </div>
          <button
            type="button"
            class="ui-btn ui-btn-icon @min-[861px]/window:hidden"
            aria-label="Close details"
            @click="emit('close')"
          >
            ✕
          </button>
        </header>
        <p class="leading-relaxed text-ui-soft">
          {{ leaf.kind === 'ship' ? leaf.ship.description : leaf.upgrade.description }}
        </p>
        <dl v-if="shipStats.length > 0" class="grid grid-cols-3 gap-2 text-xs text-ui-muted">
          <div v-for="stat in shipStats" :key="stat.label" class="flex flex-col">
            <dt>{{ stat.label }}</dt>
            <dd class="ui-num text-sm text-ui-bright">{{ stat.value }}</dd>
          </div>
        </dl>
        <CostList v-if="leaf.kind === 'ship'" :costs="leaf.ship.costs" />
      </template>

      <section
        v-if="requirements.length > 0"
        class="flex flex-col gap-1.5 border-t border-ui-line pt-4"
      >
        <h4 class="ui-label">Requires</h4>
        <ul class="flex flex-col gap-1 text-[13px]">
          <li v-for="row in requirements" :key="row.id" class="flex items-center gap-2.5">
            <span
              class="size-2 shrink-0 rounded-[2px]"
              :class="row.current >= row.level ? 'bg-ui-cyan' : 'bg-ui-line-strong'"
              aria-hidden="true"
            />
            <span class="sr-only">{{ row.current >= row.level ? 'Met:' : 'Missing:' }}</span>
            <button
              type="button"
              class="ui-touch text-left text-ui-text hover:text-ui-cyan hover:underline"
              @click="row.open"
            >
              {{ row.label }}
            </button>
            <span class="ui-num ml-auto text-xs text-ui-dim">now {{ row.current }}</span>
          </li>
        </ul>
      </section>

      <section v-if="leadsTo.length > 0" class="flex flex-col gap-1.5">
        <h4 class="ui-label">Leads to</h4>
        <ul class="flex flex-col gap-1 text-[13px]">
          <li v-for="item in leadsTo" :key="item.key" class="flex items-center gap-2.5">
            <span
              class="size-2 shrink-0 rounded-[2px]"
              :style="{ background: item.color }"
              aria-hidden="true"
            />
            <button
              type="button"
              class="ui-touch text-left text-ui-text hover:text-ui-cyan hover:underline"
              @click="research.openView(item.key)"
            >
              {{ item.name }}
            </button>
            <span v-if="item.level > 1" class="ui-num ml-auto text-xs text-ui-dim"
              >needs {{ item.level }}</span
            >
          </li>
        </ul>
      </section>

      <section v-if="opens.length + reveals.length > 0" class="flex flex-col gap-1.5">
        <h4 class="ui-label">Unlocks</h4>
        <div class="flex flex-wrap gap-1.5">
          <span
            v-for="resource in reveals"
            :key="resource.key"
            class="flex items-center gap-1.5 rounded-md bg-ui-card px-2.5 py-0.5 text-xs text-ui-text"
          >
            <img :src="resource.image" alt="" class="h-4 w-4 object-contain" />{{ resource.name }}
          </span>
          <span
            v-for="entry in opens"
            :key="entry.leaf.id"
            class="rounded-md bg-ui-card px-2.5 py-0.5 text-xs text-ui-text"
            >{{ entry.leaf.name
            }}<span v-if="entry.level > 1" class="text-ui-muted">
              at Lv {{ entry.level }}</span
            ></span
          >
        </div>
      </section>

      <template v-if="tech">
        <section v-if="tech.next" class="ui-card gap-3">
          <h4 class="flex items-center justify-between gap-3">
            <span class="ui-label">{{ costTitle }}</span>
            <span class="ui-num flex items-center gap-1.5 text-[13px] text-ui-muted">
              <span aria-hidden="true">⏱</span><span class="sr-only">Research time</span>
              {{ formatBuildTime(tech.next.durationSeconds) }}
            </span>
          </h4>
          <CostList :costs="tech.next.costs" :stock="payingStock?.resources" />
          <label v-if="stations.length > 1" class="flex flex-col gap-1">
            <span class="text-xs text-ui-muted">Paid by</span>
            <select v-model="payingStationId" class="ui-input">
              <option v-for="station in stations" :key="station.id" :value="station.id">
                {{ station.name }}
              </option>
            </select>
          </label>
          <button
            type="button"
            class="ui-btn"
            :class="{ 'ui-btn-primary': !lockReason }"
            :disabled="lockReason !== null || busy"
            @click="startResearch"
          >
            {{ busy ? 'Starting…' : startLabel }}
          </button>
          <!-- Missing requirements are listed above; only a full queue or short stock shows here. -->
          <p v-if="lockReason && tech.blockers.length === 0" class="text-xs text-ui-amber">
            {{ lockReason }}
          </p>
        </section>

        <p v-else-if="tech.level >= tech.definition.maxLevel" class="text-[13px] text-ui-green">
          Max level reached.
        </p>
      </template>

      <button
        v-if="leaf"
        type="button"
        class="ui-btn"
        @click="leaf.kind === 'ship' ? emit('ship', leaf.ship.key) : emit('defense')"
      >
        {{ leaf.kind === 'ship' ? 'Build at Shipyard' : 'Open Defense' }}
      </button>

      <p v-if="error" class="ui-error">{{ error }}</p>
    </div>

    <ResearchDock />
  </aside>
</template>
