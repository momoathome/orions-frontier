<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { getSpacecraft } from '@orions-frontier/game-config';
import type { CombatParty, CombatReport } from '@orions-frontier/shared';
import { apiClient, apiErrorMessage } from '../../shared/api/api-client';
import { resourceColor, resourceName } from '../../shared/lib/resources';
import { useAuthStore } from '../auth/index.js';
import ShipSilhouette from '../../shared/ui/ShipSilhouette.vue';
import { hideBrokenImage, roleThemes } from '../fleet/index.js';
import { useCombatStore } from './store.js';

const { combatId } = defineProps<{ combatId: string }>();
const report = ref<CombatReport | null>(null);
const auth = useAuthStore();
const combatStore = useCombatStore();
const error = ref<string | null>(null);

watch(
  () => combatId,
  async (id) => {
    report.value = null;
    error.value = null;
    try {
      report.value = await apiClient.get<CombatReport>(`/me/combats/${id}`);
    } catch (cause) {
      error.value = apiErrorMessage(cause, 'Combat report could not be loaded');
    }
  },
  { immediate: true }
);

// Shared alliance reports read from the fighting ally's side.
const isAttack = computed(() => report.value?.side === 'attacker');
const outcome = computed(() => {
  const current = report.value;
  if (!current) return { text: '', tone: 'neutral' as const };
  if (current.status === 'traveling') return { text: 'En route', tone: 'neutral' as const };
  if (current.winner === null) return { text: 'Turned back', tone: 'neutral' as const };
  return current.winner === current.side
    ? { text: 'Victory', tone: 'win' as const }
    : { text: 'Defeat', tone: 'loss' as const };
});
const TONES = {
  win: { banner: 'border-ui-green/40 from-ui-green/15', text: 'text-ui-green' },
  loss: { banner: 'border-ui-red/40 from-ui-red/15', text: 'text-ui-red' },
  neutral: { banner: 'border-ui-line-strong from-ui-cyan/10', text: 'text-ui-bright' },
};
const tone = computed(() => TONES[outcome.value.tone]);
const subtitle = computed(() => {
  const current = report.value;
  if (!current) return '';
  if (current.winner === null && current.status !== 'traveling') {
    return 'Target already destroyed, the fleet turned back';
  }
  return isAttack.value
    ? `Attack on ${current.defender.stationName}`
    : `Defense of ${current.defender.stationName}`;
});

/** Ships per key with the number lost; `null` losses stay unseen, a missing key lost none. */
function shipRows(ships: Record<string, number> | null, losses: Record<string, number> | null) {
  return Object.entries(ships ?? {})
    .filter(([, amount]) => amount > 0)
    .map(([key, amount]) => {
      const definition = getSpacecraft(key);
      const lost = losses ? Math.min(amount, losses[key] ?? 0) : null;
      return {
        key,
        name: definition?.name ?? key,
        image: definition?.image ?? null,
        theme: definition ? roleThemes[definition.role] : null,
        role: definition?.role ?? null,
        amount,
        lost,
        survivors: lost === null ? null : amount - lost,
        survivedPercent: lost === null ? 100 : ((amount - lost) / amount) * 100,
      };
    });
}

const sides = computed(() => {
  const current = report.value;
  if (!current) return [];
  const attackerShips = shipRows(current.attackerFleet, current.attackerShipLosses);
  const defenderShips = shipRows(current.scouting?.dockedShips ?? null, current.defenderShipLosses);
  const defenderNote = (): string | null => {
    if (current.scouting) return defenderShips.length === 0 ? 'No docked ships.' : null;
    if (current.winner === null) return null;
    return `No ship flew home to report the defense. ${current.defenderLosses} defender losses.`;
  };
  return [
    {
      key: 'attacker',
      label: 'Attacker',
      party: current.attacker,
      own: current.side === 'attacker',
      userId: current.attackerUserId,
      ships: attackerShips,
      defense: null,
      note: attackerShips.length === 0 ? 'Fleet composition unknown.' : null,
    },
    {
      key: 'defender',
      label: 'Defender',
      party: current.defender,
      own: current.side === 'defender',
      userId: current.defenderUserId,
      ships: defenderShips,
      defense: current.scouting?.stationDefense ?? null,
      note: defenderNote(),
    },
  ].map((side) => {
    const known = side.ships.every((ship) => ship.lost !== null);
    const total = side.ships.reduce((sum, ship) => sum + ship.amount, 0);
    const lost = side.ships.reduce((sum, ship) => sum + (ship.lost ?? 0), 0);
    return {
      ...side,
      total,
      lostText: known ? String(lost) : '?',
      survivedPercent: total > 0 && known ? ((total - lost) / total) * 100 : 100,
    };
  });
});

const partyName = (party: CombatParty | null) =>
  party ? `${party.allianceTag ? `[${party.allianceTag}] ` : ''}${party.userName}` : 'Unknown';
const partyPlace = (party: CombatParty | null) =>
  party ? `${party.stationName} · ${party.x} / ${party.y}` : 'Origin not identified';

const loot = computed(() =>
  Object.entries(report.value?.loot ?? {})
    .filter(([, amount]) => amount > 0)
    .map(([key, amount]) => ({
      key,
      name: resourceName(key),
      color: resourceColor(key),
      amount: amount.toLocaleString('en-US'),
    }))
);
const integrity = computed(() => Math.max(0, Math.min(100, report.value?.defenderIntegrity ?? 0)));
const time = computed(() =>
  report.value
    ? new Date(report.value.arrivesAt).toLocaleString(undefined, {
        day: '2-digit',
        month: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
      })
    : ''
);
</script>

<template>
  <p v-if="error" class="ui-error">{{ error }}</p>
  <article v-else-if="report" class="flex flex-col gap-3 text-sm" aria-live="polite">
    <header
      class="flex flex-wrap items-end justify-between gap-x-4 gap-y-1 rounded-lg border bg-linear-to-r to-transparent p-4"
      :class="tone.banner"
    >
      <div class="flex flex-col gap-0.5">
        <span class="ui-label">{{ isAttack ? 'Attack' : 'Defense' }} report</span>
        <span class="text-2xl font-semibold" :class="tone.text">{{ outcome.text }}</span>
        <span class="text-ui-soft">{{ subtitle }}</span>
      </div>
      <div class="flex flex-col items-end gap-2">
        <time class="ui-num text-xs text-ui-muted" :datetime="report.arrivesAt">{{ time }}</time>
        <button
          v-if="report.winner !== null"
          type="button"
          class="ui-btn h-8 px-3 text-xs"
          @click="combatStore.watch(report)"
        >
          Watch battle
        </button>
      </div>
    </header>

    <div class="grid gap-3 sm:grid-cols-2">
      <section
        v-for="side in sides"
        :key="side.key"
        class="ui-card gap-3"
        :class="{ 'border-ui-cyan/40': side.own }"
      >
        <div class="flex flex-col gap-0.5">
          <h3 class="ui-label flex items-center gap-2">
            {{ side.label }}
            <span
              v-if="side.own"
              class="rounded border border-ui-cyan/40 bg-ui-cyan/10 px-1.5 text-[10px] tracking-normal text-ui-cyan normal-case"
              >{{ side.userId === auth.user?.id ? 'You' : 'Ally' }}</span
            >
          </h3>
          <p class="truncate font-semibold text-ui-bright">{{ partyName(side.party) }}</p>
          <p class="truncate text-xs text-ui-muted">{{ partyPlace(side.party) }}</p>
        </div>

        <div v-if="side.ships.length > 0" class="flex flex-col gap-1.5">
          <div class="flex items-baseline justify-between text-xs text-ui-muted">
            <span
              ><span class="ui-num text-ui-bright">{{ side.total }}</span> ships</span
            >
            <span
              ><span
                class="ui-num"
                :class="side.lostText === '0' ? 'text-ui-bright' : 'text-ui-red'"
                >{{ side.lostText }}</span
              >
              lost</span
            >
          </div>
          <div class="h-1.5 overflow-hidden rounded-full bg-ui-red/50" aria-hidden="true">
            <div
              class="h-full rounded-full bg-ui-green"
              :style="{ width: `${side.survivedPercent}%` }"
            />
          </div>
        </div>

        <p
          v-if="side.defense !== null"
          class="flex items-baseline justify-between rounded-md bg-ui-bg/60 px-2.5 py-1.5 text-xs text-ui-muted"
        >
          Station defense
          <span class="ui-num text-sm text-ui-bright">{{ side.defense }}</span>
        </p>

        <ul v-if="side.ships.length > 0" class="flex flex-col gap-1.5">
          <li
            v-for="ship in side.ships"
            :key="ship.key"
            class="flex items-center gap-2.5 overflow-hidden rounded-md border border-ui-line bg-ui-bg/60"
          >
            <div class="relative h-11 w-14 shrink-0 bg-ui-bg">
              <img
                v-if="ship.image"
                :src="ship.image"
                alt=""
                class="h-full w-full object-cover mask-r-from-60%"
                @error="hideBrokenImage"
              />
            </div>
            <div class="flex min-w-0 flex-1 flex-col gap-1 py-1.5 pr-2.5">
              <div class="flex items-baseline justify-between gap-2">
                <span class="flex min-w-0 items-baseline text-[13px] text-ui-text">
                  <ShipSilhouette :ship-key="ship.key" class="mr-1.5 self-center text-ui-soft" />
                  <span class="truncate">{{ ship.name }}</span>
                  <span
                    v-if="ship.theme"
                    class="ml-1 text-[11px] capitalize"
                    :class="ship.theme.badgeText"
                    >{{ ship.role }}</span
                  >
                </span>
                <span class="ui-num shrink-0 text-xs text-ui-muted">
                  <span class="text-ui-bright">{{ ship.amount }}</span>
                  <template v-if="ship.lost !== 0">
                    → <span class="text-ui-red">{{ ship.survivors ?? '?' }}</span>
                  </template>
                </span>
              </div>
              <div class="h-1 overflow-hidden rounded-full bg-ui-red/50" aria-hidden="true">
                <div
                  class="h-full rounded-full bg-ui-green/80"
                  :style="{ width: `${ship.survivedPercent}%` }"
                />
              </div>
            </div>
          </li>
        </ul>
        <p v-if="side.note" class="text-xs text-ui-muted">{{ side.note }}</p>
      </section>
    </div>

    <section v-if="report.winner !== null" class="ui-card gap-3">
      <h3 class="ui-label">Result</h3>
      <div class="flex flex-col gap-1.5">
        <span class="text-xs text-ui-muted">Loot</span>
        <ul v-if="loot.length > 0" class="flex flex-wrap gap-2">
          <li
            v-for="item in loot"
            :key="item.key"
            class="flex items-center gap-2 rounded-md border border-ui-line bg-ui-bg/60 px-2.5 py-1.5"
          >
            <span class="h-2.5 w-2.5 rounded-full" :style="{ background: item.color }" />
            <span class="text-ui-soft">{{ item.name }}</span>
            <span class="ui-num text-ui-bright">{{ item.amount }}</span>
          </li>
        </ul>
        <span v-else class="text-ui-muted">None</span>
      </div>
      <p
        v-if="report.stationDestroyed"
        class="rounded-md border border-ui-red/40 bg-ui-red/10 px-2.5 py-1.5 text-ui-red"
      >
        Station destroyed
      </p>
      <div v-else-if="report.integrityDamage > 0" class="flex flex-col gap-1.5">
        <div class="flex items-baseline justify-between text-xs text-ui-muted">
          <span>Station integrity</span>
          <span class="ui-num">
            <span class="text-ui-red">−{{ report.integrityDamage }}</span>
            <span class="ml-1.5 text-ui-bright"
              >{{ isAttack ? '≤ ' : '' }}{{ report.defenderIntegrity }}%</span
            >
          </span>
        </div>
        <div class="h-1.5 overflow-hidden rounded-full bg-ui-line" aria-hidden="true">
          <div class="h-full rounded-full bg-ui-amber" :style="{ width: `${integrity}%` }" />
        </div>
      </div>
    </section>
  </article>
  <p v-else class="animate-pulse text-ui-muted">Loading report…</p>
</template>
