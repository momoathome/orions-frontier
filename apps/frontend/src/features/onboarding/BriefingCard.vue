<script setup lang="ts">
import { computed, onUnmounted, ref, useTemplateRef } from 'vue';
import {
  getBuilding,
  getResearchDefinition,
  getSpacecraft,
  researchRequirements,
  resources,
} from '@orions-frontier/game-config';
import {
  buildingKeys,
  isOneOf,
  researchKeys,
  resourceKeys,
  type BuildingKey,
} from '@orions-frontier/shared';
import { useResearchStore } from '../research/index.js';
import { useStationStore, type StationSection } from '../station/index.js';
import { CHAPTER_TITLES, MISSION_TEXT } from './missions.js';
import { useOnboardingStore } from './store.js';
import { formatCountdown } from '../../shared/lib/format.js';
import { live } from '../../shared/lib/live.js';
import CostList from '../../shared/ui/CostList.vue';
import UiModal from '../../shared/ui/UiModal.vue';

const emit = defineEmits<{ show: [section: StationSection]; alliance: []; frontier: [] }>();
const onboarding = useOnboardingStore();
const research = useResearchStore();
const stationStore = useStationStore();
const stop = onboarding.start();
onUnmounted(stop);

const chapterOpen = ref(false);
const confirmHide = ref(false);
const claimButton = useTemplateRef('claimButton');

const mission = computed(() => {
  const state = onboarding.state.onboarding;
  return state?.missions.find((m) => m.key === state.current) ?? null;
});
const text = computed(() => (mission.value ? MISSION_TEXT[mission.value.key] : null));
const chapterMissions = computed(
  () =>
    onboarding.state.onboarding?.missions.filter((m) => m.chapter === mission.value?.chapter) ?? []
);
const chapterClaimed = computed(() => chapterMissions.value.filter((m) => m.claimed).length);
const protectionLeft = computed(() => {
  const until = onboarding.state.onboarding?.protectedUntil;
  return until && mission.value?.key === 'first_defense'
    ? formatCountdown(Date.parse(until), live.now)
    : null;
});
const skip = computed(() => Boolean(mission.value?.optional && !mission.value.done));

// Research checks the account's highest building level, as in the research view.
const highestBuilding = (key: string) =>
  Math.max(
    key === 'laboratory' ? (research.state.research?.highestLaboratory ?? 0) : 0,
    ...Object.values(stationStore.state.details).map(
      (detail) => detail.buildings.find((b) => b.definition.key === key)?.level ?? 0
    )
  );

/** What the mission's research needs first, ticked off as the player gets there. */
const requirements = computed(() => {
  const target = text.value?.target;
  if (target?.kind !== 'research' || mission.value?.done) return [];
  const needs = researchRequirements(target.focus, 1);
  return [
    ...researchKeys.flatMap((key) => {
      const level = needs.research?.[key];
      if (level === undefined) return [];
      const name = getResearchDefinition(key)?.name ?? key;
      return [
        {
          key,
          open: () => {
            research.openView(key);
          },
          label: `${name} ${level}`,
          met: (research.levels[key] ?? 0) >= level,
        },
      ];
    }),
    ...buildingKeys.flatMap((key) => {
      const level = needs.buildings?.[key];
      if (level === undefined) return [];
      const label = `${getBuilding(key).name} ${level}`;
      return [
        {
          key,
          open: () => {
            openBuilding(key);
          },
          label,
          met: highestBuilding(key) >= level,
        },
      ];
    }),
  ];
});

const claimClass = computed(() => {
  if (onboarding.state.claimError) return 'ui-btn-danger';
  return skip.value ? '' : 'ui-btn-primary';
});
const claimTitle = computed(() => {
  if (skip.value) return 'Move on without the reward';
  return mission.value?.done ? undefined : 'Complete the mission first';
});
const claimLabel = computed(() => {
  if (skip.value) return 'Skip';
  if (mission.value?.reward.resources.length === 0 && !mission.value.reward.spacecraft) {
    return 'Continue';
  }
  if (onboarding.state.claimError === 'storage_full') return 'Storage full';
  if (onboarding.state.claimError === 'dock_full') return 'Dock full';
  if (onboarding.state.claimError === 'hangar_full') return 'Hangar full';
  return 'Claim reward';
});

function hide() {
  confirmHide.value = false;
  void onboarding.hide();
}

function openBuilding(key: BuildingKey) {
  stationStore.state.focusBuilding = key;
  emit('show', 'buildings');
}

function show() {
  const open = requirements.value.find((row) => !row.met);
  if (open) open.open();
  else openTarget();
}

function openTarget() {
  const target = text.value?.target;
  if (target?.kind === 'research') research.openView(target.focus);
  else if (target?.kind === 'alliance') emit('alliance');
  else if (target?.kind === 'frontier') emit('frontier');
  else if (target) emit('show', target.section);
}

/** Reward icons fly from the button into the resource bar; the bar updates by itself. */
function flyRewards(from: HTMLElement, keys: string[]) {
  const bar = document.querySelector('[data-resource-bar]');
  if (!bar || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const start = from.getBoundingClientRect();
  const end = bar.getBoundingClientRect();
  keys.forEach((key, index) => {
    if (!isOneOf(resourceKeys, key)) return;
    const icon = document.createElement('img');
    icon.src = resources[key].image;
    icon.className = 'pointer-events-none fixed z-50 h-6 w-6';
    icon.style.left = `${start.left + start.width / 2}px`;
    icon.style.top = `${start.top}px`;
    document.body.append(icon);
    const dx = end.left + 40 + index * 120 - (start.left + start.width / 2);
    const dy = end.top + end.height / 2 - start.top;
    void icon
      .animate(
        [
          { transform: 'translate(0, 0) scale(1)', opacity: 1 },
          { transform: `translate(${dx}px, ${dy}px) scale(0.6)`, opacity: 0.2 },
        ],
        { duration: 700, delay: index * 80, easing: 'ease-in', fill: 'forwards' }
      )
      .finished.finally(() => {
        icon.remove();
      });
  });
}

async function claim() {
  const current = mission.value;
  const button = claimButton.value;
  if (!current || !button) return;
  if ((await onboarding.claim(current.key)) && current.done) {
    flyRewards(
      button,
      current.reward.resources.map((cost) => cost.resourceKey)
    );
  }
}
</script>

<template>
  <section v-if="mission && text" class="ui-card border-[#1f5b66]" aria-label="Beginner mission">
    <div class="flex items-center justify-between gap-2">
      <button
        type="button"
        class="ui-label text-left hover:text-ui-bright"
        title="Chapter overview"
        @click="chapterOpen = true"
      >
        Chapter {{ mission.chapter }} · {{ chapterClaimed }}/{{ chapterMissions.length }}
      </button>
      <span
        v-if="confirmHide"
        class="flex items-center gap-2 text-xs"
        role="group"
        aria-label="Confirm hide"
      >
        <span class="text-ui-soft" title="Settings bring it back">Hide?</span>
        <button type="button" class="text-ui-red hover:underline" @click="hide">Yes</button>
        <button type="button" class="text-ui-muted hover:underline" @click="confirmHide = false">
          No
        </button>
      </span>
      <button
        v-else
        type="button"
        class="text-xs text-ui-dim hover:text-ui-text"
        @click="confirmHide = true"
      >
        Hide
      </button>
    </div>
    <div class="flex flex-col gap-1">
      <h2 class="font-semibold text-ui-bright">
        <button
          type="button"
          class="text-left hover:text-ui-cyan hover:underline"
          @click="openTarget"
        >
          {{ text.title }}
        </button>
      </h2>
      <p class="text-[13px] text-ui-soft">{{ text.why }}</p>
      <p v-if="protectionLeft" class="text-[13px] text-ui-amber">
        Attack protection ends in <span class="ui-num">{{ protectionLeft }}</span>
      </p>
    </div>
    <ul v-if="requirements.length > 0" class="flex flex-col gap-0.5 text-[13px]">
      <li v-for="row in requirements" :key="row.key" class="flex items-center gap-2">
        <span
          class="w-4 text-center"
          :class="row.met ? 'text-ui-green' : 'text-ui-dim'"
          :aria-label="row.met ? 'Done' : 'Open'"
          >{{ row.met ? '✓' : '○' }}</span
        >
        <button
          type="button"
          class="text-left hover:text-ui-cyan hover:underline"
          :class="row.met ? 'text-ui-muted' : 'text-ui-text'"
          @click="row.open"
        >
          {{ row.label }}
        </button>
      </li>
    </ul>
    <div v-if="mission.progress" class="flex items-center gap-2">
      <div class="h-1.5 flex-1 overflow-hidden rounded-full bg-ui-line" aria-hidden="true">
        <div
          class="h-full bg-ui-cyan"
          :style="{ width: `${(mission.progress.current / mission.progress.target) * 100}%` }"
        />
      </div>
      <span class="ui-num text-xs text-ui-muted"
        >{{ mission.progress.current }}/{{ mission.progress.target }}</span
      >
    </div>
    <div
      v-if="mission.reward.resources.length > 0 || mission.reward.spacecraft"
      class="flex flex-wrap items-center gap-x-2 gap-y-1"
    >
      <span class="text-xs text-ui-muted">Reward</span>
      <CostList :costs="mission.reward.resources" />
      <span v-if="mission.reward.spacecraft" class="text-[13px] text-ui-text">
        +{{ mission.reward.spacecraft.amount }}×
        {{ getSpacecraft(mission.reward.spacecraft.key)?.name ?? mission.reward.spacecraft.key }}
      </span>
    </div>
    <div class="flex gap-2">
      <button type="button" class="ui-btn h-8 flex-1 px-3 text-xs" @click="show">Show</button>
      <button
        ref="claimButton"
        type="button"
        class="ui-btn h-8 flex-1 px-3 text-xs"
        :class="claimClass"
        :disabled="!(mission.done || skip) || onboarding.state.claiming"
        :title="claimTitle"
        @click="claim"
      >
        {{ claimLabel }}
      </button>
    </div>
  </section>

  <UiModal
    v-if="chapterOpen && mission"
    :title="`Chapter ${mission.chapter}: ${CHAPTER_TITLES[mission.chapter] ?? ''}`"
    @close="chapterOpen = false"
  >
    <ol class="flex flex-col gap-2">
      <li v-for="m in chapterMissions" :key="m.key" class="flex items-center gap-2">
        <span
          class="w-4 text-center"
          :class="m.claimed ? 'text-ui-green' : 'text-ui-dim'"
          :aria-label="m.claimed ? 'Done' : 'Open'"
          >{{ m.claimed ? '✓' : '○' }}</span
        >
        <span :class="m.key === mission.key ? 'text-ui-bright' : 'text-ui-text'">{{
          MISSION_TEXT[m.key].title
        }}</span>
      </li>
    </ol>
  </UiModal>
</template>
