import {
  calculateInfluence,
  isResearchKey,
  type InfluenceInput,
} from '@orions-frontier/game-config';
import type {
  AllianceRankingEntry,
  Ranking,
  RankingEntry,
  RankingOwners,
} from '@orions-frontier/shared';
import { getDb, type QueryDb } from '../../lib/db/index.js';
import {
  listBuildingLevelsByStations,
  listSpacecraftAmountsByStations,
  listActiveStationOwners,
} from '../station/index.js';
import { listUserResearchByUsers } from '../research/index.js';
import { getAllianceMemberships } from '../alliance/index.js';

/** Equal values share a rank (1, 2, 2, 4); `items` must be sorted by value, highest first. */
function withRanks<T>(items: T[], value: (item: T) => number): (T & { rank: number })[] {
  let rank = 0;
  let previous = Number.NaN;
  return items.map((item, index) => {
    if (value(item) !== previous) rank = index + 1;
    previous = value(item);
    return { ...item, rank };
  });
}

/** The player ranking's Influence summed per alliance; members without a station are not in it. */
function rankAlliances(
  players: Pick<RankingEntry, 'userId' | 'influence' | 'ownerType'>[],
  memberships: Awaited<ReturnType<typeof getAllianceMemberships>>
): AllianceRankingEntry[] {
  const sums = new Map<string, Omit<AllianceRankingEntry, 'rank' | 'averageInfluence'>>();
  for (const player of players) {
    const membership = memberships.get(player.userId);
    if (!membership) continue;
    const sum = sums.get(membership.allianceId) ?? {
      ...membership,
      ownerType: player.ownerType,
      members: 0,
      influence: 0,
    };
    sum.members += 1;
    sum.influence += player.influence;
    sums.set(membership.allianceId, sum);
  }
  const sorted = [...sums.values()]
    .map((sum) => ({ ...sum, averageInfluence: Math.round(sum.influence / sum.members) }))
    .sort((a, b) => b.influence - a.influence || a.tag.localeCompare(b.tag));
  return withRanks(sorted, (a) => a.influence);
}

/** Every owner of a standing station, or only those asked for, with the Influence of all they own. */
export async function listInfluence(db: QueryDb, onlyUserIds?: readonly string[]) {
  // known-limit: loads every station's levels and fleet per request; cache or materialize once player counts grow.
  const allOwners = await listActiveStationOwners(db);
  const owners = onlyUserIds
    ? allOwners.filter((owner) => onlyUserIds.includes(owner.userId))
    : allOwners;
  const stationIds = owners.map((owner) => owner.stationId);
  const userIds = [...new Set(owners.map((owner) => owner.userId))];
  const [levelRows, researchRows, spacecraftRows] =
    stationIds.length === 0
      ? [[], [], []]
      : await Promise.all([
          listBuildingLevelsByStations(db, stationIds),
          listUserResearchByUsers(db, userIds),
          listSpacecraftAmountsByStations(db, stationIds),
        ]);

  const ownerByStation = new Map(owners.map((owner) => [owner.stationId, owner.userId]));
  const inputs = new Map<string, InfluenceInput>();
  const entries = new Map<string, Omit<RankingEntry, 'rank' | 'influence' | 'allianceTag'>>();
  for (const owner of owners) {
    const entry = entries.get(owner.userId) ?? {
      userId: owner.userId,
      username: owner.username,
      ownerType: owner.botUserId ? ('bot' as const) : ('player' as const),
      stationCount: 0,
      // Owners come oldest first, so the first station seen is the home to focus on.
      x: owner.x,
      y: owner.y,
    };
    entry.stationCount += 1;
    entries.set(owner.userId, entry);
    if (!inputs.has(owner.userId)) {
      inputs.set(owner.userId, { levels: [], research: {}, spacecrafts: [] });
    }
  }
  const inputFor = (stationId: string) => {
    const owner = ownerByStation.get(stationId);
    return owner ? inputs.get(owner) : undefined;
  };
  for (const row of levelRows) {
    inputFor(row.stationId)?.levels.push({ key: row.buildingKey, level: row.level });
  }
  for (const row of researchRows) {
    const input = inputs.get(row.userId);
    if (input && isResearchKey(row.technologyKey)) input.research[row.technologyKey] = row.level;
  }
  for (const row of spacecraftRows) {
    inputFor(row.stationId)?.spacecrafts.push({ key: row.spacecraftKey, amount: row.amount });
  }

  return [...entries.values()].map((entry) => ({
    ...entry,
    influence: calculateInfluence(
      inputs.get(entry.userId) ?? { levels: [], research: {}, spacecrafts: [] }
    ),
  }));
}

/**
 * Server-wide ranking by the Influence of every station and ship a player owns. With `owners` the
 * players or the bots are ranked among themselves.
 */
export async function getRanking(
  userId: string,
  limit: number,
  owners: RankingOwners = 'all'
): Promise<Ranking> {
  const db = getDb();
  const sorted = (await listInfluence(db))
    .filter((entry) => owners === 'all' || `${entry.ownerType}s` === owners)
    .sort((a, b) => b.influence.total - a.influence.total || a.username.localeCompare(b.username));
  const ranked = withRanks(
    sorted.map(({ influence, ...entry }) => ({
      ...entry,
      influence: influence.total,
      breakdown: influence,
    })),
    (entry) => entry.influence
  );
  // The requester joins the lookup: their alliance counts even before they own a station.
  const memberships = await getAllianceMemberships(db, [
    ...sorted.map((entry) => entry.userId),
    userId,
  ]);
  const tagged = ranked.map((entry) => ({
    ...entry,
    allianceTag: memberships.get(entry.userId)?.tag ?? null,
  }));
  const own = tagged.find((entry) => entry.userId === userId);
  // Other players see only the total, never how it splits into buildings, defense and fleet.
  const publicEntry = ({ breakdown: _, ...entry }: (typeof tagged)[number]): RankingEntry => entry;
  const alliances = rankAlliances(tagged, memberships);
  const myAllianceId = memberships.get(userId)?.allianceId;
  const myAllianceEntry = alliances.find((entry) => entry.allianceId === myAllianceId);

  return {
    top: tagged.slice(0, limit).map(publicEntry),
    alliances: alliances.slice(0, limit),
    me: own ?? null,
    myAlliance: myAllianceEntry
      ? {
          entry: myAllianceEntry,
          members: tagged
            .filter((entry) => memberships.get(entry.userId)?.allianceId === myAllianceId)
            .map(publicEntry),
        }
      : null,
    totalPlayers: tagged.length,
  };
}
