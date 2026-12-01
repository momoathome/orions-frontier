import type { AllianceRelation } from '@orions-frontier/shared';
import { getDb } from '../../lib/db/index.js';
import { listAllianceMemberIds, listAllianceRelations } from '../alliance/index.js';
import { sumCombatBetween } from './repositories/combat-missions.js';

/**
 * The alliance's diplomacy with the score of each active war: what each side destroyed of the
 * other since the declaration, counted between the current members.
 */
// known-limit: a member who left takes their battles out of the score; store the alliance on the mission if wars need history.
export async function listDiplomacy(
  viewerId: string,
  allianceId: string
): Promise<AllianceRelation[]> {
  const db = getDb();
  const relations = await listAllianceRelations(viewerId, allianceId);
  const ours = await listAllianceMemberIds(db, allianceId);
  return Promise.all(
    relations.map(async (relation) => {
      if (relation.kind !== 'war' || relation.status !== 'active') return relation;
      const theirs = await listAllianceMemberIds(db, relation.allianceId);
      const since = new Date(relation.createdAt);
      const [attacked, defended] = await Promise.all([
        sumCombatBetween(db, ours, theirs, since),
        sumCombatBetween(db, theirs, ours, since),
      ]);
      return {
        ...relation,
        warScore: {
          ours: {
            shipsDestroyed: attacked.defenderLosses + defended.attackerLosses,
            integrityDamage: attacked.integrityDamage,
            stationsDestroyed: attacked.stationsDestroyed,
          },
          theirs: {
            shipsDestroyed: defended.defenderLosses + attacked.attackerLosses,
            integrityDamage: defended.integrityDamage,
            stationsDestroyed: defended.stationsDestroyed,
          },
        },
      };
    })
  );
}
