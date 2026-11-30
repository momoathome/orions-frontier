<script setup lang="ts">
import { computed, ref } from 'vue';
import type { CombatReport } from '@orions-frontier/shared';
import { formatCountdown } from '../../shared/lib/format';
import { live } from '../../shared/lib/live.js';
import { useAuthStore } from '../auth/index.js';
import { CombatReportDetail, useCombatStore } from '../combat/index.js';

// The server adds the alliance's reports during the own membership to the combat list.
const combat = useCombatStore();
const auth = useAuthStore();
const shared = computed(() =>
  combat.state.combats.filter(
    (r) => r.attackerUserId !== auth.user?.id && r.defenderUserId !== auth.user?.id
  )
);
const incoming = computed(() =>
  shared.value.filter((r) => r.status === 'traveling' && r.side === 'defender')
);
const reports = computed(() => shared.value.filter((r) => r.status !== 'traveling').slice(0, 20));
const openId = ref<string | null>(null);

const toggle = (id: string) => {
  openId.value = openId.value === id ? null : id;
};
const arrivesIn = (r: CombatReport) => formatCountdown(Date.parse(r.arrivesAt), live.now);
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
    <h4 class="ui-label">Incoming attacks on members</h4>
    <p v-if="incoming.length === 0" class="text-ui-muted">No member is under attack.</p>
    <div
      v-for="r in incoming"
      :key="r.id"
      class="flex items-center justify-between gap-2 border-t border-ui-line pt-2 text-rose-200"
    >
      <span>{{ r.defender.userName }}, {{ r.defender.stationName }} ← {{ attackerName(r) }}</span>
      <span class="ui-num text-xs">{{ arrivesIn(r) }}</span>
    </div>
  </section>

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
