import {
  ACHIEVEMENTS,
  achievementTitle,
  coarseIntegrity,
  getBuilding,
  getDefenseUpgrade,
  getResearchDefinition,
  getSpacecraft,
  resources,
} from '@orions-frontier/game-config';
import {
  buildingKeys,
  defenseUpgradeKeys,
  entriesOf,
  isOneOf,
  logbookDataSchemas,
  LogbookEntrySchema,
  resourceKeys,
  type LogbookData,
  type LogbookEntry,
  type LogbookEntryType,
  type LostLevels,
  type ResourceMap,
} from '@orions-frontier/shared';
import { getDb, type QueryDb, type Tx } from '../../lib/db/index.js';
import {
  insertLogbookEntries,
  listLogbookEntriesByUser,
  listLogbookEntriesInPeriod,
  type NewLogbookEntry,
} from './repositories/logbook-entries.js';
import type {
  BuildingCompletedEvent,
  CombatResolvedEvent,
  PlaytestCompletionEvent,
} from '../../lib/completion-events.js';

type NewEntry = NewLogbookEntry;

const resourceList = (map: ResourceMap): string =>
  entriesOf(map)
    .filter(([, amount]) => amount > 0)
    .map(([key, amount]) => `${amount.toLocaleString('en-US')} ${resources[key].name}`)
    .join(', ') || 'nothing';

const MISSION_STAGE: Record<string, string> = {
  target_reached: 'reached its target',
  returned: 'returned home',
  arrived: 'arrived',
};

const completedText = (name: string, { repaired, newLevel }: BuiltLevel) =>
  `${name} ${repaired ? 'repaired' : 'upgraded'} to level ${newLevel}`;
type BuiltLevel = Pick<BuildingCompletedEvent, 'repaired' | 'newLevel'>;

/** "Dock lost 2 levels"; both sides learn how many, only the defender which and what is left. */
function hitText(event: CombatResolvedEvent): string {
  if (event.bombTarget === null || event.levelsLost === null) return '';
  const name =
    event.bombTarget === 'station_defense' ? 'Station defense' : getBuilding(event.bombTarget).name;
  const lost = levelCount(event.levelsLost);
  if (lost === 0) return ` ${name} hit, no level lost.`;
  return ` ${name} lost ${lost} ${lost === 1 ? 'level' : 'levels'}.`;
}
const levelCount = (lost: LostLevels | null) =>
  Object.values(lost ?? {}).reduce((sum, { from, to }) => sum + from - to, 0);

/** `data` keeps its documented fields only, so a whole event can be passed. */
function entry<T extends LogbookEntryType>(
  event: PlaytestCompletionEvent,
  type: T,
  summary: string,
  data: LogbookData[T],
  userId = event.userId,
  stationId = event.stationId
): NewEntry {
  return {
    userId,
    eventId: event.eventId,
    type,
    stationId,
    summary: summary.slice(0, 255),
    data: logbookDataSchemas[type].safeParse(data).data ?? null,
    occurredAt: event.occurredAt,
  };
}

/** Maps a completion event to the player-facing entries it produces (mining ticks are noise). */
function entriesFor(event: PlaytestCompletionEvent, defenderUserId?: string): NewEntry[] {
  switch (event.type) {
    case 'building_completed': {
      const name = isOneOf(buildingKeys, event.buildingKey)
        ? getBuilding(event.buildingKey).name
        : event.buildingKey;
      return [entry(event, event.type, completedText(name, event), event)];
    }
    case 'defense_completed': {
      const name = isOneOf(defenseUpgradeKeys, event.defenseKey)
        ? getDefenseUpgrade(event.defenseKey).name
        : event.defenseKey;
      return [entry(event, event.type, completedText(name, event), event)];
    }
    case 'spacecraft_completed': {
      const name = getSpacecraft(event.spacecraftKey)?.name ?? event.spacecraftKey;
      return [entry(event, event.type, `${event.amount}× ${name} built`, event)];
    }
    case 'miners_assigned': {
      const name = getSpacecraft(event.spacecraftKey)?.name ?? event.spacecraftKey;
      const resource = isOneOf(resourceKeys, event.resourceKey)
        ? resources[event.resourceKey].name
        : event.resourceKey;
      const verb = event.rerouted ? 'rerouted' : 'sent';
      return [
        entry(
          event,
          event.type,
          `${event.amount}× ${name} ${verb} to ${event.asteroidName} (${resource})`,
          event
        ),
      ];
    }
    case 'warp_skipped': {
      const name = getSpacecraft(event.spacecraftKey)?.name ?? event.spacecraftKey;
      return [
        entry(
          event,
          event.type,
          `${event.amount}× ${name} flew without warp: not enough Hydrogenium`,
          event
        ),
      ];
    }
    case 'storage_full': {
      const name = getSpacecraft(event.spacecraftKey)?.name ?? event.spacecraftKey;
      return [entry(event, event.type, `${event.amount}× ${name} came home: storage full`, event)];
    }
    case 'transport_delivered': {
      const name = getSpacecraft(event.spacecraftKey)?.name ?? event.spacecraftKey;
      const returned = resourceList(event.returned);
      return [
        entry(
          event,
          event.type,
          `${event.amount}× ${name} delivered ${resourceList(event.delivered)}` +
            (returned === 'nothing' ? '' : `; ${returned} flies back: storage full`),
          event
        ),
      ];
    }
    case 'research_completed': {
      const name = getResearchDefinition(event.technologyKey)?.name ?? event.technologyKey;
      return [entry(event, event.type, `Research completed: ${name} ${event.newLevel}`, event)];
    }
    case 'queue_job_dropped': {
      const name =
        event.kind === 'research'
          ? (getResearchDefinition(event.key)?.name ?? event.key)
          : isOneOf(buildingKeys, event.key)
            ? getBuilding(event.key).name
            : isOneOf(defenseUpgradeKeys, event.key)
              ? getDefenseUpgrade(event.key).name
              : event.key;
      return [
        entry(
          event,
          event.type,
          `Queued ${name} ${event.targetLevel} could not start, refunded ${resourceList(event.refunded)}`,
          event
        ),
      ];
    }
    case 'world_mission_completed': {
      const mission = event.missionType === 'expedition' ? 'Expedition' : 'Colony ship';
      const stage = MISSION_STAGE[event.stage] ?? event.stage;
      return [entry(event, event.type, `${mission} ${stage}`, event)];
    }
    case 'colony_established':
      return [
        entry(
          event,
          event.type,
          `Colony established in sector ${event.sectorX}, ${event.sectorY}`,
          event,
          event.userId,
          event.colonyStationId
        ),
      ];
    case 'combat_resolved': {
      const data = (
        integrityDamage: number | null,
        defenderIntegrity: number | null
      ): LogbookData['combat_resolved'] => ({
        winner: event.winner === 'attacker' || event.winner === 'defender' ? event.winner : null,
        turnedBack:
          event.winner === 'allied'
            ? 'target_allied'
            : event.winner === 'none'
              ? 'target_destroyed'
              : null,
        attackerLosses: event.attackerLosses,
        defenderLosses: event.defenderLosses,
        integrityDamage,
        defenderIntegrity,
        stationDestroyed: event.stationDestroyed,
        bombTarget: event.bombTarget,
        bombersShotDown: event.bombersShotDown,
        levelsLost: levelCount(event.levelsLost),
      });
      // Like the combat report: the attacker learns the integrity only after a hit, in coarse tiers.
      const attackerData = data(
        null,
        event.levelsLost !== null && event.defenderIntegrity !== null
          ? coarseIntegrity(event.defenderIntegrity)
          : null
      );
      if (event.winner === 'allied') {
        const summary = 'Attack target is now an ally, fleet turned back';
        return [entry(event, event.type, summary, attackerData)];
      }
      if (event.winner === 'none') {
        const summary = 'Attack target was already destroyed, fleet turned back';
        return [entry(event, event.type, summary, attackerData)];
      }
      const won = event.winner === 'attacker';
      const losses = `losses: ${event.attackerLosses} attacker, ${event.defenderLosses} defender`;
      const shot = event.bombersShotDown;
      const pointDefense =
        shot > 0 ? ` Point Defense shot down ${shot} ${shot === 1 ? 'bomber' : 'bombers'}.` : '';
      const destroyed = event.stationDestroyed ? ' Station destroyed.' : '';
      const coarse =
        destroyed ||
        (attackerData.defenderIntegrity === null
          ? ''
          : ` Integrity at most ${attackerData.defenderIntegrity}%.`);
      const exact =
        destroyed ||
        (event.integrityDamage > 0 && event.defenderIntegrity !== null
          ? ` Integrity -${event.integrityDamage} to ${event.defenderIntegrity}%.`
          : '');
      const entries = [
        entry(
          event,
          event.type,
          `Attack ${won ? 'succeeded' : 'repelled'} (${losses}).${pointDefense}${hitText(event)}${coarse}`,
          attackerData
        ),
      ];
      if (defenderUserId && defenderUserId !== event.userId) {
        entries.push(
          entry(
            event,
            'combat_defended',
            `Station attacked, ${won ? 'defense broken' : 'attack repelled'} (${losses}).${pointDefense}${hitText(event)}${exact}`,
            {
              ...data(event.integrityDamage, event.defenderIntegrity),
              lostLevels: event.levelsLost ?? {},
              leftoverDamage: event.leftoverDamage,
            },
            defenderUserId,
            event.defenderStationId
          )
        );
      }
      return entries;
    }
    case 'loot_delivered':
      return [entry(event, event.type, `Loot delivered: ${resourceList(event.credited)}`, event)];
    case 'onboarding_chapter_completed':
      return [
        entry(event, event.type, `Beginner missions: chapter ${event.chapter} complete`, event),
      ];
    case 'achievement_unlocked': {
      const definition = ACHIEVEMENTS.find(({ key }) => key === event.achievementKey);
      if (!definition) return [];
      return [
        entry(event, event.type, `Achievement: ${achievementTitle(definition, event.tier)}`, event),
      ];
    }
    default:
      return [];
  }
}

/**
 * Records completion events in the owning players' logbooks. Idempotent per event id.
 * known-limit: written after the completing transaction; a crash in between loses that entry only.
 */
export async function recordLogbookEvents(events: readonly PlaytestCompletionEvent[]) {
  if (events.length === 0) return;
  const rows = events.flatMap((event) =>
    entriesFor(event, event.type === 'combat_resolved' ? event.defenderUserId : undefined)
  );
  if (rows.length === 0) return;
  await insertLogbookEntries(getDb(), rows);
}

/** Alliance events (joined, left, roles) written inside the caller's transaction. */
export async function recordAllianceEntries(
  db: QueryDb,
  entries: {
    userId: string;
    eventId: string;
    summary: string;
    data: LogbookData['alliance'];
    occurredAt: Date;
  }[]
) {
  if (entries.length === 0) return;
  await insertLogbookEntries(
    db,
    entries.map((e) => ({
      ...e,
      type: 'alliance' as const,
      stationId: null,
      summary: e.summary.slice(0, 255),
    }))
  );
}

/** Tells the owner that the operator changed a station, inside the caller's transaction. */
export async function recordStationChange(
  tx: Tx,
  {
    eventId,
    userId,
    stationId,
    data,
    occurredAt,
  }: {
    eventId: string;
    userId: string;
    stationId: string;
    data: LogbookData['station_changed_by_operator'];
    occurredAt: Date;
  }
) {
  const { name, previousName, sector } = data;
  const summary = sector
    ? `The operator moved ${name} to sector ${sector.x}, ${sector.y}`
    : `The operator renamed a station to ${name} (was ${previousName ?? 'unknown'})`;
  await insertLogbookEntries(tx, [
    {
      userId,
      eventId: `station_changed_by_operator:${eventId}`,
      type: 'station_changed_by_operator',
      stationId,
      summary: summary.slice(0, 255),
      data,
      occurredAt,
    },
  ]);
}

/** Tells the owner what the operator gave a station, inside the caller's transaction. */
export async function recordOperatorGrant(
  tx: Tx,
  grant: {
    eventId: string;
    userId: string;
    station: { id: string; name: string };
    data: LogbookData['operator_grant'];
    occurredAt: Date;
  }
) {
  const { eventId, userId, station, data, occurredAt } = grant;
  const ships = data.ships.map(
    ({ spacecraftKey, amount }) =>
      `${amount.toLocaleString('en-US')}× ${getSpacecraft(spacecraftKey)?.name ?? spacecraftKey}`
  );
  const given = [
    ...(Object.keys(data.resources).length > 0 ? [resourceList(data.resources)] : []),
    ...ships,
  ].join(', ');
  await insertLogbookEntries(tx, [
    {
      userId,
      eventId: `operator_grant:${eventId}`,
      type: 'operator_grant',
      stationId: station.id,
      // What was given comes first, since the name of a station can fill the line.
      summary: `The operator gave you ${given} at ${station.name}`.slice(0, 255),
      data,
      occurredAt,
    },
  ]);
}

/** Tells the owner that the operator ended a stuck flight, inside the caller's transaction. */
export async function recordFlightEnded(
  tx: Tx,
  flight: {
    id: string;
    userId: string;
    stationId: string;
    data: LogbookData['flight_ended_by_operator'];
    occurredAt: Date;
  }
) {
  const { id, userId, stationId, data, occurredAt } = flight;
  const stored = Object.keys(data.credited).length > 0 ? resourceList(data.credited) : null;
  const summary =
    data.flight === 'expedition'
      ? `The operator ended a stuck drone flight and refunded ${stored ?? 'nothing'}`
      : `The operator ended a stuck ${data.flight} flight; its ships are at ${data.station}` +
        (stored ? ` with ${stored}` : '');
  await insertLogbookEntries(tx, [
    {
      userId,
      eventId: `flight_ended_by_operator:${id}`,
      type: 'flight_ended_by_operator',
      stationId,
      summary: summary.slice(0, 255),
      data,
      occurredAt,
    },
  ]);
}

const COMBAT_ENTRY_TYPES = new Set<LogbookEntryType>([
  'combat_resolved',
  'combat_defended',
  'loot_delivered',
]);

type LogbookRow = Awaited<ReturnType<typeof listLogbookEntriesByUser>>[number];

/**
 * An entry as a tool reads it, without what is for members only: circulars quote the alliance board,
 * and offers of a pact are not public until accepted. Told by the event id, because older entries
 * have no data; an old `ended` may have been an offer, so it counts as one.
 */
const forTools = (row: LogbookRow): LogbookRow => {
  if (row.type !== 'alliance') return row;
  if (row.eventId.includes(':circular')) return { ...row, summary: 'Circular of your alliance' };
  const offer =
    /:(ally|nap|declined):\d+$/.test(row.eventId) ||
    (row.data === null && /:ended:\d+$/.test(row.eventId));
  return offer ? { ...row, summary: 'Diplomatic offer', data: null } : row;
};

function toLogbookEntry(row: LogbookRow): LogbookEntry {
  const shown = {
    id: row.id,
    type: row.type,
    stationId: row.stationId,
    summary: row.summary,
    occurredAt: row.occurredAt.toISOString(),
    // Combat event ids are `kind:missionId:stage` (completionEventId), so the entry links its report.
    combatId: COMBAT_ENTRY_TYPES.has(row.type) ? (row.eventId.split(':')[1] ?? null) : null,
  };
  // Data written before its schema changed must not break the whole page.
  return (
    LogbookEntrySchema.safeParse({ ...shown, data: row.data }).data ?? {
      ...shown,
      data: null,
    }
  );
}

export async function getLogbook(
  userId: string,
  page: { limit: number; offset: number; type?: LogbookEntryType },
  forTool = false
): Promise<LogbookEntry[]> {
  const rows = await listLogbookEntriesByUser(getDb(), userId, page);
  return (forTool ? rows.map(forTools) : rows).map(toLogbookEntry);
}

/** Entries of these types that happened in the period, newest first. */
export async function getLogbookOfPeriod(
  userId: string,
  period: { since: Date; until: Date },
  types: LogbookEntryType[],
  limit: number
): Promise<LogbookEntry[]> {
  const rows = await listLogbookEntriesInPeriod(getDb(), userId, period, types, limit);
  return rows.map(toLogbookEntry);
}
