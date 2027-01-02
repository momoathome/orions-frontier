<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { getSpacecraft } from '@orions-frontier/game-config';
import {
  buildingKeys,
  entriesOf,
  isOneOf,
  type CombatParty,
  type CombatReport,
} from '@orions-frontier/shared';
import { apiClient, apiErrorMessage } from '../../shared/api/api-client';
import { queuedJobName } from '../../shared/lib/queue';
import { useAuthStore } from '../auth/index.js';
import CostList from '../../shared/ui/CostList.vue';
import CombatSide from './CombatSide.vue';
import { useStationStore } from '../station/index.js';
import { bombTargetName, coreProtectionText } from './bomb-target.js';
import { useCombatStore } from './store.js';

const { combatId } = defineProps<{ combatId: string }>();
const report = ref<CombatReport | null>(null);
const auth = useAuthStore();
const combatStore = useCombatStore();
const stationStore = useStationStore();
const error = ref<string | null>(null);
const loading = ref(false);

watch(
  () => combatId,
  async (id) => {
    // The report before stays on screen until this one is here.
    loading.value = true;
    error.value = null;
    try {
      const loaded = await apiClient.get<CombatReport>(`/me/combats/${id}`);
      if (id === combatId) report.value = loaded;
    } catch (cause) {
      if (id === combatId)
        error.value = apiErrorMessage(cause, 'Combat report could not be loaded');
    } finally {
      if (id === combatId) loading.value = false;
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
  win: { box: 'border-ui-green/40 from-ui-green/15', text: 'text-ui-green' },
  loss: { box: 'border-ui-red/40 from-ui-red/15', text: 'text-ui-red' },
  neutral: { box: 'border-ui-line-strong from-ui-cyan/10', text: 'text-ui-bright' },
};
const tone = computed(() => TONES[outcome.value.tone]);
const subtitle = computed(() => {
  const current = report.value;
  if (!current) return '';
  if (current.winner === null && current.status !== 'traveling') {
    return 'The fleet turned back before a battle';
  }
  return isAttack.value
    ? `Attack on ${current.defender.stationName}`
    : `Defense of ${current.defender.stationName}`;
});

/**
 * Ships per key with the number lost; `null` losses stay unseen, a missing key lost none. `powers` is
 * what each type brought into the battle; older reports lack it and show the ships' base values.
 */
function shipRows(
  stat: 'attack' | 'defense',
  ships: Record<string, number> | null,
  losses: Record<string, number> | null,
  powers: Record<string, number> | null
) {
  return Object.entries(ships ?? {})
    .filter(([, amount]) => amount > 0)
    .map(([key, amount]) => {
      const definition = getSpacecraft(key);
      const lost = losses ? Math.min(amount, losses[key] ?? 0) : null;
      return {
        key,
        name: definition?.name ?? key,
        image: definition?.image ?? null,
        amount,
        power: powers ? (powers[key] ?? 0) : amount * (definition?.[stat] ?? 0),
        lost,
        survivors: lost === null ? null : amount - lost,
        survivedPercent: lost === null ? 100 : ((amount - lost) / amount) * 100,
      };
    });
}

const badge = (own: boolean, userId: string | null) => {
  if (!own) return null;
  return userId === auth.user?.id ? 'You' : 'Ally';
};
const partyName = (party: CombatParty | null) =>
  party ? `${party.allianceTag ? `[${party.allianceTag}] ` : ''}${party.userName}` : 'Unknown';
const partyPlace = (party: CombatParty | null) =>
  party ? `${party.stationName} · ${party.x} / ${party.y}` : 'Origin not identified';

const sides = computed(() => {
  const current = report.value;
  if (!current) return [];
  const attack = current.attackerShipAttack;
  const attackerShips = shipRows(
    'attack',
    current.attackerFleet,
    current.attackerShipLosses,
    attack
  );
  const shipDefense = current.scouting?.shipDefense ?? null;
  const defenderShips = shipRows(
    'defense',
    current.scouting?.dockedShips ?? null,
    current.defenderShipLosses,
    shipDefense
  );
  const defenderNote = (): string | null => {
    if (current.scouting) return defenderShips.length === 0 ? 'No docked ships.' : null;
    if (current.winner === null) return null;
    return `No ship flew home to report the defense. ${current.defenderLosses} defender losses.`;
  };
  return [
    {
      key: 'attacker',
      label: 'Attacker',
      name: partyName(current.attacker),
      place: partyPlace(current.attacker),
      badge: badge(current.side === 'attacker', current.attackerUserId),
      stat: 'Attack' as const,
      ships: attackerShips,
      baseValues: attack === null,
      defense: null,
      note: attackerShips.length === 0 ? 'Fleet composition unknown.' : null,
    },
    {
      key: 'defender',
      label: 'Defender',
      name: partyName(current.defender),
      place: partyPlace(current.defender),
      badge: badge(current.side === 'defender', current.defenderUserId),
      stat: 'Defense' as const,
      ships: defenderShips,
      baseValues: shipDefense === null,
      defense: current.scouting?.stationDefense ?? null,
      note: defenderNote(),
    },
  ].map((side) => {
    const known = side.ships.every((ship) => ship.lost !== null);
    const total = side.ships.reduce((sum, ship) => sum + ship.amount, 0);
    const lost = side.ships.reduce((sum, ship) => sum + (ship.lost ?? 0), 0);
    return {
      ...side,
      // Whoever has more of it wins: the fleet's attack against docked ships plus the station.
      power:
        side.ships.length > 0 || side.defense !== null
          ? side.ships.reduce((sum, ship) => sum + ship.power, side.defense ?? 0)
          : null,
      total,
      lostText: known ? lost.toLocaleString('en-US') : '?',
      survivedPercent: total > 0 && known ? ((total - lost) / total) * 100 : 100,
    };
  });
});

const loot = computed(() =>
  Object.entries(report.value?.loot ?? {})
    .filter(([, amount]) => amount > 0)
    .map(([resourceKey, amount]) => ({ resourceKey, amount }))
);
const integrity = computed(() => Math.max(0, Math.min(100, report.value?.defenderIntegrity ?? 0)));
/** What the bombers hit, next to the integrity; exact levels only in the defender's own report. */
const hit = computed(() => {
  const current = report.value;
  if (!current?.bombTarget || !current.targetHit) return null;
  const { bombTarget, levelsLost, buildingDamage } = current;
  return {
    name: bombTargetName(bombTarget),
    lost:
      levelsLost === 0
        ? 'No level lost'
        : `−${levelsLost} ${levelsLost === 1 ? 'level' : 'levels'}`,
    levels: entriesOf(buildingDamage?.levels ?? {}).map(([key, { from, to }]) => ({
      key,
      name: queuedJobName({ kind: 'building', key }),
      from,
      to,
    })),
    leftover: buildingDamage?.leftover ?? 0,
  };
});
const repairable = computed(
  () =>
    !!hit.value &&
    hit.value.levels.length > 0 &&
    !report.value?.stationDestroyed &&
    stationStore.state.stations.some((station) => station.id === report.value?.defenderStationId)
);
function repair() {
  const current = report.value;
  if (!current?.bombTarget) return;
  const building = isOneOf(buildingKeys, current.bombTarget) ? current.bombTarget : null;
  stationStore.state.focusBuilding = building;
  stationStore.state.openRequest = {
    stationId: current.defenderStationId,
    section: building ? 'buildings' : 'defense',
  };
}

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
  <div
    v-else-if="report"
    class="report text-sm"
    :class="{ 'opacity-50 transition-opacity delay-300': loading }"
    :aria-busy="loading"
    aria-live="polite"
  >
    <article class="battle">
      <CombatSide v-for="{ key, ...side } in sides" :key="key" v-bind="side" />

      <!-- Between the two sides, or above them in a narrower window. -->
      <section class="outcome bg-linear-to-b to-transparent" :class="tone.box" aria-label="Result">
        <header class="flex min-w-0 flex-col gap-0.5">
          <h3 class="text-3xl leading-tight font-semibold low:text-2xl" :class="tone.text">
            {{ outcome.text }}
          </h3>
          <p class="subtitle text-ui-soft" :title="subtitle">{{ subtitle }}</p>
          <time class="ui-num text-xs text-ui-muted" :datetime="report.arrivesAt">{{ time }}</time>
        </header>

        <template v-if="report.winner !== null">
          <div class="flex flex-col gap-1.5">
            <h4 class="text-xs text-ui-muted">Loot</h4>
            <CostList v-if="loot.length > 0" class="loot" :costs="loot" aria-label="Loot" />
            <span v-else class="text-ui-soft">None</span>
          </div>
          <p
            v-if="report.stationDestroyed"
            class="rounded-md border border-ui-red/40 bg-ui-red/10 px-2.5 py-1.5 text-ui-red"
          >
            Station destroyed
          </p>
          <div v-else-if="report.targetHit" class="flex w-full flex-col gap-1.5">
            <h4 class="text-xs text-ui-muted">Station integrity</h4>
            <p class="ui-num">
              <span class="text-ui-bright"
                >{{ isAttack ? '≤ ' : '' }}{{ report.defenderIntegrity }}%</span
              >
              <span v-if="report.integrityDamage" class="ml-2 text-ui-red"
                >−{{ report.integrityDamage }}</span
              >
            </p>
            <div class="h-1.5 overflow-hidden rounded-full bg-ui-line" aria-hidden="true">
              <div class="h-full rounded-full bg-ui-amber" :style="{ width: `${integrity}%` }" />
            </div>
            <p
              v-if="report.coreProtected !== null"
              class="text-xs"
              :class="report.coreProtected ? 'text-ui-muted' : 'text-ui-red'"
            >
              {{ coreProtectionText(report.coreProtected) }}
            </p>
          </div>
          <div v-if="hit || report.bombersShotDown > 0" class="flex w-full flex-col gap-1.5">
            <p v-if="report.bombersShotDown > 0" class="text-xs text-ui-soft">
              Point Defense shot down
              <span class="ui-num text-ui-bright">{{ report.bombersShotDown }}</span>
              {{ report.bombersShotDown === 1 ? 'bomber' : 'bombers' }}
            </p>
            <template v-if="hit">
              <h4 class="text-xs text-ui-muted">{{ hit.name }} hit</h4>
              <p class="ui-num text-ui-red">{{ hit.lost }}</p>
              <ul v-if="hit.levels.length > 0" class="text-[13px] text-ui-soft">
                <li v-for="level in hit.levels" :key="level.key">
                  {{ level.name }}
                  <span class="ui-num text-ui-bright">{{ level.from }} → {{ level.to }}</span>
                </li>
              </ul>
              <p v-if="hit.leftover > 0" class="text-xs text-ui-muted">
                <span class="ui-num">{{ hit.leftover }}</span> damage left, it heals by itself
              </p>
              <button v-if="repairable" type="button" class="ui-btn ui-btn-primary" @click="repair">
                Repair
              </button>
            </template>
          </div>
          <button type="button" class="ui-btn watch h-9 px-3" @click="combatStore.watch(report)">
            Watch battle
          </button>
        </template>
      </section>
    </article>
  </div>
  <p v-else class="ui-late text-ui-muted">Loading report…</p>
</template>

<style scoped>
/* The report stands in windows and in a part of one, so it follows its own width. */
.report {
  container: report / inline-size;
}
.battle {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 240px minmax(0, 1fr);
  gap: 12px;
}
.outcome {
  grid-area: 1 / 2;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 18px;
  text-align: center;
  border-width: 1px;
  border-radius: 8px;
  padding: 20px 14px 14px;
}
.battle > :first-child {
  grid-area: 1 / 1;
}
.battle > :nth-child(2) {
  grid-area: 1 / 3;
}
.loot {
  justify-content: center;
}
.watch {
  margin-top: auto;
}
@container report (max-width: 1040px) {
  .battle {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .battle > :first-child {
    grid-area: 2 / 1;
  }
  .battle > :nth-child(2) {
    grid-area: 2 / 2;
  }
  .outcome {
    grid-area: 1 / 1 / auto / span 2;
    flex-direction: row;
    gap: 12px 24px;
    padding: 12px 14px;
    text-align: left;
  }
  .outcome > header {
    flex: 1;
  }
  .subtitle {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .outcome > div {
    width: auto;
    min-width: 7rem;
    max-width: 14.5rem;
  }
  .loot {
    justify-content: flex-start;
  }
  .watch {
    margin: 0 0 0 auto;
  }
}
@media (max-height: 720px) {
  .outcome {
    padding-block: 8px;
  }
}
@container report (max-width: 760px) {
  .outcome {
    flex-wrap: wrap;
  }
  .outcome > header {
    flex-basis: 100%;
  }
}
@container report (max-width: 540px) {
  .battle {
    display: flex;
    flex-direction: column;
  }
  .outcome {
    order: -1;
  }
}
</style>
