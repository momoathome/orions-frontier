import { getResearchDefinition, resources } from '@orions-frontier/game-config';
import { resourceKeys } from '@orions-frontier/shared';
import type { PlaytestCompletionEvent } from '../../lib/completion-events.js';
import { getDb } from '../../lib/db/index.js';
import { gameNow } from '../../lib/game-execution-context.js';
import { logger } from '../../lib/logger.js';
import { listNotifiableUsers, notify, type Notification } from '../notifications/index.js';
import { findStation, listStationBuildingsByStations } from '../station/index.js';

/** Work caught up after downtime is old news. */
const MAX_AGE_MS = 60 * 60 * 1_000;

/** What the texts need to know about stations; looked up only for players who get a notification. */
export interface StationFacts {
  name: (stationId: string) => string;
  isBuilding: (stationId: string) => boolean;
}

export function notificationsFor(
  event: PlaytestCompletionEvent,
  stations: StationFacts
): Notification[] {
  const { userId, stationId } = event;
  switch (event.type) {
    case 'research_completed': {
      const name = getResearchDefinition(event.technologyKey)?.name ?? event.technologyKey;
      return [
        {
          userId,
          kind: 'research',
          title: 'Research complete',
          body: `${name} ${event.newLevel}`,
          tag: 'research',
          target: { view: 'research' },
        },
      ];
    }
    case 'building_completed':
    case 'defense_completed':
      if (!stationId || stations.isBuilding(stationId)) return [];
      return [
        {
          userId,
          kind: 'construction',
          title: 'Construction finished',
          body: `${stations.name(stationId)} is building nothing now.`,
          tag: `construction:${stationId}`,
          target: { view: 'station', id: stationId },
        },
      ];
    case 'mining_delivery_completed': {
      // A resource that fitted only in part: this delivery filled its storage, later ones do not.
      const filled = resourceKeys.filter(
        (key) => (event.credited[key] ?? 0) > 0 && (event.discarded[key] ?? 0) > 0
      );
      if (!stationId || filled.length === 0) return [];
      return [
        storageFull(
          userId,
          stationId,
          stations,
          filled.map((key) => resources[key].name).join(', ')
        ),
      ];
    }
    case 'storage_full':
      return stationId ? [storageFull(userId, stationId, stations, 'Miners came home')] : [];
    case 'combat_resolved': {
      const battle = {
        kind: 'battle' as const,
        tag: `battle:${event.missionId}`,
        target: { view: 'battle' as const, id: event.missionId },
      };
      const target = stations.name(event.defenderStationId);
      if (event.winner === 'allied' || event.winner === 'none') {
        return [
          { ...battle, userId, title: 'Your fleet turned back', body: `No battle at ${target}.` },
        ];
      }
      const won = event.winner === 'attacker';
      const levels = Object.values(event.levelsLost ?? {}).reduce(
        (sum, { from, to }) => sum + from - to,
        0
      );
      const lost = levels > 0 ? ` ${levels} ${levels === 1 ? 'level' : 'levels'} lost.` : '';
      const ended = event.stationDestroyed ? ' The station was destroyed.' : '';
      const messages: Notification[] = [
        {
          ...battle,
          userId,
          title: won ? 'Your attack succeeded' : 'Your attack was repelled',
          body: `Battle at ${target}.${ended}`,
        },
      ];
      if (event.defenderUserId && event.defenderUserId !== userId) {
        messages.push({
          ...battle,
          userId: event.defenderUserId,
          title: won ? `${target} was overrun` : `${target} held`,
          body: won ? `The attacker won.${ended || lost}` : 'The attack was repelled.',
        });
      }
      return messages;
    }
    default:
      return [];
  }
}

const storageFull = (
  userId: string,
  stationId: string,
  stations: StationFacts,
  body: string
): Notification => ({
  userId,
  kind: 'storage',
  title: `Storage full at ${stations.name(stationId)}`,
  body,
  tag: `storage:${stationId}`,
  target: { view: 'station', id: stationId },
});

/** Notifies the players behind settled work; like `notify`, call it without waiting. */
export async function notifyEvents(events: readonly PlaytestCompletionEvent[]): Promise<void> {
  const oldest = gameNow().getTime() - MAX_AGE_MS;
  const recent = events.filter((event) => event.occurredAt.getTime() >= oldest);
  const playersOf = (event: PlaytestCompletionEvent) =>
    event.type === 'combat_resolved' && event.defenderUserId
      ? [event.userId, event.defenderUserId]
      : [event.userId];
  try {
    const users = await listNotifiableUsers([...new Set(recent.flatMap(playersOf))]);
    const relevant = recent.filter((event) => playersOf(event).some((id) => users.has(id)));
    if (relevant.length === 0) return;
    const ids = [
      ...new Set(
        relevant
          .map((e) => (e.type === 'combat_resolved' ? e.defenderStationId : e.stationId))
          .filter((id) => id !== null)
      ),
    ];
    const db = getDb();
    const [rows, buildings] = await Promise.all([
      Promise.all(ids.map((id) => findStation(db, id))),
      listStationBuildingsByStations(db, ids),
    ]);
    const names = new Map(rows.flatMap((row) => (row ? [[row.id, row.name]] : [])));
    const building = new Set(
      buildings.filter((row) => row.upgradeEndsAt).map((row) => row.stationId)
    );
    const stations: StationFacts = {
      name: (id) => names.get(id) ?? 'a station',
      isBuilding: (id) => building.has(id),
    };
    await notify(relevant.flatMap((event) => notificationsFor(event, stations)));
  } catch (error) {
    logger.error({ err: error }, 'Notifications for settled work failed');
  }
}
