<script setup lang="ts">
import type { SpacecraftRole } from '@orions-frontier/shared';
import ShipSilhouette from '../../shared/ui/ShipSilhouette.vue';
import { hideBrokenImage, roleThemes } from './spacecraft-utils.js';

/** One ship type to send or recall, on its picture: a few values and an amount stepper. */
const { shipKey, name, role, image, available, note, stats, verb } = defineProps<{
  /** Shows the ship's shape as on the map. */
  shipKey?: string;
  name: string;
  role: SpacecraftRole;
  image: string | null;
  /** Most that can be picked. */
  available: number;
  /** "3 ready", "9 mining", … */
  note: string;
  stats: { label: string; value: string }[];
  /** Names the amount field: "Fighter to send". */
  verb: string;
}>();
const amount = defineModel<number>({ required: true });
const set = (value: number) =>
  (amount.value = Math.min(available, Math.max(0, Math.floor(value || 0))));
</script>

<template>
  <li
    class="group @container relative flex flex-col justify-between overflow-hidden rounded-[10px] border bg-ui-card transition duration-150"
    :class="
      amount > 0
        ? 'border-ui-cyan shadow-[0_0_0_1px_var(--color-ui-cyan),0_0_18px_rgba(95,214,230,0.18)]'
        : 'border-ui-line-strong hover:border-ui-muted'
    "
  >
    <img
      v-if="image"
      :src="image"
      alt=""
      class="absolute inset-0 h-full w-full object-cover transition-opacity duration-200 group-hover:opacity-100"
      :class="amount > 0 ? 'opacity-100' : 'opacity-60'"
      @error="hideBrokenImage"
    />
    <!-- Keeps the text readable on any picture. -->
    <div
      class="absolute inset-0 bg-linear-to-t from-ui-panel/97 via-ui-panel/75 via-45% to-ui-panel/30"
    />

    <div class="relative flex items-start justify-between gap-2 p-3 pb-0 low:p-2.5 low:pb-0">
      <h4 class="flex min-w-0 items-center gap-1.5 text-shadow-[0_1px_4px_#000]">
        <ShipSilhouette v-if="shipKey" :ship-key="shipKey" class="shrink-0 text-ui-soft" />
        <span class="truncate text-[15px] font-semibold text-ui-bright">{{ name }}</span>
        <span
          class="hidden text-xs font-medium capitalize @min-[260px]:inline"
          :class="roleThemes[role].badgeText"
          >{{ role }}</span
        >
      </h4>
      <span class="shrink-0 rounded-full bg-ui-panel/80 px-2 text-[13px] text-ui-soft">{{
        note
      }}</span>
    </div>

    <div
      class="relative flex flex-wrap items-end justify-between gap-x-1.5 gap-y-1.5 p-3 pt-1 low:p-2.5 low:pt-1"
    >
      <dl class="flex gap-2 @min-[350px]:gap-4">
        <div v-for="stat in stats" :key="stat.label">
          <dt class="text-[11px] leading-snug text-ui-muted">{{ stat.label }}</dt>
          <dd class="ui-num text-[13px] leading-snug text-ui-bright">{{ stat.value }}</dd>
        </div>
      </dl>
      <div class="ui-btn-group rounded-md bg-ui-panel/85">
        <button
          type="button"
          :aria-label="`Fewer ${name}`"
          class="ui-btn h-9 w-[30px] px-0 text-base @min-[350px]:w-9 pointer-coarse:h-10"
          :disabled="amount <= 0"
          @click="set(amount - 1)"
        >
          −
        </button>
        <input
          v-model.number="amount"
          type="number"
          min="0"
          step="1"
          placeholder="0"
          :max="available"
          :aria-label="`${name} to ${verb}`"
          class="ui-input ui-num relative -ml-px h-9 w-10 rounded-none px-0 text-center font-semibold [appearance:textfield] focus:z-10 @min-[350px]:w-14 pointer-coarse:h-10 [&::-webkit-inner-spin-button]:appearance-none"
          :class="{ 'text-ui-cyan': amount > 0 }"
          @change="set(amount)"
        />
        <button
          type="button"
          :aria-label="`More ${name}`"
          class="ui-btn h-9 w-[30px] px-0 text-base @min-[350px]:w-9 pointer-coarse:h-10"
          :disabled="amount >= available"
          @click="set(amount + 1)"
        >
          +
        </button>
        <button
          type="button"
          class="ui-btn h-9 px-2 text-[13px] @min-[350px]:px-3 pointer-coarse:h-10"
          :aria-label="`Max ${name}`"
          :disabled="amount >= available"
          @click="set(available)"
        >
          Max
        </button>
      </div>
    </div>
  </li>
</template>
