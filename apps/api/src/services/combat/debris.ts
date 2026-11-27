import type { ResourceMap } from '@orions-frontier/shared';
import { getSpacecraft } from '@orions-frontier/game-config';
import type { Tx } from '../../lib/db/index.js';
import type { GameExecutionContext } from '../../lib/game-execution-context.js';
import { insertDebrisAsteroid } from '../map/index.js';

/** Share of a lost ship's build cost left in its debris. */
const DEBRIS_RECOVERY = 0.3;

/** Leaves the fight's remains next to the station as a debris asteroid for salvagers. */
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
      const recovered = Math.floor(cost.amount * amount * DEBRIS_RECOVERY);
      if (recovered > 0) {
        resources[cost.resourceKey] = (resources[cost.resourceKey] ?? 0) + recovered;
      }
    }
  }
  if (!Object.values(resources).some((amount) => amount > 0)) return null;

  // known-limit: every fight adds its own debris at the same point; merging would lock the existing
  // asteroid after the fleet rows, against the mining claim order. Lift it with a lock-order rework.
  const id = await insertDebrisAsteroid(
    tx,
    { sectorId: station.sectorId, x: station.x + 90, y: station.y + 70, resources },
    context
  );
  return { id, resources };
}
