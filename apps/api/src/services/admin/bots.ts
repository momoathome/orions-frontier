import { asteroidName, type AdminBotPage, type AdminBotTarget } from '@orions-frontier/shared';
import { getDb, type QueryDb } from '../../lib/db/index.js';
import { listUsersByIds } from '../auth/index.js';
import { type BotFilter, countBotsByKind, listBots, listStationsOfBots } from '../bot/index.js';
import { listAsteroidsByIds } from '../map/index.js';
import { listStationsWithOwnerByIds } from '../station/index.js';
import { sectorPosition } from './sectors.js';
import { sumOf } from './sums.js';

/** Resolves what the goals aim at: `station:<id>[:key]`, `tech:…`, `sector:…`, `debris:…`, `user:…`. */
async function loadTargets(db: QueryDb, refs: string[]) {
  const idsOf = (...kinds: string[]) =>
    refs.flatMap((ref) => {
      const [kind = '', id = ''] = ref.split(':');
      return kinds.includes(kind) ? [id] : [];
    });
  const [stations, asteroids, users] = await Promise.all([
    listStationsWithOwnerByIds(db, idsOf('station', 'tech')),
    listAsteroidsByIds(db, idsOf('debris')),
    listUsersByIds(db, idsOf('user')),
  ]);

  return (botId: string, goalType: string, ref: string): AdminBotTarget => {
    const [kind, id = '', key, level] = ref.split(':');
    const target: AdminBotTarget = { name: null, position: null, owner: null, topic: null };
    switch (kind) {
      case 'station':
      case 'tech': {
        const station = stations.find((row) => row.id === id);
        const topicKind =
          kind === 'tech' ? 'research' : goalType === 'onboarding_mission' ? 'mission' : 'building';
        return {
          name: station?.name ?? null,
          position: station ? { x: station.x, y: station.y } : null,
          owner: station && station.owner.id !== botId ? station.owner : null,
          topic: key ? { kind: topicKind, key, level: level ? Number(level) : null } : null,
        };
      }
      case 'sector': {
        const [x, y] = [Number(id), Number(key)];
        return { ...target, name: `Sector ${x}, ${y}`, position: sectorPosition(x, y) };
      }
      case 'debris': {
        const asteroid = asteroids.find((row) => row.id === id);
        return asteroid
          ? {
              ...target,
              name: asteroidName(asteroid),
              position: { x: asteroid.x, y: asteroid.y },
            }
          : target;
      }
      case 'user':
        return { ...target, owner: users.find((row) => row.id === id) ?? null };
      default:
        return target;
    }
  };
}

/** One page of the open bots; `goal` is that of the home station. */
export async function getBots(
  filter: BotFilter,
  page: { limit: number; offset: number }
): Promise<AdminBotPage> {
  const db = getDb();
  const [counts, bots] = await Promise.all([countBotsByKind(db), listBots(db, filter, page)]);
  const stations = await listStationsOfBots(
    db,
    bots.map((bot) => bot.id)
  );
  const targetOf = await loadTargets(
    db,
    stations.flatMap((station) => station.targetRef ?? [])
  );
  const matching = counts.filter(
    (row) =>
      (!filter.profile || row.profile === filter.profile) &&
      (!filter.strength || row.strength === filter.strength) &&
      (!filter.goal || (row.goal ?? 'none') === filter.goal)
  );
  return {
    total: sumOf(matching, (row) => row.bots),
    bots: bots.map(({ lastAction, lastReason, decidedAt, ...bot }) => ({
      ...bot,
      lastAction: lastAction
        ? { action: lastAction, reason: lastReason ?? '', at: decidedAt.toISOString() }
        : null,
      stations: stations
        .filter((station) => station.userId === bot.id)
        .map(
          ({
            id,
            name,
            x,
            y,
            sectorId,
            goalType,
            targetRef,
            startedAt,
            lastProgressAt,
            blocked,
          }) => ({
            id,
            name,
            x,
            y,
            sectorId,
            goal: goalType
              ? {
                  type: goalType,
                  target: targetOf(bot.id, goalType, targetRef ?? ''),
                  startedAt: startedAt?.toISOString() ?? null,
                  lastProgressAt: lastProgressAt?.toISOString() ?? null,
                  blocked,
                }
              : null,
          })
        ),
    })),
  };
}
