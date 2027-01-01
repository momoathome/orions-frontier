<script setup lang="ts">
import { computed } from 'vue';
import type { Contract } from '@orions-frontier/shared';
import { formatCountdown } from '../../shared/lib/format.js';
import { live } from '../../shared/lib/live.js';

const { contract } = defineProps<{ contract: Contract }>();
const share = computed(() =>
  Math.min(1, contract.progress.current / Math.max(1, contract.progress.target))
);
const left = computed(() =>
  contract.state === 'running' && contract.endsAt
    ? formatCountdown(Date.parse(contract.endsAt), live.now)
    : null
);
</script>

<template>
  <div class="flex flex-col gap-1">
    <div
      class="h-1.5 overflow-hidden rounded-full bg-ui-line"
      role="progressbar"
      :aria-valuenow="Math.floor(share * 100)"
      aria-valuemin="0"
      aria-valuemax="100"
      aria-label="Progress"
    >
      <div
        class="h-full"
        :class="contract.state === 'fulfilled' ? 'bg-ui-green' : 'bg-ui-cyan'"
        :style="{ width: `${share * 100}%` }"
      />
    </div>
    <div class="ui-num flex justify-between gap-2 text-xs text-ui-muted">
      <span
        >{{ contract.progress.current.toLocaleString('en-US') }} /
        {{ contract.progress.target.toLocaleString('en-US') }}</span
      >
      <span v-if="left" title="Time left">{{ left }}</span>
    </div>
  </div>
</template>
