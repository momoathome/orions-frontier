import {
  AppError,
  entriesOf,
  ErrorCode,
  required,
  type Contract,
  type ContractBoard,
  type ContractTarget,
} from '@orions-frontier/shared';
import { CONTRACTS } from '@orions-frontier/game-config';
import { getDb, type QueryDb } from '../../lib/db/index.js';
import {
  createRealtimeExecutionContext,
  type GameExecutionContext,
} from '../../lib/game-execution-context.js';
import { publishUserEvent } from '../../lib/realtime.js';
import { addDays } from '../../lib/utc-day.js';
import {
  findContract,
  insertContracts,
  listContracts,
  markContractAccepted,
  markContractCollected,
  markContractReturned,
  type ContractRow,
} from '../achievements/index.js';
import { findUserById, findUserForUpdate } from '../auth/index.js';
import { recordContractCollected } from '../logbook/index.js';
import { hasFinishedChapter } from '../onboarding/index.js';
import { listUserResearch, lockUserResearch } from '../research/index.js';
import {
  addRewardSpacecraft,
  creditStationResources,
  findOwnedStationForUpdate,
  findStationForUpdate,
  listActiveStationsByUser,
  listBuildingLevelsByStations,
  listStationResources,
} from '../station/index.js';
import { overlaps, stationOf, targetKey } from './candidates.js';
import { contractDay, loadContractPlayer } from './load.js';
import { drawOffers } from './offers.js';

const HOUR_MS = 60 * 60 * 1_000;
const COLLECT_MS = CONTRACTS.COLLECT_HOURS * HOUR_MS;
/** An expired contract stays on the board this long, so the player learns what became of it. */
const SHOW_EXPIRED_MS = 24 * HOUR_MS;

const rejected = (message: string, reason: string) =>
  new AppError(ErrorCode.VALIDATION_ERROR, message, { reason });

/** When the Relay opens at the latest; null if it is open. */
async function opensAt(userId: string, now: Date): Promise<Date | null> {
  const user = await findUserById(userId);
  if (!user) throw new AppError(ErrorCode.NOT_FOUND, 'User not found');
  const at = new Date(user.createdAt.getTime() + CONTRACTS.OPENS.HOURS * HOUR_MS);
  return at <= now || (await hasFinishedChapter(userId, CONTRACTS.OPENS.CHAPTER)) ? null : at;
}

/** Units, levels or ships. */
export function amountNeeded(target: ContractTarget): number {
  switch (target.kind) {
    case 'mining':
    case 'shipyard':
      return target.amount;
    case 'research':
      return target.toLevel - target.fromLevel;
    case 'building':
    case 'defense':
      return target.upgrades.reduce((sum, { fromLevel }) => sum + target.toLevel - fromLevel, 0);
  }
}

/** Levels of an upgrade or research contract that are already there; zero for everything else. */
async function levelsReached(db: QueryDb, userId: string, target: ContractTarget) {
  const reached = (level: number, from: number, to: number) =>
    Math.max(0, Math.min(level, to) - from);
  if (target.kind === 'research') {
    const rows = await listUserResearch(db, userId);
    const level = rows.find((row) => row.technologyKey === target.key)?.level ?? 0;
    return reached(level, target.fromLevel, target.toLevel);
  }
  if (target.kind !== 'building' && target.kind !== 'defense') return 0;
  const rows = await listBuildingLevelsByStations(db, [target.stationId]);
  return target.upgrades.reduce((sum, { key, fromLevel }) => {
    const level = rows.find((row) => row.buildingKey === key)?.level ?? 0;
    return sum + reached(level, fromLevel, target.toLevel);
  }, 0);
}

/**
 * known-limit: after a downtime a contract can show as expired until the tick has settled the work
 * that was due before its deadline; show it as being checked if downtimes get long.
 */
function stateOf(row: ContractRow, now: Date, stationIds: ReadonlySet<string>): Contract['state'] {
  if (row.collectedAt) return 'collected';
  if (row.returnedAt) return 'returned';
  const endsAt = row.endsAt?.getTime() ?? 0;
  if (row.completedAt) return now.getTime() <= endsAt + COLLECT_MS ? 'fulfilled' : 'expired';
  const stationId = stationOf(row.target);
  if (stationId && !stationIds.has(stationId)) return 'lost';
  if (!row.acceptedAt) return 'offered';
  return now.getTime() <= endsAt ? 'running' : 'expired';
}

interface BoardEntry {
  row: ContractRow;
  state: Contract['state'];
  today: boolean;
}

const placesUsed = (entries: readonly BoardEntry[]) =>
  entries.filter(({ row, state, today }) => today && row.acceptedAt && state !== 'lost').length;

/** Why `entry` cannot be accepted next to the others; `levels` are the ones already there. */
function blockerOf(
  { row }: BoardEntry,
  entries: readonly BoardEntry[],
  levels: number
): Contract['blocker'] {
  if (levels >= row.needed) return 'already_done';
  if (entries.some((e) => e.state === 'running' && overlaps(e.row.target, row.target))) {
    return 'same_target';
  }
  return placesUsed(entries) >= CONTRACTS.ACCEPTED_PER_DAY ? 'daily_limit' : null;
}

async function loadEntries(db: QueryDb, userId: string, now: Date) {
  const day = contractDay(now);
  const rows = await listContracts(db, userId, day, new Date(now.getTime() - COLLECT_MS));
  const stations = await listActiveStationsByUser(db, userId);
  const ids = new Set(stations.map(({ id }) => id));
  const entries = rows.map((row): BoardEntry => ({
    row,
    state: stateOf(row, now, ids),
    today: row.contractDay === day,
  }));
  return { entries, stationNames: new Map(stations.map(({ id, name }) => [id, name])) };
}

/** Draws the offers of the day once; from then on they stay as they are. */
async function ensureOffers(userId: string, context: GameExecutionContext): Promise<void> {
  const db = getDb();
  const day = contractDay(context.now);
  const ended = new Date(context.now.getTime() - COLLECT_MS);
  const known = await listContracts(db, userId, addDays(day, -1), ended);
  if (known.some((row) => row.contractDay === day)) return;
  const loaded = await loadContractPlayer(userId, context);
  if (!loaded) return;
  // What still runs is not offered again either, unless nothing else fits.
  const before = new Set(known.map(({ target }) => targetKey(target)));
  const offers = drawOffers(loaded.player, userId, day, before);
  await db.transaction(async (tx) => {
    // Two requests can see a different player; the first one decides for the day.
    await findUserForUpdate(tx, userId);
    const drawn = await listContracts(tx, userId, day, context.now);
    if (drawn.some((row) => row.contractDay === day)) return;
    await insertContracts(
      tx,
      offers.map(({ target, effort, hours, value, reward }, position) => ({
        userId,
        contractDay: day,
        position,
        target,
        reward,
        effort,
        value: Math.round(value),
        hours,
        needed: amountNeeded(target),
      }))
    );
  });
}

export async function getContractBoard(
  userId: string,
  context: GameExecutionContext = createRealtimeExecutionContext()
): Promise<ContractBoard> {
  const { now } = context;
  const day = contractDay(now);
  const board = {
    nextOffersAt: new Date(
      Date.parse(addDays(day, 1)) + CONTRACTS.DAY_STARTS_AT * HOUR_MS
    ).toISOString(),
    limit: CONTRACTS.ACCEPTED_PER_DAY,
  };
  const locked = await opensAt(userId, now);
  if (locked) {
    return { ...board, unlocked: false, opensAt: locked.toISOString(), accepted: 0, contracts: [] };
  }
  await ensureOffers(userId, context);

  const db = getDb();
  const { entries, stationNames } = await loadEntries(db, userId, now);
  const shown = entries.filter(
    ({ row, state, today }) =>
      today ||
      state === 'running' ||
      state === 'fulfilled' ||
      (state === 'expired' &&
        !row.completedAt &&
        now.getTime() - (row.endsAt?.getTime() ?? 0) <= SHOW_EXPIRED_MS)
  );
  const contracts = await Promise.all(
    shown.map(async (entry): Promise<Contract> => {
      const { row, state, today } = entry;
      const levels = state === 'offered' ? await levelsReached(db, userId, row.target) : 0;
      return {
        id: row.id,
        today,
        state,
        blocker: state === 'offered' ? blockerOf(entry, entries, levels) : null,
        target: row.target,
        station: stationNames.get(stationOf(row.target) ?? '') ?? null,
        hours: row.hours,
        reward: row.reward,
        progress: { current: Math.max(row.progress, levels), target: row.needed },
        endsAt: row.endsAt?.toISOString() ?? null,
        collectUntil: row.endsAt ? new Date(row.endsAt.getTime() + COLLECT_MS).toISOString() : null,
      };
    })
  );
  return {
    ...board,
    unlocked: true,
    opensAt: null,
    accepted: placesUsed(entries),
    contracts: contracts.sort((a, b) => Number(b.today) - Number(a.today)),
  };
}

async function ownContract(userId: string, id: string): Promise<ContractRow> {
  const row = await findContract(getDb(), userId, id);
  if (!row) throw new AppError(ErrorCode.NOT_FOUND, 'Contract not found');
  return row;
}

const BLOCKED: Record<NonNullable<Contract['blocker']>, string> = {
  daily_limit: 'No more contracts can be accepted today',
  same_target: 'A running contract asks for the same',
  already_done: 'This is already done',
};

export async function acceptContract(
  userId: string,
  id: string,
  context: GameExecutionContext = createRealtimeExecutionContext()
): Promise<ContractBoard> {
  const { now } = context;
  const { target } = await ownContract(userId, id);
  await getDb().transaction(async (tx) => {
    // Lock order as everywhere: research, user, station. The user row keeps two accepts apart; the
    // others keep a level from being settled between counting the levels and accepting.
    if (target.kind === 'research') await lockUserResearch(tx, userId);
    await findUserForUpdate(tx, userId);
    const stationId = stationOf(target);
    if (stationId) await findStationForUpdate(tx, stationId);

    const { entries } = await loadEntries(tx, userId, now);
    const entry = entries.find(({ row }) => row.id === id);
    if (entry?.state !== 'offered' || !entry.today) {
      throw rejected('This offer is no longer open', 'not_open');
    }
    const progress = await levelsReached(tx, userId, target);
    const blocker = blockerOf(entry, entries, progress);
    if (blocker) throw rejected(BLOCKED[blocker], blocker);
    const endsAt = new Date(now.getTime() + entry.row.hours * HOUR_MS);
    if (!(await markContractAccepted(tx, id, { acceptedAt: now, endsAt, progress }))) {
      throw rejected('This offer is no longer open', 'not_open');
    }
  });
  return getContractBoard(userId, context);
}

/** Ends a running contract without a reward; its place for the day stays used. */
export async function returnContract(
  userId: string,
  id: string,
  context: GameExecutionContext = createRealtimeExecutionContext()
): Promise<ContractBoard> {
  await ownContract(userId, id);
  if (!(await markContractReturned(getDb(), id, context.now))) {
    throw rejected('This contract is not running', 'not_running');
  }
  return getContractBoard(userId, context);
}

/** Pays the reward once, in full or not at all. */
export async function collectContract(
  userId: string,
  id: string,
  stationId: string,
  context: GameExecutionContext = createRealtimeExecutionContext()
): Promise<ContractBoard> {
  const { now } = context;
  const { reward, completedAt, collectedAt, endsAt } = await ownContract(userId, id);
  if (collectedAt) throw rejected('Already collected', 'already_collected');
  if (!completedAt) throw rejected('This contract is not fulfilled', 'not_fulfilled');
  if (now.getTime() > required(endsAt, 'deadline').getTime() + COLLECT_MS) {
    throw rejected('The time to collect is over', 'too_late');
  }

  await getDb().transaction(async (tx) => {
    // Station first and the contract last, as in every settlement.
    const station = await findOwnedStationForUpdate(tx, stationId, userId);
    if (!station || station.destroyedAt) {
      throw new AppError(ErrorCode.NOT_FOUND, 'Station not found');
    }
    const credited = await creditStationResources(tx, stationId, reward.resources);
    if (entriesOf(reward.resources).some(([key, amount]) => credited[key] !== amount)) {
      throw rejected('Not enough storage for the reward', 'storage_full');
    }
    const craft = reward.spacecraft;
    if (craft) await addRewardSpacecraft(tx, stationId, craft.key, craft.amount, context);
    if (!(await markContractCollected(tx, id, now))) {
      throw rejected('Already collected', 'already_collected');
    }
    await recordContractCollected(tx, {
      contractId: id,
      userId,
      stationId,
      data: {
        resources: reward.resources,
        ships: craft ? [{ spacecraftKey: craft.key, amount: craft.amount }] : [],
      },
      occurredAt: now,
    });
  });

  const rows = await listStationResources(getDb(), stationId);
  publishUserEvent(userId, 'resources_updated', {
    stationId,
    resources: Object.fromEntries(rows.map((row) => [row.resourceKey, row.amount])),
  });
  return getContractBoard(userId, context);
}
