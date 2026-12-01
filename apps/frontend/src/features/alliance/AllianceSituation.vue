<script setup lang="ts">
import { computed, ref } from 'vue';
import type { CombatReport } from '@orions-frontier/shared';
import { CombatReportDetail } from '../combat/index.js';
import { useAllianceCombats } from './member-attacks.js';

const { shared } = useAllianceCombats();
const reports = computed(() => shared.value.filter((r) => r.status !== 'traveling').slice(0, 20));
const openId = ref<string | null>(null);

const toggle = (id: string) => {
  openId.value = openId.value === id ? null : id;
};
const attackerName = (r: CombatReport) => r.attacker?.userName ?? 'Unknown attacker';
// Shared reports keep the ally's view: `side` is the member who fought.
const summary = (r: CombatReport) => {
  const ally = r.side === 'attacker' ? r.attacker?.userName : r.defender.userName;
  const enemy = r.side === 'attacker' ? r.defender.userName : attackerName(r);
  const won = r.winner === r.side;
  return `${ally ?? 'Ally'} ${r.side === 'attacker' ? 'attacked' : 'was attacked by'} ${enemy}: ${
    r.winner === null ? 'no battle' : won ? 'victory' : 'defeat'
  }`;
};
</script>

<template>
  <section class="flex flex-col gap-2">
    <h4 class="ui-label">Alliance combat reports</h4>
    <p v-if="reports.length === 0" class="text-ui-muted">No reports since you joined.</p>
    <template v-for="r in reports" :key="r.id">
      <button
        type="button"
        class="border-t border-ui-line pt-2 text-left text-ui-soft hover:text-ui-bright"
        :aria-expanded="openId === r.id"
        @click="toggle(r.id)"
      >
        {{ summary(r) }}
      </button>
      <CombatReportDetail v-if="openId === r.id" :combat-id="r.id" />
    </template>
  </section>
</template>
