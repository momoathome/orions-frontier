<script setup lang="ts">
import { computed, ref } from 'vue';
import { ACHIEVEMENT_CATEGORIES, ACHIEVEMENTS } from '@orions-frontier/game-config';
import UiModal from '../../shared/ui/UiModal.vue';
import AchievementCard from './AchievementCard.vue';
import { almostThere } from './progress.js';
import { useAchievementStore } from './store.js';

const emit = defineEmits<{ close: [] }>();
const store = useAchievementStore();
void store.refresh();

const TABS = ['All', ...ACHIEVEMENT_CATEGORIES] as const;
const tab = ref<(typeof TABS)[number]>('All');
const TOTAL = ACHIEVEMENTS.reduce((sum, { tiers }) => sum + tiers.length, 0);
const unlocked = computed(() => store.lines.reduce((sum, { tier }) => sum + tier, 0));
const near = computed(() => almostThere(store.lines));
const sections = computed(() =>
  ACHIEVEMENT_CATEGORIES.filter((category) => tab.value === 'All' || tab.value === category).map(
    (category) => ({
      category,
      lines: store.lines.filter(({ definition }) => definition.category === category),
    })
  )
);
const GRID =
  'grid gap-2.5 @min-[600px]/window:grid-cols-2 @min-[940px]/window:grid-cols-3 @min-[1300px]/window:grid-cols-4';
</script>

<template>
  <UiModal title="Achievements" size="xl" steady flush @close="emit('close')">
    <div class="flex h-full flex-col">
      <div class="flex shrink-0 flex-col gap-4 border-b border-ui-line px-5 py-4">
        <div>
          <div class="mb-1.5 flex justify-between gap-4 text-ui-soft">
            <span>Account progress</span>
            <span class="ui-num text-ui-bright">{{ unlocked }} / {{ TOTAL }}</span>
          </div>
          <div class="ui-bar">
            <div
              class="h-full rounded-full bg-ui-cyan"
              :style="{ width: `${(unlocked / TOTAL) * 100}%` }"
            />
          </div>
        </div>
        <!-- Room for the scrollbar on narrow screens. -->
        <nav class="flex flex-wrap gap-1" aria-label="Category">
          <button
            v-for="name in TABS"
            :key="name"
            type="button"
            class="ui-tab shrink-0"
            :class="{ 'ui-tab-active': tab === name }"
            :aria-pressed="tab === name"
            @click="tab = name"
          >
            {{ name }}
          </button>
        </nav>
      </div>
      <p v-if="store.lines.length === 0" class="ui-late m-auto text-ui-muted" role="status">
        Loading achievements…
      </p>
      <!-- A new tab starts at the top. -->
      <div v-else :key="tab" class="flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto px-5 py-5">
        <section v-if="tab === 'All' && near.length > 0">
          <h3 class="mb-2.5 font-semibold text-ui-soft">Almost there</h3>
          <div :class="GRID">
            <AchievementCard v-for="line in near" :key="line.definition.key" :line="line" />
          </div>
        </section>
        <section v-for="section in sections" :key="section.category">
          <h3 class="mb-2.5 font-semibold text-ui-soft">
            {{ section.category === 'Feats' ? 'Feats, earned once' : section.category }}
          </h3>
          <div :class="GRID">
            <AchievementCard
              v-for="line in section.lines"
              :key="line.definition.key"
              :line="line"
            />
          </div>
        </section>
      </div>
    </div>
  </UiModal>
</template>
