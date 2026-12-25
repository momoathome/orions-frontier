<script setup lang="ts">
import { computed, useId } from 'vue';
import { TIER_NAMES, type AchievementDefinition } from '@orions-frontier/game-config';
import { MEDAL_ICONS, medalPalette } from './medals.js';

/** The medal of one achievement; every tier adds a part. */
const { definition, tier } = defineProps<{ definition: AchievementDefinition; tier: number }>();

const id = useId();
const metal = `url(#${id}-metal)`;
const face = `url(#${id}-face)`;
const feat = computed(() => definition.category === 'Feats');
const palette = computed(() => medalPalette(tier, feat.value));
const icon = computed(() => MEDAL_ICONS[definition.key]);

const hexagon = (radius: number) =>
  Array.from({ length: 6 }, (_, i) => {
    const angle = ((i * 60 - 90) * Math.PI) / 180;
    return `${(100 + radius * Math.cos(angle)).toFixed(1)},${(100 + radius * Math.sin(angle)).toFixed(1)}`;
  }).join(' ');
const RIM = hexagon(76);
const FACE = hexagon(65);
const LINE = hexagon(58);

const spikes = computed(() => {
  if (feat.value || tier < 3) return [];
  if (tier === 3)
    return Array.from({ length: 6 }, (_, i) => ({ d: 'M100 10l11 20h-22z', turn: i * 60 }));
  const offset = tier === 5 ? 0 : 15;
  return Array.from({ length: 12 }, (_, i) => ({ d: 'M100 2l5 24h-10z', turn: i * 30 + offset }));
});
</script>

<template>
  <svg viewBox="0 0 200 200" class="block overflow-visible" aria-hidden="true">
    <defs>
      <linearGradient :id="`${id}-metal`" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" :stop-color="palette.light" />
        <stop offset=".35" :stop-color="palette.color" />
        <stop offset=".55" :stop-color="palette.dark" />
        <stop offset=".75" :stop-color="palette.color" />
        <stop offset="1" :stop-color="palette.light" />
      </linearGradient>
      <radialGradient :id="`${id}-face`" cy=".35">
        <stop offset="0" :stop-color="palette.dark" />
        <stop offset="1" stop-color="#070c15" />
      </radialGradient>
    </defs>
    <template v-if="tier === 5 && !feat">
      <ellipse
        v-for="turn in [-24, 24]"
        :key="turn"
        cx="100"
        cy="100"
        rx="99"
        ry="30"
        :transform="`rotate(${turn} 100 100)`"
        fill="none"
        :stroke="palette.color"
        stroke-width="2"
        opacity=".8"
      />
    </template>
    <path
      v-for="spike in spikes"
      :key="spike.turn"
      :d="spike.d"
      :fill="metal"
      :transform="`rotate(${spike.turn} 100 100)`"
    />
    <template v-if="feat">
      <circle cx="100" cy="100" r="74" :fill="metal" />
      <circle cx="100" cy="100" r="64" :fill="face" stroke="#000" stroke-opacity=".5" />
      <circle
        cx="100"
        cy="100"
        r="57"
        fill="none"
        :stroke="palette.color"
        stroke-width="1.5"
        opacity=".75"
      />
    </template>
    <template v-else>
      <polygon
        :points="RIM"
        :fill="metal"
        :stroke="palette.light"
        stroke-width="1.5"
        stroke-linejoin="round"
      />
      <polygon :points="FACE" :fill="face" stroke="#000" stroke-opacity=".55" stroke-width="2" />
      <polygon
        v-if="tier >= 2"
        :points="LINE"
        fill="none"
        :stroke="palette.color"
        stroke-width="1.5"
        opacity=".75"
      />
    </template>
    <image v-if="'image' in icon" :href="icon.image" x="66" y="58" width="68" height="68" />
    <path
      v-else
      :d="icon.path"
      transform="translate(66 57) scale(2.85)"
      fill="none"
      :stroke="palette.light"
      stroke-width="1.5"
      stroke-linecap="round"
      stroke-linejoin="round"
    />
    <template v-if="!feat">
      <path d="M78 137h44l-7 24H85z" :fill="metal" stroke="#05090f" stroke-width="2" />
      <text x="100" y="155" text-anchor="middle" font-weight="800" font-size="16" fill="#071019">
        {{ TIER_NAMES[tier - 1] }}
      </text>
    </template>
  </svg>
</template>
