<script setup lang="ts">
import { computed, ref } from 'vue';
import type { CombatReport } from '@orions-frontier/shared';
import UiModal from '../../shared/ui/UiModal.vue';
import { CombatReportDetail } from '../combat/index.js';
import { useAllianceCombats } from './member-attacks.js';

const { shared } = useAllianceCombats();
const reports = computed(() => shared.value.filter((r) => r.status !== 'traveling').slice(0, 20));
const openId = ref<string | null>(null);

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
  <section class="ui-card">
    <h4 class="ui-label">Alliance combat reports</h4>
    <p v-if="reports.length === 0" class="text-ui-muted">No reports since you joined.</p>
    <ul class="flex flex-col">
      <li v-for="r in reports" :key="r.id" class="border-t border-ui-line">
        <button
          type="button"
          class="flex w-full items-baseline justify-between gap-3 py-2 text-left text-ui-soft hover:text-ui-bright"
          @click="openId = r.id"
        >
          {{ summary(r) }}
          <span class="shrink-0 text-xs text-ui-cyan">Report ›</span>
        </button>
      </li>
    </ul>
    <UiModal v-if="openId" title="Combat report" size="lg" @close="openId = null">
      <CombatReportDetail :combat-id="openId" />
    </UiModal>
  </section>
</template>
