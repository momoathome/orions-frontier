<script setup lang="ts">
import type { CombatReport } from '@orions-frontier/shared';
import { formatCountdown } from '../../shared/lib/format';
import { live } from '../../shared/lib/live.js';
import { useAllianceCombats } from './member-attacks.js';

defineEmits<{ support: [station: { x: number; y: number }] }>();
const { incoming } = useAllianceCombats();
const arrivesIn = (r: CombatReport) => formatCountdown(Date.parse(r.arrivesAt), live.now);
const attackerName = (r: CombatReport) => r.attacker?.userName ?? 'Unknown attacker';
</script>

<template>
  <section class="flex flex-col gap-2">
    <h4 class="ui-label">Incoming attacks on members</h4>
    <p v-if="incoming.length === 0" class="text-ui-muted">No member is under attack.</p>
    <div
      v-for="r in incoming"
      :key="r.id"
      class="flex items-center justify-between gap-2 border-t border-ui-line pt-2 text-rose-200"
    >
      <span>{{ r.defender.userName }}, {{ r.defender.stationName }} ← {{ attackerName(r) }}</span>
      <span class="flex items-center gap-2">
        <span class="ui-num text-xs">{{ arrivesIn(r) }}</span>
        <button
          type="button"
          class="ui-btn ui-btn-primary h-7 px-2 text-xs"
          @click="$emit('support', { x: r.defender.x, y: r.defender.y })"
        >
          Send support
        </button>
      </span>
    </div>
  </section>
</template>
