import {
  required,
  AppError,
  ErrorCode,
  type AttackForecast,
  DEFAULT_BOMB_TARGET,
  type BombTarget,
  type CombatReport,
  type CombatScouting,
  type LostLevels,
  type ResourceMap,
} from '@orions-frontier/shared';
import {
  calculateProtectedStorage,
  coarseIntegrity,
  isAttackProtected,
  pointDefenseKills,
  requireSpacecraft,
  siegeDamage,
  warpCost,
} from '@orions-frontier/game-config';
import { getDb, type QueryDb, type Tx } from '../../lib/db/index.js';
import {
  findCombatMissionOfAttacker,
  findLatestScouting,
  findReturningCombatMissionForUpdate,
  findTravelingCombatMissionForUpdate,
  hasAttackedSince,
  insertCombatMission,
  listCombatMissionsByUser,
  updateCombatMission,
  type CombatMissionRow,
} from './repositories/combat-missions.js';
import { insertTrip, updateTripCargo, type TripRow } from '../fleet/index.js';
import { findUserForUpdate, updateUser } from '../auth/index.js';
import { areAllied, getAllianceTags, getSharingScope } from '../alliance/index.js';
import { calcArrivesAt, calcDistance } from '../../lib/travel.js';
import { lootFromStock, resolveBattle } from './battle.js';
import { loadGarrisonDefense } from './support.js';
import { countBombers, parseAttackFleet, reserveFleet } from './fleet-selection.js';
import { forecastAttack, forecastFromScouting, forecastSiege } from './forecast.js';
import { createDebrisFromLosses } from './debris.js';
import { destroyStation } from './destruction.js';
import { turnFleetBack } from './turn-back.js';
import { publishUserEvent } from '../../lib/realtime.js';
import { isPointVisible } from '../map/index.js';
import { notify } from '../notifications/index.js';
import {
  creditStationResources,
  damageStationTarget,
  getStationDefenseScore,
  getStationIntegrities,
  highestDefenseLevel,
  findBuildingLevel,
  deductStationResource,
  listBuildingLevels,
  listStationResourcesInKeyOrderForUpdate,
  listStationSpacecraftIdsByKeys,
  listStationSpacecraftsForUpdate,
  releaseSpacecraft,
  removeLockedSpacecraft,
  removeSpacecraft,
  settleLostLevels,
  findActiveStation,
  findOwnedStation,
  findOwnedStationForUpdate,
  findStation,
  findStationForUpdate,
  getStationVisualProfiles,
  getUserScannerCoverages,
  listStationResources,
  payRequestedWarp,
} from '../station/index.js';
import {
  applyTravelSpeed,
  getResearchModifiers,
  getStationResearchModifiers,
} from '../research/index.js';
import {
  resolveGameExecutionContext,
  type GameExecutionContext,
} from '../../lib/game-execution-context.js';
import {
  completionEventId,
  discardedResources,
  type PlaytestCompletionEvent,
} from '../../lib/completion-events.js';

type Trip = TripRow;

/** One decimal, so a report's ship types add up to a total that explains a close fight. */
const roundedPower = (byShip: Record<string, number>) =>
  Object.fromEntries(
    Object.entries(byShip).map(([key, power]) => [key, Math.round(power * 10) / 10])
  );

type CombatMissionListRow = Awaited<ReturnType<typeof listCombatMissionsByUser>>[number];

/**
 * `viewerUserId` is the side the report is seen from: the viewer, or for a shared report the ally
 * who fought, with that ally's Signature Analysis. Allies see what that member sees, never more.
 */
const toReport = (
  { mission: row, defenderUserId, arrivesAt, ...parties }: CombatMissionListRow,
  viewerUserId: string,
  signatureAnalysis: boolean,
  tags: Map<string, string>
): CombatReport => {
  // known-limit: the current tag, not the one at battle time; store it on the mission if reports need history.
  const attacker = { ...parties.attacker, allianceTag: tags.get(row.userId) ?? null };
  const defender = { ...parties.defender, allianceTag: tags.get(defenderUserId) ?? null };
  // The defender learns composition and origin only from a battle (winner set), or earlier with Signature Analysis.
  const hidden = row.winner === null && viewerUserId !== row.userId && !signatureAnalysis;
  // Attacks from before targets existed took the integrity itself.
  const targetHit = row.levelsLost !== null || row.integrityDamage > 0;
  // Outsiders learn the integrity only from a wave that came through, and then in coarse tiers.
  const defenderIntegrity =
    row.defenderIntegrity === null || viewerUserId === defenderUserId
      ? row.defenderIntegrity
      : targetHit
        ? coarseIntegrity(row.defenderIntegrity)
        : null;
  // Only ships that fly home tell the attacker what they met.
  const sawTarget = viewerUserId !== row.userId || row.attackerLosses < row.attackerAmount;
  const survivors = row.attackerSurvivors;
  // The defender learns the target only from the battle, whatever they see of the fleet before.
  const targetKnown = viewerUserId === row.userId || row.winner !== null;
  return {
    id: row.id,
    attackerStationId: row.attackerStationId,
    defenderStationId: row.defenderStationId,
    attackerUserId: row.userId,
    defenderUserId,
    side: viewerUserId === row.userId ? 'attacker' : 'defender',
    attackerFleet: hidden ? null : row.attackerFleet,
    attackerAmount: hidden ? null : row.attackerAmount,
    attackerShipAttack: hidden ? null : row.attackerShipAttack,
    attacker: hidden ? null : attacker,
    defender,
    attackerLosses: row.attackerLosses,
    defenderLosses: row.defenderLosses,
    attackerShipLosses: survivors
      ? Object.fromEntries(
          Object.entries(row.attackerFleet)
            .map(([key, amount]) => [key, amount - (survivors[key] ?? 0)] as const)
            .filter(([, lost]) => lost > 0)
        )
      : null,
    defenderShipLosses: sawTarget ? row.defenderShipLosses : null,
    winner: row.winner,
    loot: row.loot ?? {},
    bombersShotDown: row.bombersShotDown,
    targetHit,
    integrityDamage: viewerUserId === defenderUserId ? row.integrityDamage : null,
    defenderIntegrity,
    coreProtected: row.coreProtected,
    stationDestroyed: row.stationDestroyed,
    bombTarget: targetKnown ? row.bombTarget : null,
    levelsLost: Object.values(row.levelsLost ?? {}).reduce(
      (sum, { from, to }) => sum + from - to,
      0
    ),
    buildingDamage:
      row.levelsLost && viewerUserId === defenderUserId
        ? { levels: row.levelsLost, leftover: row.leftoverDamage ?? 0 }
        : null,
    returnTripId: row.returnTripId,
    scouting: sawTarget ? row.scouting : null,
    status: row.status,
    arrivesAt: arrivesAt.toISOString(),
    createdAt: row.createdAt.toISOString(),
    resolvedAt: row.resolvedAt?.toISOString() ?? null,
  };
};

/**
 * Locks both accounts, rejects a protected defender and ends the attacker's own protection. The
 * user rows lock in stable ID order to prevent deadlocks.
 */
async function lockUsersAndCheckProtection(
  tx: Tx,
  attackerUserId: string,
  defenderUserId: string,
  now: Date
) {
  const sortedIds = [attackerUserId, defenderUserId].sort();
  const [userA, userB] = await Promise.all([
    findUserForUpdate(tx, required(sortedIds[0], 'sortedIds[0]')),
    findUserForUpdate(tx, required(sortedIds[1], 'sortedIds[1]')),
  ]);
  const attUser = sortedIds[0] === attackerUserId ? userA : userB;
  const defUser = sortedIds[0] === defenderUserId ? userA : userB;
  if (await areAllied(tx, attackerUserId, defenderUserId)) {
    throw new AppError(ErrorCode.VALIDATION_ERROR, 'Cannot attack a member of your alliance');
  }
  if (defUser && isAttackProtected(defUser, now)) {
    throw new AppError(ErrorCode.VALIDATION_ERROR, 'Target account is protected from attacks');
  }
  if (attUser && !attUser.attackProtectionBrokenAt) {
    await updateUser(tx, attackerUserId, { attackProtectionBrokenAt: now });
  }
}

/** The defender and the alliance that shares the warning. */
const defenderAudience = async (defenderUserId: string) =>
  new Set([defenderUserId, ...((await getSharingScope(getDb(), defenderUserId))?.memberIds ?? [])]);

/** What the fleet's bombers aim at, null without any; naming a target without them is refused. */
function checkBombTarget(
  fleet: Record<string, number>,
  bombTarget?: BombTarget
): BombTarget | null {
  if (countBombers(fleet) > 0) return bombTarget ?? DEFAULT_BOMB_TARGET;
  if (bombTarget === undefined) return null;
  throw new AppError(
    ErrorCode.VALIDATION_ERROR,
    'Only bombers can aim at a target: add a bomber to the fleet or leave out bombTarget'
  );
}

export async function startAttack(params: {
  userId: string;
  stationId: string;
  targetStationId: string;
  /** Ships per spacecraft key; fighters and bombers travel together. */
  fleet: Record<string, number>;
  /** What the bombers aim at; the integrity if left out. */
  bombTarget?: BombTarget;
  /** Paid both ways at departure; the survivors fly home at warp too. */
  warp?: boolean;
  now?: Date;
  context?: GameExecutionContext;
}): Promise<CombatReport> {
  const warp = params.warp ?? false;
  const { groups, slowestKey, totalAmount, crew } = parseAttackFleet(params.fleet);
  const bombTarget = checkBombTarget(params.fleet, params.bombTarget);
  const context = resolveGameExecutionContext(params.context ?? params.now);
  const db = getDb();
  const mission = await db.transaction(async (tx) => {
    const attacker = await findOwnedStationForUpdate(tx, params.stationId, params.userId);
    if (!attacker) throw new AppError(ErrorCode.NOT_FOUND, 'Station not found');
    const defender = await findActiveStation(tx, params.targetStationId);
    if (!defender || defender.userId === params.userId) {
      throw new AppError(ErrorCode.VALIDATION_ERROR, 'Invalid attack target');
    }
    // Any station on the map is a target, like a blind mining run; only the forecast needs the scanner.
    await lockUsersAndCheckProtection(tx, params.userId, defender.userId, context.now);

    const rowIdByKey = await reserveFleet(tx, attacker.id, groups);

    const departedAt = context.now;
    const distance = calcDistance(attacker, defender);
    if (warp) await payRequestedWarp(tx, attacker.id, warpCost(distance, crew, 2));
    const baseArrivesAt = calcArrivesAt(departedAt, distance, requireSpacecraft(slowestKey).speed);
    const arrivesAt = await applyTravelSpeed(tx, attacker.id, baseArrivesAt, departedAt, warp);
    const tripId = await insertTrip(tx, {
      id: context.nextId('trip'),
      stationSpacecraftId: required(rowIdByKey.get(slowestKey), 'slowest group'),
      groupSize: totalAmount,
      fromType: 'station',
      fromId: attacker.id,
      fromX: attacker.x,
      fromY: attacker.y,
      toType: 'station',
      toId: defender.id,
      toX: defender.x,
      toY: defender.y,
      departedAt,
      arrivesAt,
      purpose: 'combat',
      warp,
      createdAt: context.now,
    });
    const created = await insertCombatMission(tx, {
      id: context.nextId('combat-mission'),
      userId: params.userId,
      attackerStationId: attacker.id,
      defenderStationId: defender.id,
      outboundTripId: tripId,
      attackerFleet: Object.fromEntries(groups),
      attackerAmount: totalAmount,
      bombTarget,
      createdAt: context.now,
    });
    return { mission: created, defender, arrivesAt };
  });
  // The defender's alliance shares the warning (same payload, its lists filter by membership).
  const { defender } = mission;
  void notify([
    {
      userId: defender.userId,
      kind: 'attack',
      title: `Incoming attack on ${defender.name}`,
      body: 'Lands at',
      at: mission.arrivesAt.toISOString(),
      tag: `attack:${mission.mission.id}`,
      target: { view: 'station', id: defender.id },
      ttlSeconds: Math.max(
        1,
        Math.ceil((mission.arrivesAt.getTime() - context.now.getTime()) / 1_000)
      ),
    },
  ]);
  for (const recipient of await defenderAudience(defender.userId)) {
    publishUserEvent(recipient, 'incoming_attack', {
      combatId: mission.mission.id,
      defenderStationId: mission.mission.defenderStationId,
      arrivesAt: mission.arrivesAt.toISOString(),
    });
  }
  return getUserCombatReport(params.userId, mission.mission.id);
}

/** Calls an attack off while its fleet is on the way; nobody fights and the ships fly home. */
export async function recallAttack(
  userId: string,
  combatId: string,
  context?: GameExecutionContext
): Promise<CombatReport> {
  const ctx = resolveGameExecutionContext(context);
  const defender = await getDb().transaction(async (tx) => {
    const mission = await findCombatMissionOfAttacker(tx, combatId, userId);
    if (!mission) throw new AppError(ErrorCode.NOT_FOUND, 'Attack not found');
    const returnTripId = await turnFleetBack(
      tx,
      {
        tripId: mission.outboundTripId,
        homeStationId: mission.attackerStationId,
        purpose: 'combat_return',
      },
      ctx
    );
    if (!returnTripId) {
      throw new AppError(ErrorCode.VALIDATION_ERROR, 'The fleet is no longer on its way out');
    }
    await updateCombatMission(tx, mission.id, {
      attackerSurvivors: mission.attackerFleet,
      returnTripId,
      status: 'returning',
    });
    return required(await findStation(tx, mission.defenderStationId), 'defender station');
  });
  // Replaces the warning, which stays on the screen until the player closes it.
  void notify([
    {
      userId: defender.userId,
      kind: 'attack',
      title: `Attack on ${defender.name} called off`,
      body: 'The fleet turned back.',
      tag: `attack:${combatId}`,
      quiet: true,
      target: { view: 'station', id: defender.id },
    },
  ]);
  for (const recipient of new Set([userId, ...(await defenderAudience(defender.userId))])) {
    publishUserEvent(recipient, 'fleet_recalled', {});
  }
  return getUserCombatReport(userId, combatId);
}

/** What the scanner lets the attacker expect from this fleet; changes nothing. */
export async function getAttackForecast(params: {
  userId: string;
  stationId: string;
  targetStationId: string;
  fleet: Record<string, number>;
  bombTarget?: BombTarget;
}): Promise<AttackForecast> {
  const { groups } = parseAttackFleet(params.fleet);
  const bombTarget = checkBombTarget(params.fleet, params.bombTarget);
  const db = getDb();
  const attacker = await findOwnedStation(db, params.stationId, params.userId);
  if (!attacker) throw new AppError(ErrorCode.NOT_FOUND, 'Station not found');
  const defender = await findActiveStation(db, params.targetStationId);
  if (!defender || defender.userId === params.userId) {
    throw new AppError(ErrorCode.VALIDATION_ERROR, 'Invalid attack target');
  }
  if (await areAllied(db, params.userId, defender.userId)) {
    throw new AppError(ErrorCode.VALIDATION_ERROR, 'Cannot attack a member of your alliance');
  }
  const coverages = await getUserScannerCoverages(params.userId, db);
  if (!isPointVisible(coverages, defender)) {
    // Outside the scanner only the user's own last combat report tells anything about the target.
    const [scouting, research] = await Promise.all([
      findLatestScouting(db, params.userId, defender.id),
      getStationResearchModifiers(db, attacker.id),
    ]);
    if (!scouting) throw new AppError(ErrorCode.NOT_FOUND, 'Target station not found');
    return forecastFromScouting(
      groups.map(([key, amount]) => ({ key, amount, spacecraft: requireSpacecraft(key) })),
      scouting,
      research
    );
  }
  const [profiles, integrities, research, defenderResearch, warehouseLevel, resources] =
    await Promise.all([
      getStationVisualProfiles([defender.id]),
      getStationIntegrities(db, [defender.id]),
      getStationResearchModifiers(db, attacker.id),
      getStationResearchModifiers(db, defender.id),
      findBuildingLevel(db, defender.id, 'warehouse'),
      listStationResources(db, defender.id),
    ]);
  const profile = required(profiles.get(defender.id), 'target profile');
  const { survivingBombers, ...forecast } = forecastAttack(
    groups.map(([key, amount]) => ({ key, amount, spacecraft: requireSpacecraft(key) })),
    profile,
    research,
    {
      resources,
      protectedAmount: calculateProtectedStorage(warehouseLevel ?? 0, defenderResearch.storage),
    }
  );
  const bombers = { min: survivingBombers, max: countBombers(params.fleet) };
  return {
    ...forecast,
    siege:
      survivingBombers > 0 && bombTarget
        ? forecastSiege(
            bombers,
            bombTarget,
            profile,
            research.siegeDamage,
            required(integrities.get(defender.id), 'target integrity').coreProtected
          )
        : null,
  };
}

/**
 * The rows as reports, each seen from the viewer's side or, for an alliance report, from the side
 * of the member who fought (attacker first; allies never fight each other).
 */
export async function toReports(
  db: QueryDb,
  rows: CombatMissionListRow[],
  userId: string,
  memberIds: string[]
): Promise<CombatReport[]> {
  const members = new Set(memberIds);
  const sideOf = (row: CombatMissionListRow) =>
    row.mission.userId === userId || row.defenderUserId === userId
      ? userId
      : members.has(row.mission.userId)
        ? row.mission.userId
        : row.defenderUserId;
  const sides = [...new Set(rows.map(sideOf))];
  const [tags, modifiers] = await Promise.all([
    getAllianceTags(
      db,
      rows.flatMap((row) => [row.mission.userId, row.defenderUserId])
    ),
    Promise.all(sides.map((side) => getResearchModifiers(side, db))),
  ]);
  const signature = new Map(
    sides.map((side, i) => [side, modifiers[i]?.signatureAnalysis === true])
  );
  return rows.map((row) => {
    const side = sideOf(row);
    return toReport(row, side, signature.get(side) === true, tags);
  });
}

/**
 * Newest first, one page at a time; incoming attacks are always on the first page. Includes the
 * alliance's reports from the viewer's membership on; leaving or a kick hides them at once.
 */
export async function getUserCombatReports(
  userId: string,
  { since, limit = 100, offset = 0 }: { since?: Date; limit?: number; offset?: number } = {}
): Promise<CombatReport[]> {
  const db = getDb();
  const scope = await getSharingScope(db, userId);
  const shared = scope && { userIds: scope.memberIds, since: scope.since };
  const rows = await listCombatMissionsByUser(db, userId, { since, limit, offset, shared });
  return toReports(db, rows, userId, scope?.memberIds ?? []);
}

/** One report the user or their alliance flew or defended against; 404 for anyone else. */
export async function getUserCombatReport(userId: string, id: string): Promise<CombatReport> {
  const db = getDb();
  const scope = await getSharingScope(db, userId);
  const shared = scope && { userIds: scope.memberIds, since: scope.since };
  const rows = await listCombatMissionsByUser(db, userId, { id, limit: 1, offset: 0, shared });
  if (rows.length === 0) throw new AppError(ErrorCode.NOT_FOUND, 'Combat report not found');
  const [report] = await toReports(db, rows, userId, scope?.memberIds ?? []);
  return required(report, 'report');
}

/** Attacking groups with their station fleet rows, slowest first. */
async function attackerGroups(tx: Tx, stationId: string, fleet: Record<string, number>) {
  const keys = Object.keys(fleet);
  const rows = keys.length === 0 ? [] : await listStationSpacecraftIdsByKeys(tx, stationId, keys);
  return rows
    .map((row) => ({
      rowId: row.id,
      key: row.spacecraftKey,
      amount: fleet[row.spacecraftKey] ?? 0,
      spacecraft: requireSpacecraft(row.spacecraftKey),
    }))
    .filter((group) => group.amount > 0)
    .sort((a, b) => a.spacecraft.speed - b.spacecraft.speed || a.key.localeCompare(b.key));
}

type AttackerGroup = Awaited<ReturnType<typeof attackerGroups>>[number];

const PAYBACK_WINDOW_MS = 24 * 60 * 60 * 1_000;

interface CombatOutcome {
  attackerSurvivors: Record<string, number>;
  attackerLosses: number;
  defenderLosses: number;
  winner: 'attacker' | 'defender' | null;
  loot: Record<string, number>;
  integrityDamage: number;
  defenderIntegrity: number | null;
  stationDestroyed: boolean;
  bombTarget: BombTarget | null;
  coreProtected: boolean | null;
  levelsLost: LostLevels | null;
  leftoverDamage: number | null;
  bombersShotDown: number;
  scouting: CombatScouting | null;
  attackerShipAttack: Record<string, number> | null;
  defenderShipLosses: Record<string, number> | null;
}

/** Plunders the defender, see `lootFromStock`; rows lock in key order to prevent deadlocks. */
async function plunderStation(
  tx: Tx,
  defenderStationId: string,
  cargoCapacity: number,
  storage: number
): Promise<Record<string, number>> {
  const protectedAmount = calculateProtectedStorage(
    (await findBuildingLevel(tx, defenderStationId, 'warehouse')) ?? 0,
    storage
  );
  const resources = await listStationResourcesInKeyOrderForUpdate(tx, defenderStationId);
  const loot = lootFromStock(resources, protectedAmount, cargoCapacity);
  for (const { resourceKey } of resources) {
    const amount = loot[resourceKey];
    if (amount) await deductStationResource(tx, defenderStationId, resourceKey, amount);
  }
  return loot;
}

/**
 * Bombers that came through take levels off the building or the defense they aimed at. Only an
 * unprotected Core can fall completely, and the station with it.
 */
async function damageStation(
  tx: Tx,
  defenderStation: NonNullable<Awaited<ReturnType<typeof findStationForUpdate>>>,
  wave: { survivingBombers: number; damageFactor: number; target: BombTarget },
  at: Date,
  context: GameExecutionContext
) {
  const { survivingBombers, damageFactor, target } = wave;
  const none = { overflow: {}, dropped: [] };
  if (survivingBombers === 0) {
    const integrities = await getStationIntegrities(tx, [defenderStation.id]);
    const { integrity: defenderIntegrity } = required(
      integrities.get(defenderStation.id),
      'integrity'
    );
    return { integrityDamage: 0, defenderIntegrity, hit: null, remains: null, ...none };
  }
  const hit = await damageStationTarget(
    tx,
    defenderStation,
    target,
    siegeDamage(survivingBombers, damageFactor),
    at
  );
  const result = {
    integrityDamage: hit.integrityBefore - hit.integrityAfter,
    defenderIntegrity: hit.integrityAfter,
    hit,
  };
  if (hit.destroyed) {
    return { ...result, remains: await destroyStation(tx, defenderStation, context), ...none };
  }
  const settled = await settleLostLevels(tx, defenderStation, hit.lost, at);
  return { ...result, remains: null, ...settled };
}

function combatEvents(
  mission: CombatMissionRow,
  defenderUserId: string,
  at: Date,
  outcome: CombatOutcome,
  debris: { id: string; resources: ResourceMap } | null,
  allied: boolean,
  payback: boolean
): PlaytestCompletionEvent[] {
  const base = {
    occurredAt: at,
    userId: mission.userId,
    stationId: mission.attackerStationId,
    missionId: mission.id,
  };
  const { attackerLosses, defenderLosses } = outcome;
  const events: PlaytestCompletionEvent[] = [
    {
      ...base,
      type: 'combat_resolved',
      eventId: completionEventId('combat_resolved', mission.id),
      defenderStationId: mission.defenderStationId,
      defenderUserId,
      winner: outcome.winner ?? (allied ? 'allied' : 'none'),
      attackerAmount: mission.attackerAmount,
      attackerLosses,
      defenderLosses,
      integrityDamage: outcome.integrityDamage,
      defenderIntegrity: outcome.defenderIntegrity,
      payback,
      stationDestroyed: outcome.stationDestroyed,
      bombTarget: outcome.bombTarget,
      levelsLost: outcome.levelsLost,
      bombersShotDown: outcome.bombersShotDown,
      leftoverDamage: outcome.leftoverDamage ?? 0,
      targetVisibilityVerified: true,
    },
  ];
  if (Object.keys(outcome.loot).length > 0) {
    events.push({
      ...base,
      type: 'loot_acquired',
      eventId: completionEventId('loot_acquired', mission.id),
      resources: outcome.loot,
    });
  }
  if (attackerLosses + defenderLosses > 0) {
    events.push({
      ...base,
      type: 'fleet_losses',
      eventId: completionEventId('fleet_losses', mission.id),
      attackerLosses,
      defenderLosses,
    });
  }
  if (debris) {
    events.push({
      ...base,
      type: 'debris_created',
      eventId: completionEventId('debris_created', mission.id),
      debrisId: debris.id,
      resources: debris.resources,
    });
  }
  return events;
}

/** Survivors fly home together at the speed of the slowest surviving group, carrying the loot. */
async function sendSurvivorsHome(
  tx: Tx,
  mission: CombatMissionRow,
  defenderStation: { x: number; y: number },
  slowest: AttackerGroup,
  outcome: CombatOutcome,
  departedAt: Date,
  warp: boolean,
  context: GameExecutionContext
): Promise<string> {
  const attackerStation = await findStation(tx, mission.attackerStationId);
  if (!attackerStation) throw new Error('Combat station no longer exists');
  const baseArrivesAt = calcArrivesAt(
    departedAt,
    calcDistance(defenderStation, attackerStation),
    slowest.spacecraft.speed
  );
  const arrivesAt = await applyTravelSpeed(
    tx,
    mission.attackerStationId,
    baseArrivesAt,
    departedAt,
    warp
  );
  return insertTrip(tx, {
    id: context.nextId('trip'),
    stationSpacecraftId: slowest.rowId,
    groupSize: Object.values(outcome.attackerSurvivors).reduce((sum, amount) => sum + amount, 0),
    fromType: 'station',
    fromId: mission.defenderStationId,
    fromX: defenderStation.x,
    fromY: defenderStation.y,
    toType: 'station',
    toId: mission.attackerStationId,
    toX: attackerStation.x,
    toY: attackerStation.y,
    departedAt,
    arrivesAt,
    purpose: 'combat_return',
    warp,
    cargoManifest: outcome.loot,
    createdAt: departedAt,
  });
}

async function resolveOutboundCombat(
  tx: Tx,
  trip: Trip,
  context: GameExecutionContext
): Promise<PlaytestCompletionEvent[]> {
  const mission = await findTravelingCombatMissionForUpdate(tx, trip.id);
  if (!mission) return [];

  // The station lock serializes simultaneous waves, so levels and destruction apply once.
  const defenderStation = await findStationForUpdate(tx, mission.defenderStationId);
  if (!defenderStation) throw new Error('Combat station no longer exists');

  const groups = await attackerGroups(tx, mission.attackerStationId, mission.attackerFleet);
  const survivors = new Map(groups.map((group) => [group.key, group.amount]));
  const destroyed = new Map<string, number>();
  const addDestroyed = (key: string, amount: number) =>
    destroyed.set(key, (destroyed.get(key) ?? 0) + amount);
  const outcome: CombatOutcome = {
    attackerSurvivors: {},
    attackerLosses: 0,
    defenderLosses: 0,
    winner: null,
    loot: {},
    integrityDamage: 0,
    defenderIntegrity: null,
    stationDestroyed: false,
    // An attack launched before targets existed hits the default one.
    bombTarget:
      countBombers(mission.attackerFleet) > 0 ? (mission.bombTarget ?? DEFAULT_BOMB_TARGET) : null,
    coreProtected: null,
    levelsLost: null,
    leftoverDamage: null,
    bombersShotDown: 0,
    scouting: null,
    attackerShipAttack: null,
    defenderShipLosses: null,
  };
  let debrisResources: ResourceMap = {};
  const dropped: PlaytestCompletionEvent[] = [];

  // A wave that arrives at a destroyed station, or at an ally after a join in flight, turns around.
  const allied = await areAllied(tx, mission.userId, defenderStation.userId);
  if (!defenderStation.destroyedAt && !allied) {
    const [attackerResearch, defenderResearch] = await Promise.all([
      getStationResearchModifiers(tx, mission.attackerStationId),
      getStationResearchModifiers(tx, mission.defenderStationId),
    ]);
    const defenderRows = await listStationSpacecraftsForUpdate(tx, mission.defenderStationId);
    const garrisons = await loadGarrisonDefense(tx, defenderStation);
    const defenderFleets = [...defenderRows, ...garrisons.fleets];
    const stationDefense = await getStationDefenseScore(tx, mission.defenderStationId);
    const battle = resolveBattle(
      groups,
      defenderFleets,
      stationDefense,
      attackerResearch,
      defenderResearch
    );
    outcome.winner = battle.winner;
    outcome.attackerShipAttack = roundedPower(battle.attackByShip);
    // Stored for both sides; the report shows it to the attacker only if a ship flew home.
    outcome.scouting = {
      stationDefense: Math.round(stationDefense * defenderResearch.stationDefense),
      dockedShips: defenderFleets.reduce<Record<string, number>>((docked, row) => {
        const amount = row.amount - row.lockedAmount;
        if (amount > 0) docked[row.spacecraftKey] = (docked[row.spacecraftKey] ?? 0) + amount;
        return docked;
      }, {}),
      shipDefense: roundedPower(battle.defenseByShip),
    };
    const defenderShipLosses: Record<string, number> = {};
    outcome.defenderShipLosses = defenderShipLosses;
    const loseShips = async (group: AttackerGroup, losses: number) => {
      if (losses === 0) return;
      outcome.attackerLosses += losses;
      survivors.set(group.key, (survivors.get(group.key) ?? 0) - losses);
      addDestroyed(group.key, losses);
      await removeLockedSpacecraft(tx, group.rowId, losses);
    };
    for (const group of groups) await loseShips(group, battle.attackerLosses.get(group.key) ?? 0);
    for (const [rowId, losses] of battle.defenderLosses) {
      const row = required(
        defenderFleets.find((candidate) => candidate.id === rowId),
        'defender fleet'
      );
      outcome.defenderLosses += losses;
      defenderShipLosses[row.spacecraftKey] = (defenderShipLosses[row.spacecraftKey] ?? 0) + losses;
      addDestroyed(row.spacecraftKey, losses);
      if (defenderRows.some((own) => own.id === rowId)) await removeSpacecraft(tx, rowId, losses);
    }
    await garrisons.applyLosses(battle.defenderLosses);

    if (outcome.winner === 'attacker') {
      const bombers = countBombers(Object.fromEntries(survivors));
      if (bombers > 0 && defenderResearch.pointDefense > 0) {
        const defense = highestDefenseLevel(await listBuildingLevels(tx, defenderStation.id));
        outcome.bombersShotDown = pointDefenseKills(
          bombers,
          defenderResearch.pointDefense,
          defense
        );
        let left = outcome.bombersShotDown;
        for (const group of groups.filter((g) => g.spacecraft.role === 'bomber')) {
          const losses = Math.min(left, survivors.get(group.key) ?? 0);
          await loseShips(group, losses);
          left -= losses;
        }
      }
      // Whole units only: Cargo Compression makes the capacity fractional, resources are bigint.
      const cargoCapacity = Math.floor(
        groups.reduce(
          (sum, group) =>
            sum + (survivors.get(group.key) ?? 0) * group.spacecraft.cargo * attackerResearch.cargo,
          0
        )
      );
      outcome.loot = await plunderStation(
        tx,
        mission.defenderStationId,
        cargoCapacity,
        defenderResearch.storage
      );
    }

    const damage = await damageStation(
      tx,
      defenderStation,
      {
        survivingBombers:
          outcome.winner === 'attacker' ? countBombers(Object.fromEntries(survivors)) : 0,
        damageFactor: attackerResearch.siegeDamage * defenderResearch.siegeDamageTaken,
        target: outcome.bombTarget ?? DEFAULT_BOMB_TARGET,
      },
      trip.arrivesAt,
      context
    );
    outcome.integrityDamage = damage.integrityDamage;
    outcome.defenderIntegrity = damage.defenderIntegrity;
    outcome.stationDestroyed = damage.remains !== null;
    if (damage.hit) {
      outcome.coreProtected = damage.hit.coreProtected;
      outcome.levelsLost = damage.hit.lost;
      outcome.leftoverDamage = Math.ceil(damage.hit.leftover);
    }
    // Loot and damage first: the debris field also takes what the smaller Warehouse spilled.
    debrisResources = damage.remains?.resources ?? damage.overflow;
    for (const [key, amount] of damage.remains?.dockedShips ?? []) addDestroyed(key, amount);
    dropped.push(...damage.dropped);
  }

  const debris = await createDebrisFromLosses(
    tx,
    defenderStation,
    destroyed,
    context,
    debrisResources
  );
  outcome.attackerSurvivors = Object.fromEntries(survivors);
  const events = combatEvents(
    mission,
    defenderStation.userId,
    trip.arrivesAt,
    outcome,
    debris,
    allied,
    outcome.winner === 'attacker' &&
      (await hasAttackedSince(
        tx,
        defenderStation.userId,
        mission.userId,
        new Date(trip.arrivesAt.getTime() - PAYBACK_WINDOW_MS)
      ))
  );

  events.push(...dropped);

  const slowest = groups.find((group) => (survivors.get(group.key) ?? 0) > 0);
  if (!slowest) {
    await updateCombatMission(tx, mission.id, {
      ...outcome,
      status: 'resolved',
      resolvedAt: trip.arrivesAt,
    });
    return events;
  }
  const returnTripId = await sendSurvivorsHome(
    tx,
    mission,
    defenderStation,
    slowest,
    outcome,
    trip.arrivesAt,
    // known-limit: the prepaid way back is not refunded when ships die; lift if players feel cheated.
    trip.warp,
    context
  );
  await updateCombatMission(tx, mission.id, { ...outcome, returnTripId, status: 'returning' });
  return events;
}

async function resolveCombatReturn(tx: Tx, trip: Trip): Promise<PlaytestCompletionEvent[]> {
  const mission = await findReturningCombatMissionForUpdate(tx, trip.id);
  if (!mission) return [];
  const requested = { ...trip.cargoManifest };
  const credited = await creditStationResources(tx, mission.attackerStationId, requested);
  const discarded = discardedResources(requested, credited);
  await updateTripCargo(tx, trip.id, credited, discarded);
  for (const group of await attackerGroups(
    tx,
    mission.attackerStationId,
    mission.attackerSurvivors ?? {}
  )) {
    await releaseSpacecraft(tx, group.rowId, group.amount);
  }
  await updateCombatMission(tx, mission.id, { status: 'resolved', resolvedAt: trip.arrivesAt });
  // Recalled or turned away before a battle: there is no loot to report.
  if (mission.winner === null) return [];
  return [
    {
      type: 'loot_delivered',
      eventId: completionEventId('loot_delivered', mission.id),
      occurredAt: trip.arrivesAt,
      userId: mission.userId,
      stationId: mission.attackerStationId,
      missionId: mission.id,
      requested,
      credited,
      discarded,
    },
  ];
}

export async function handleCombatTripArrival(
  tx: Tx,
  trip: Trip,
  context: GameExecutionContext
): Promise<PlaytestCompletionEvent[]> {
  if (trip.purpose === 'combat') return resolveOutboundCombat(tx, trip, context);
  if (trip.purpose === 'combat_return') return resolveCombatReturn(tx, trip);
  return [];
}
