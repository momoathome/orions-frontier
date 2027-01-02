<script setup lang="ts">
import { computed, nextTick, ref, useTemplateRef, watch } from 'vue';
import {
  calculateBuildingBuildTime,
  calculateBuildingEffect,
  discountedBuildingUpgradeCost,
  repairFactor,
} from '@orions-frontier/game-config';
import type { BuildingKey } from '@orions-frontier/shared';
import { formatBuildingEffect, formatBuildTime } from '../../shared/lib/format';
import { useStationStore } from './store.js';
import { useResearchStore } from '../research/index.js';
import CostList from '../../shared/ui/CostList.vue';
import UiModal from '../../shared/ui/UiModal.vue';

const { stationId, initialKey } = defineProps<{ stationId: string; initialKey: BuildingKey }>();
const emit = defineEmits<{ close: [] }>();
const stationStore = useStationStore();
const research = useResearchStore();
const picked = ref<BuildingKey | null>(null);
const activeKey = computed(() => picked.value ?? initialKey);
const table = useTemplateRef('table');

const buildings = computed(() => stationStore.state.details[stationId]?.buildings ?? []);
const stock = computed(() => stationStore.state.details[stationId]?.resources?.resources);
const building = computed(
  () => buildings.value.find((entry) => entry.definition.key === activeKey.value) ?? null
);

// Everything below comes from game-config, so the whole table costs no request.
const rows = computed(() => {
  const current = building.value;
  if (!current) return [];
  const { key, maxLevel } = current.definition;
  return Array.from({ length: maxLevel }, (_, index) => {
    const level = index + 1;
    // A level bombers took costs half, like on the building card.
    const repair = level > current.level ? repairFactor(level, current.peakLevel) : 1;
    return {
      level,
      effects: calculateBuildingEffect(key, level).map((effect) =>
        formatBuildingEffect(effect.type, effect.value)
      ),
      // Nanite Assembly discounts every level, like the building card.
      costs:
        level > 1
          ? discountedBuildingUpgradeCost(key, level, research.modifiers.buildingCost * repair)
          : [],
      // Today's Core and Construction Robotics, like the building card.
      buildTime:
        level > 1
          ? formatBuildTime(
              calculateBuildingBuildTime(key, level) *
                repair *
                stationStore.upgradeTimeFactor(stationId)
            )
          : null,
      unlocks: current.unlockMilestones[level] ?? [],
      state: stateFor(level, current.level, current.isUpgrading),
    };
  });
});

type LevelState = 'current' | 'next' | 'upgrading' | 'reached' | 'later';

function stateFor(level: number, currentLevel: number, upgrading: boolean): LevelState {
  return level === currentLevel
    ? 'current'
    : level === currentLevel + 1
      ? upgrading
        ? 'upgrading'
        : 'next'
      : level < currentLevel
        ? 'reached'
        : 'later';
}

const STATE_LABEL: Partial<Record<LevelState, string>> = {
  current: 'Current',
  next: 'Next',
  upgrading: 'Upgrading',
};

const NODE_CLASS: Record<LevelState, string> = {
  reached: 'border-[#1f5b66] bg-[#0c2a30] text-ui-cyan',
  current: 'border-ui-cyan bg-ui-cyan text-ui-bg',
  next: 'border-ui-cyan bg-ui-panel text-ui-bright',
  upgrading: 'border-ui-amber bg-ui-panel text-ui-amber',
  later: 'border-ui-line-strong bg-ui-panel text-ui-muted',
};
const SEGMENT_CLASS: Record<LevelState, string> = {
  reached: 'bg-ui-cyan',
  current: 'bg-ui-cyan',
  upgrading: 'bg-ui-amber',
  next: 'bg-ui-line-strong',
  later: 'bg-ui-line-strong',
};
const EFFECT_CLASS: Record<LevelState, string> = {
  reached: 'text-ui-muted',
  current: 'font-semibold text-ui-bright',
  upgrading: 'font-semibold text-ui-bright',
  next: 'font-semibold text-ui-bright',
  later: 'text-ui-soft',
};

// Land on the current level, not on level 1, whenever a tab opens.
watch(
  activeKey,
  async () => {
    await nextTick();
    table.value
      ?.querySelector('[data-state="current"]')
      ?.scrollIntoView({ block: 'center', behavior: 'instant' });
  },
  { immediate: true }
);
</script>

<template>
  <UiModal title="Building levels" size="lg" steady flush @close="emit('close')">
    <div class="levels">
      <nav class="picker" aria-label="Buildings">
        <button
          v-for="entry in buildings"
          :key="entry.definition.key"
          type="button"
          class="flex items-center gap-3 rounded-lg border p-1.5 text-left transition"
          :class="
            entry.definition.key === activeKey
              ? 'border-[#2b8a99] bg-[#10333c] text-[#9ae8f2]'
              : 'border-ui-line text-ui-soft hover:border-ui-line-strong hover:text-ui-bright'
          "
          :aria-current="entry.definition.key === activeKey ? 'page' : undefined"
          @click="picked = entry.definition.key"
        >
          <img
            v-if="entry.definition.image"
            :src="entry.definition.image"
            alt=""
            class="thumb rounded-md object-cover"
          />
          <span class="min-w-0 px-1">
            <span class="block truncate font-semibold">{{ entry.definition.name }}</span>
            <span class="text-xs text-ui-muted"
              >Level <span class="ui-num">{{ entry.level }}</span></span
            >
          </span>
        </button>
      </nav>

      <div v-if="building" class="flex min-h-0 min-w-0 flex-col">
        <header class="relative shrink-0 overflow-hidden px-5 pt-16 pb-3 low:pt-6">
          <img
            v-if="building.definition.image"
            :src="building.definition.image"
            alt=""
            class="absolute inset-0 h-full w-full object-cover"
          />
          <div
            class="absolute inset-0 bg-linear-to-t from-ui-panel from-15% via-ui-panel/75 via-60% to-ui-panel/20"
          />
          <h3 class="relative text-2xl font-semibold text-ui-bright">
            {{ building.definition.name }}
          </h3>
          <p v-if="building.definition.description" class="relative text-[13px] text-ui-soft">
            {{ building.definition.description }}
          </p>
          <!-- One segment per level, so the way to the maximum shows at a glance. -->
          <div class="relative mt-2.5 flex items-center gap-3">
            <span class="shrink-0 text-[13px] text-ui-soft">
              Level <strong class="ui-num text-ui-bright">{{ building.level }}</strong> of
              <span class="ui-num">{{ building.definition.maxLevel }}</span>
            </span>
            <div class="flex h-1.5 flex-1 gap-[3px]" aria-hidden="true">
              <span
                v-for="row in rows"
                :key="row.level"
                class="flex-1 rounded-[1px]"
                :class="SEGMENT_CLASS[row.state]"
              />
            </div>
          </div>
        </header>

        <div ref="table" class="min-h-0 flex-1 overflow-y-auto px-5">
          <table class="w-full border-separate border-spacing-0 text-[13px]">
            <thead class="sticky top-0 z-10 bg-ui-panel text-left text-xs text-ui-muted">
              <tr>
                <th class="w-12 py-2 pr-2 pl-3 font-normal sm:w-28">Level</th>
                <!-- A building has the same effects on every level, so their names stand here once. -->
                <th
                  v-for="effect in rows[0]?.effects"
                  :key="effect.label"
                  class="py-1.5 pr-3 font-normal whitespace-nowrap"
                >
                  {{ effect.label }}
                </th>
                <th class="py-1.5 pr-3 font-normal">Cost and build time</th>
              </tr>
            </thead>
            <tbody>
              <tr
                v-for="row in rows"
                :key="row.level"
                :data-state="row.state"
                class="group *:border-t *:border-ui-line *:py-2.5 *:align-top"
                :class="{
                  'bg-[#0c2a30]': row.state === 'current',
                  'bg-ui-card': row.state === 'next',
                  'bg-[#2a200b]': row.state === 'upgrading',
                }"
              >
                <td class="relative pl-3">
                  <!-- The rail that joins the levels. -->
                  <span
                    class="absolute top-0 bottom-0 left-[25px] w-px group-first:top-5 group-last:bottom-auto group-last:h-5"
                    :class="
                      row.state === 'reached' || row.state === 'current'
                        ? 'bg-ui-cyan/40'
                        : 'bg-ui-line-strong'
                    "
                    aria-hidden="true"
                  />
                  <span class="flex items-center gap-2">
                    <span
                      class="ui-num relative flex size-7 shrink-0 items-center justify-center rounded-full border text-xs font-semibold"
                      :class="NODE_CLASS[row.state]"
                      >{{ row.level }}</span
                    >
                    <span
                      v-if="STATE_LABEL[row.state]"
                      class="sr-only text-[11px] sm:not-sr-only"
                      :class="{
                        'text-ui-cyan': row.state === 'current',
                        'text-ui-soft': row.state === 'next',
                        'text-ui-amber': row.state === 'upgrading',
                      }"
                      >{{ STATE_LABEL[row.state] }}</span
                    >
                  </span>
                </td>
                <td
                  v-for="effect in row.effects"
                  :key="effect.label"
                  class="ui-num pr-3 leading-7 sm:whitespace-nowrap"
                  :class="EFFECT_CLASS[row.state]"
                >
                  {{ effect.display }}
                </td>
                <td class="pr-3">
                  <div class="flex min-h-7 flex-col justify-center gap-1.5">
                    <CostList
                      v-if="row.costs.length > 0"
                      :class="{ 'opacity-60': row.state === 'reached' }"
                      :costs="row.costs"
                      :stock="row.state === 'next' ? stock : null"
                      :duration="row.buildTime"
                    />
                    <span v-else class="text-ui-muted">Starting level</span>
                    <span v-if="row.unlocks.length > 0" class="text-xs text-ui-green">
                      Unlocks {{ row.unlocks.join(', ') }}
                    </span>
                  </div>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <p class="shrink-0 border-t border-ui-line px-5 py-2.5 text-xs text-ui-muted">
          Build times include your current Core and Construction Robotics speed-ups.
        </p>
      </div>
    </div>
  </UiModal>
</template>

<style scoped>
.levels {
  flex: 1;
  min-height: 0;
  display: grid;
  grid-template: minmax(0, 1fr) / 260px minmax(0, 1fr);
}
.picker {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 14px;
  overflow-y: auto;
  border-right: 1px solid var(--color-ui-line);
}
.thumb {
  width: 72px;
  height: 48px;
  flex-shrink: 0;
}
/* The buildings move above the table. */
@container window (max-width: 860px) {
  .levels {
    grid-template: auto minmax(0, 1fr) / minmax(0, 1fr);
  }
  .picker {
    flex-flow: row wrap;
    border-right: 0;
    border-bottom: 1px solid var(--color-ui-line);
  }
  .thumb {
    display: none;
  }
}
</style>
