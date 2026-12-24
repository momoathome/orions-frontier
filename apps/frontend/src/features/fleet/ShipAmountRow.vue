<script setup lang="ts">
import type { SpacecraftRole } from '@orions-frontier/shared';
import ShipSilhouette from '../../shared/ui/ShipSilhouette.vue';
import { hideBrokenImage, roleThemes } from './spacecraft-utils.js';

/** One ship type in a send or recall modal: picture, role, a few values and an amount stepper. */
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
  <div class="flex overflow-hidden rounded-lg border border-ui-line-strong bg-ui-card">
    <div class="relative hidden w-[124px] shrink-0 bg-ui-bg sm:block">
      <img
        v-if="image"
        :src="image"
        alt=""
        class="absolute inset-0 h-full w-full object-cover mask-r-from-65%"
        @error="hideBrokenImage"
      />
      <span class="absolute top-2 left-2 rounded bg-ui-bg/80 text-[11px] leading-4">
        <span
          class="block rounded border px-1.5 capitalize"
          :class="[roleThemes[role].badge, roleThemes[role].badgeText]"
          >{{ role }}</span
        >
      </span>
    </div>
    <div class="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-x-3 gap-y-2 p-3">
      <div class="flex flex-col gap-1">
        <span class="text-xs text-ui-muted">
          <ShipSilhouette
            v-if="shipKey"
            :ship-key="shipKey"
            class="mr-1.5 inline-block align-[-3px] text-ui-soft"
          />
          <span class="mr-1.5 text-sm font-semibold text-ui-bright">{{ name }}</span>
          <span class="sm:hidden">{{ role }} · </span>{{ note }}
        </span>
        <dl class="flex gap-4">
          <div v-for="stat in stats" :key="stat.label">
            <dt class="text-[11px] text-ui-muted">{{ stat.label }}</dt>
            <dd class="ui-num text-sm text-ui-text">{{ stat.value }}</dd>
          </div>
        </dl>
      </div>
      <div class="ui-btn-group">
        <button
          type="button"
          :aria-label="`Fewer ${name}`"
          class="ui-btn ui-btn-icon h-10 w-10 text-base"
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
          class="ui-input ui-num relative -ml-px w-16 rounded-none px-1 text-center [appearance:textfield] focus:z-10 [&::-webkit-inner-spin-button]:appearance-none"
          @change="set(amount)"
        />
        <button
          type="button"
          :aria-label="`More ${name}`"
          class="ui-btn ui-btn-icon h-10 w-10 text-base"
          :disabled="amount >= available"
          @click="set(amount + 1)"
        >
          +
        </button>
        <button
          type="button"
          class="ui-btn px-3"
          :aria-label="`Max ${name}`"
          :disabled="amount >= available"
          @click="set(available)"
        >
          Max
        </button>
      </div>
    </div>
  </div>
</template>
