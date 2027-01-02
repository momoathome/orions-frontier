import { getSpacecraft } from '@orions-frontier/game-config';
import {
  entriesOf,
  required,
  SUPERSTRUCTURE_NAMES,
  type CounterKey,
  type ResourceMap,
} from '@orions-frontier/shared';
import type { CombatResolvedEvent, PlaytestCompletionEvent } from '../../lib/completion-events.js';
import type { CounterChange } from './repositories/user-achievements.js';

const WIPEOUT_MIN_SHIPS = 5;
const NARROW_ESCAPE_BELOW = 0.1;

const total = (map: ResourceMap) => entriesOf(map).reduce((sum, [, amount]) => sum + amount, 0);

const SUPERSTRUCTURE_COUNTERS: Record<(typeof SUPERSTRUCTURE_NAMES)[number], CounterKey> = {
  'Ancient Gate': 'ancient_gate_salvaged',
  'Derelict Ark': 'derelict_ark_salvaged',
  'Dyson Fragment': 'dyson_fragment_salvaged',
};

const HIGHEST_LEVELS: Record<string, CounterKey> = {
  core: 'max_core',
  warehouse: 'max_warehouse',
  scanner: 'max_scanner',
};

/** Finished ships count one by one, not when the whole order is done. */
export function builtShipsProgress(
  userId: string,
  spacecraftKey: string,
  amount: number
): CounterChange[] {
  const role = getSpacecraft(spacecraftKey)?.role;
  const changes: CounterChange[] = [{ userId, key: 'ships_built', amount }];
  if (role === 'miner') changes.push({ userId, key: 'miners_built', amount });
  if (role === 'fighter' || role === 'bomber') {
    changes.push({ userId, key: 'warships_built', amount });
  }
  if (spacecraftKey === 'horus' || spacecraftKey === 'reaper') {
    changes.push({ userId, key: 'heavy_warships_built', amount });
  }
  return changes;
}

/** Nobody learns more from a counter than from their own combat report. */
function battleProgress(event: CombatResolvedEvent): CounterChange[] {
  if (event.winner !== 'attacker' && event.winner !== 'defender') return [];
  const { attackerLosses, defenderLosses, defenderIntegrity } = event;
  const attacked = (key: CounterKey, amount = 1) => ({ userId: event.userId, key, amount });
  const defended = (key: CounterKey, amount = 1) => ({
    userId: required(event.defenderUserId, 'defender'),
    key,
    amount,
  });
  const changes = [
    attacked('ships_destroyed', defenderLosses),
    defended('ships_destroyed', attackerLosses),
  ];
  if (event.winner === 'attacker') {
    changes.push(attacked('attacks_won'));
    if (attackerLosses === 0) changes.push(attacked('flawless_wins'));
    if (event.attackerAmount === 1) changes.push(attacked('lone_wins'));
    if (event.payback) changes.push(attacked('paybacks'));
    if (event.stationDestroyed) changes.push(attacked('stations_destroyed'));
    else if (
      event.integrityDamage > 0 &&
      defenderIntegrity !== null &&
      defenderIntegrity < event.maxIntegrity * NARROW_ESCAPE_BELOW
    ) {
      changes.push(defended('narrow_escapes'));
    }
  } else {
    changes.push(defended('defenses_won'));
    if (defenderLosses === 0) changes.push(defended('flawless_wins'));
    if (event.attackerAmount >= WIPEOUT_MIN_SHIPS && attackerLosses === event.attackerAmount) {
      changes.push(attacked('fleets_lost'));
    }
  }
  return changes;
}

/** What a completed event adds to the players' counters. */
export function progressOf(event: PlaytestCompletionEvent): CounterChange[] {
  const { userId } = event;
  const own = (key: CounterKey, amount = 1) => ({ userId, key, amount });
  switch (event.type) {
    case 'mining_delivery_completed': {
      const credited = total(event.credited);
      const changes = [own('resources_lost', total(event.discarded))];
      if (credited > 0) {
        changes.push(own('mining_deliveries'));
        for (const [key, amount] of entriesOf(event.credited)) {
          changes.push(own(`mined_${key}`, amount));
        }
        if (event.wreckName !== null) changes.push(own('salvaged', credited));
        const structure = SUPERSTRUCTURE_NAMES.find((name) => name === event.wreckName);
        if (structure) changes.push(own(SUPERSTRUCTURE_COUNTERS[structure]));
        // Several groups may end on one asteroid; the last one of each assignment counts.
        if (event.asteroidExhausted && event.assignmentEnded && event.wreckName === null) {
          changes.push(own('asteroids_exhausted'));
        }
      }
      return changes;
    }
    case 'miners_assigned':
      return [own('miners_reassigned', event.amount)];
    case 'transport_delivered':
      return [own('shipped', total(event.delivered))];
    case 'building_completed': {
      // A repair brings back a level that counted before.
      if (event.repaired) return [];
      const highest = HIGHEST_LEVELS[event.buildingKey];
      return [own('building_levels'), ...(highest ? [own(highest, event.newLevel)] : [])];
    }
    case 'defense_completed':
      if (event.repaired) return [];
      return [own('defense_levels'), ...(event.allDefensesMaxed ? [own('fortresses')] : [])];
    case 'research_completed':
      return [own('research_levels')];
    case 'world_mission_completed':
      return event.missionType === 'expedition' ? [own('expeditions')] : [];
    case 'colony_established':
      return [own('colonies')];
    case 'combat_resolved':
      return battleProgress(event);
    case 'loot_delivered':
      return [own('looted', total(event.credited)), own('resources_lost', total(event.discarded))];
    case 'onboarding_chapter_completed':
      return [own('max_briefing_chapter', event.chapter)];
    default:
      return [];
  }
}
