import type { DefensePower } from '@orions-frontier/shared';
import { getDb } from '../../lib/db/index.js';
import { getStationResearchModifiers } from '../research/index.js';
import { getStationDefenseScore, listStationSpacecraftsForUpdate } from '../station/index.js';
import { defensePower } from './battle.js';
import { loadGarrisonDefense } from './support.js';

/**
 * What an attack on the station would meet right now, split into upgrades, own docked ships and
 * allied garrisons. Loads the defenders exactly as a battle does, so the numbers match the fight.
 */
export async function getStationDefensePower(station: {
  id: string;
  userId: string;
}): Promise<DefensePower> {
  return getDb().transaction(async (tx) => {
    const research = await getStationResearchModifiers(tx, station.id);
    const own = await listStationSpacecraftsForUpdate(tx, station.id);
    const garrisons = await loadGarrisonDefense(tx, station);
    const stationDefense = await getStationDefenseScore(tx, station.id);
    const home = defensePower(own, stationDefense, research);
    const allies = defensePower(garrisons.fleets, 0, research).ships;
    const round = Math.round;
    return {
      station: round(home.station),
      ships: round(home.ships),
      allies: round(allies),
      total: round(home.total + allies),
    };
  });
}
