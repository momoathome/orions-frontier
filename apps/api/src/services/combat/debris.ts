import type { ResourceMap } from '@orions-frontier/shared';
import { COMBAT, getSpacecraft } from '@orions-frontier/game-config';
import type { Tx } from '../../lib/db/index.js';
import type { GameExecutionContext } from '../../lib/game-execution-context.js';
import type { Coordinate } from '../../lib/travel.js';
import { WORLD_CONFIG } from '../../lib/world-config.js';
import { insertDebrisAsteroid, listAsteroidPositionsInSector } from '../map/index.js';

/** Distances from the station to try, nearest first; well clear of its picture on the map. */
const RINGS = [300, 450, 600];
const SPOTS_PER_RING = 12;

/**
 * The nearest spot around the station that keeps the usual distance to every asteroid and older
 * debris. With none left, the spot with the most room.
 */
export function debrisPosition(station: Coordinate, taken: Coordinate[]): Coordinate {
  let best = { spot: { x: station.x, y: station.y }, room: -1 };
  for (const radius of RINGS) {
    for (let index = 0; index < SPOTS_PER_RING; index += 1) {
      const angle = ((index + 1) / SPOTS_PER_RING) * Math.PI * 2;
      const spot = {
        x: Math.round(station.x + Math.cos(angle) * radius),
        y: Math.round(station.y + Math.sin(angle) * radius),
      };
      const room = Math.min(...taken.map(({ x, y }) => Math.hypot(x - spot.x, y - spot.y)));
      if (room >= WORLD_CONFIG.ASTEROID_MIN_DISTANCE) return spot;
      if (room > best.room) best = { spot, room };
    }
  }
  return best.spot;
}

/** Leaves the fight's remains near the station as a debris asteroid for salvagers. */
export async function createDebrisFromLosses(
  tx: Tx,
  /** The locked station row of the fight. */
  station: { sectorId: string; x: number; y: number },
  losses: Map<string, number>,
  context: GameExecutionContext,
  /** Further remains, e.g. the storage and investment of a destroyed station. */
  extra: ResourceMap = {}
): Promise<{ id: string; resources: ResourceMap } | null> {
  const resources: ResourceMap = { ...extra };
  for (const [spacecraftKey, amount] of losses) {
    for (const cost of getSpacecraft(spacecraftKey)?.costs ?? []) {
      const recovered = Math.floor(cost.amount * amount * COMBAT.SHIP_DEBRIS_SHARE);
      if (recovered > 0) {
        resources[cost.resourceKey] = (resources[cost.resourceKey] ?? 0) + recovered;
      }
    }
  }
  if (!Object.values(resources).some((amount) => amount > 0)) return null;

  // known-limit: every fight adds its own debris; merging would lock the existing
  // asteroid after the fleet rows, against the mining claim order. Lift it with a lock-order rework.
  const position = debrisPosition(
    station,
    await listAsteroidPositionsInSector(tx, station.sectorId)
  );
  const id = await insertDebrisAsteroid(
    tx,
    { sectorId: station.sectorId, ...position, resources },
    context
  );
  return { id, resources };
}
