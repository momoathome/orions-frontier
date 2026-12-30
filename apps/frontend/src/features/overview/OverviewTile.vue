<script setup lang="ts">
import { hideBrokenImage } from '../fleet/index.js';

/** One ship type or defense upgrade: a picture strip with the facts on it. */
const { image, name, dim } = defineProps<{
  image: string | null;
  name: string;
  /** Not built yet. */
  dim?: boolean;
}>();
const emit = defineEmits<{ open: [] }>();
defineSlots<{ note?: () => unknown; default?: () => unknown }>();
</script>

<template>
  <li>
    <button
      type="button"
      class="relative flex w-full items-center justify-between gap-1 overflow-hidden rounded-md border px-2.5 text-left text-[13px] transition-colors hover:border-ui-muted"
      :class="dim ? 'border-ui-line text-ui-dim' : 'border-ui-line-strong text-ui-bright'"
      @click="emit('open')"
    >
      <img
        v-if="image"
        :src="image"
        alt=""
        loading="lazy"
        class="absolute inset-0 h-full w-full object-cover"
        @error="hideBrokenImage"
      />
      <!-- Keeps the text readable on any picture. -->
      <span
        class="absolute inset-0"
        :class="
          dim
            ? 'bg-ui-panel/78'
            : 'bg-linear-to-r from-ui-panel/90 from-10% via-ui-panel/50 via-55% to-ui-panel/15'
        "
      />
      <span class="relative min-w-0 leading-snug text-shadow-[0_1px_4px_#000]">
        <span class="block truncate" :class="{ 'font-semibold': !dim }">{{ name }}</span>
        <slot name="note" />
      </span>
      <span
        class="ui-num relative -mr-1 shrink-0 rounded-md px-1.5"
        :class="{ 'bg-ui-panel/75': !dim }"
        ><slot
      /></span>
    </button>
  </li>
</template>
