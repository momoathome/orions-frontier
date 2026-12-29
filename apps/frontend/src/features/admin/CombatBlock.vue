<script setup lang="ts">
import { computed } from 'vue';
import type { AdminPlayerTrait, BalancingFigures } from '@orions-frontier/shared';
import AdminBlock from './AdminBlock.vue';
import { rowLink, type ShownGroup } from './balancing.js';
import BarChart from './BarChart.vue';
import type { BarRow } from './chart.js';
import { formatCount, formatShare } from './format.js';

const { group, afterAttack } = defineProps<{
  group: ShownGroup;
  afterAttack: BalancingFigures['afterAttack'];
}>();

const series = computed(() => [{ label: 'Share', color: group.color }]);
const heads = computed(() => ['Number', group.name]);

/** `of`: what the number is a part of, null when it is not a part of anything counted. */
const rowOf = (
  key: AdminPlayerTrait,
  label: string,
  number: number,
  of: number | null,
  accounts: number
): BarRow => ({
  key,
  label,
  ...rowLink(group, key, accounts),
  values: [of ? number / of : 0],
  cells: [of === null ? '–' : formatShare(number, of)],
  extras: [formatCount(number), formatCount(accounts)],
});
const attackRows = computed(() => {
  const { attacker, accounts } = group.figures.combat;
  const { battles, won, shipsSent, shipsLost, stationsDestroyed } = attacker;
  return [
    rowOf('attacked_someone', 'Battles', battles, null, accounts.attacked_someone),
    rowOf('attack_won', 'Won', won, battles, accounts.attack_won),
    rowOf(
      'attack_losses',
      'Ships lost of those sent',
      shipsLost,
      shipsSent,
      accounts.attack_losses
    ),
    rowOf(
      'station_destroyed',
      'Station destroyed',
      stationsDestroyed,
      battles,
      accounts.station_destroyed
    ),
  ];
});
const defenseRows = computed(() => {
  const { defender, accounts } = group.figures.combat;
  const { battles, repelled, shipsLost, stationsLost } = defender;
  return [
    rowOf('was_attacked', 'Battles', battles, null, accounts.was_attacked),
    rowOf('attack_repelled', 'Repelled', repelled, battles, accounts.attack_repelled),
    rowOf(
      'defense_losses',
      'Ships lost, allies included',
      shipsLost,
      null,
      accounts.defense_losses
    ),
    rowOf('station_lost', 'Station lost', stationsLost, battles, accounts.station_lost),
  ];
});
const returnRows = computed(() => {
  const { judged, cameBack } = afterAttack;
  const away = judged - cameBack;
  return [
    rowOf('came_back', 'Came back', cameBack, judged, cameBack),
    rowOf('not_back', 'Did not come back', away, judged, away),
  ].map((row) => ({ ...row, extras: row.extras.slice(1) }));
});
const RETURN_HEADS = ['Players'];
</script>

<template>
  <AdminBlock
    title="Combat"
    :note="`Battles of the last ${group.days} days with ${group.who === 'players' ? 'players, active or not,' : 'bots'} on that side, against anybody. Accounts closed since are in the battles, but not in the column “${group.name}”.`"
  >
    <div class="grid gap-x-10 gap-y-5 xl:grid-cols-2">
      <section class="flex min-w-0 flex-col gap-2" aria-label="As the attacker">
        <h3 class="ui-label">As the attacker</h3>
        <p v-if="group.figures.combat.attacker.battles === 0" class="text-ui-muted">
          No battles in this period.
        </p>
        <BarChart
          v-else
          :rows="attackRows"
          :series="series"
          label-head="Attacks"
          :extra-heads="heads"
          :full="1"
        />
      </section>
      <section class="flex min-w-0 flex-col gap-2" aria-label="As the defender">
        <h3 class="ui-label">As the defender</h3>
        <p v-if="group.figures.combat.defender.battles === 0" class="text-ui-muted">
          No battles in this period.
        </p>
        <BarChart
          v-else
          :rows="defenseRows"
          :series="series"
          label-head="Attacks on them"
          :extra-heads="heads"
          :full="1"
        />
      </section>
      <section
        v-if="group.who === 'players'"
        class="flex min-w-0 flex-col gap-2"
        aria-label="After being attacked"
      >
        <h3 class="ui-label">After being attacked</h3>
        <p class="text-[13px] text-ui-muted">
          Active again within 7 days of the latest attack. Those 7 days ended on one of the
          {{ group.days }} days before today, so battles of the last 7 days are not in it, nor any
          from more than 90 days ago.
          <template v-if="afterAttack.closed > 0">
            {{ formatCount(afterAttack.closed) }} more closed their account since.
          </template>
        </p>
        <p v-if="afterAttack.judged === 0" class="text-ui-muted">Nobody to judge yet.</p>
        <BarChart
          v-else
          :rows="returnRows"
          :series="series"
          label-head="Attacked players"
          :extra-heads="RETURN_HEADS"
          :full="1"
        />
      </section>
    </div>
  </AdminBlock>
</template>
