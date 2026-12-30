import {
  attackTraits,
  defenseTraits,
  gameFeatures,
  required,
  resourceKeys,
  signupBands,
  type AdminBalancing,
  type AdminPeriod,
  type AdminPlayerTrait,
  type BalancingFigures,
  type BalancingGroup,
  type SignupBand,
  type UserRole,
} from '@orions-frontier/shared';
import { getDb, type QueryDb } from '../../lib/db/index.js';
import { gameNow } from '../../lib/game-execution-context.js';
import { addDays, utcDay } from '../../lib/utc-day.js';
import { getAllianceMemberships } from '../alliance/index.js';
import { findFirstCountedDay, listActiveDaysOfUsers, listOpenAccounts } from '../auth/index.js';
import {
  listLatestAttackDays,
  sumBattlesByAttacker,
  sumBattlesByDefender,
} from '../combat/index.js';
import { listDeparturesByUser, sumMinedByUser } from '../fleet/index.js';
import { listExpeditionUsers } from '../missions/index.js';
import { listInfluence } from '../ranking/index.js';
import { sumResearchLevels } from '../research/index.js';
import { listStationStorages, type StationStorage } from '../station/index.js';
import { cached } from './cache.js';
import { spreadOf } from './spread.js';
import { recordOf } from './universe.js';

const DAY_MS = 24 * 60 * 60 * 1_000;
const FULL_SHARE = 0.95;
/** Days after a battle in which a player can come back. */
const RETURN_DAYS = 7;
/** Older activity is pruned, so nobody can tell any more whether a player came back. */
const JUDGED_DAYS = 90;
/** The last day since signup of each band. */
const BAND_END: Record<SignupBand, number> = {
  '0_1': 1,
  '2_3': 3,
  '4_7': 7,
  '8_14': 14,
  '15_30': 30,
  '31_up': Infinity,
};

type Role = 'player' | 'bot';
/** The admin plays too and counts as a player. */
const countsAs = (role: Role, account: { role: UserRole }) =>
  (account.role === 'bot') === (role === 'bot');

/** The accounts behind each row, so that a row opens exactly the players it counts. */
class Members {
  private readonly sets = new Map<AdminPlayerTrait, ReadonlySet<string>>();
  /** Remembers whom a trait applies to and returns how many they are. */
  add(trait: AdminPlayerTrait, userIds: string[]): number {
    this.sets.set(trait, new Set(userIds));
    return userIds.length;
  }
  of(trait: AdminPlayerTrait): ReadonlySet<string> {
    return required(this.sets.get(trait), `members of ${trait}`);
  }
}

/** What both groups are computed from, all accounts together. */
async function loadBasis(db: QueryDb, days: AdminPeriod, now: Date) {
  const today = utcDay(now);
  const from = addDays(today, 1 - days);
  const since = new Date(from);
  const [
    accounts,
    storages,
    mined,
    influences,
    research,
    attacks,
    defenses,
    departures,
    expeditions,
  ] = await Promise.all([
    listOpenAccounts(db, { from, to: today, now }),
    listStationStorages(db),
    sumMinedByUser(db, since, now),
    listInfluence(db),
    sumResearchLevels(db),
    sumBattlesByAttacker(db, from, today),
    sumBattlesByDefender(db, from, today),
    listDeparturesByUser(db, since, now),
    listExpeditionUsers(db, since, now),
  ]);
  const memberships = await getAllianceMemberships(
    db,
    accounts.map((account) => account.id)
  );
  const storagesOf = new Map<string, StationStorage[]>();
  for (const storage of storages) {
    storagesOf.set(storage.userId, [...(storagesOf.get(storage.userId) ?? []), storage]);
  }
  return {
    now,
    today,
    since,
    accounts,
    storagesOf,
    minedOf: new Map(mined.map((row) => [`${row.userId} ${row.resourceKey}`, row.amount])),
    empireOf: new Map(influences.map((row) => [row.userId, row])),
    researchOf: new Map(research.map((row) => [row.userId, row.levels])),
    attacks,
    defenses,
    departuresOf: new Map(departures.map((row) => [row.userId, row])),
    expeditions: new Set(expeditions),
    memberships,
  };
}
type Basis = Awaited<ReturnType<typeof loadBasis>>;
type Account = Basis['accounts'][number];

const sumOf = <T>(items: T[], value: (item: T) => number) =>
  items.reduce((sum, item) => sum + value(item), 0);

/** Stock and fill as of now, mining in the period; only accounts with an active station. */
function economyOf(
  { now, since, storagesOf, minedOf }: Basis,
  accounts: Account[],
  members: Members
): BalancingGroup['economy'] {
  const owners = accounts.flatMap(({ id, createdAt }) => {
    const storages = storagesOf.get(id);
    if (!storages) return [];
    const begin = Math.max(since.getTime(), createdAt.getTime());
    return [{ id, storages, days: Math.max(1, (now.getTime() - begin) / DAY_MS) }];
  });
  return {
    accounts: owners.length,
    resources: recordOf(resourceKeys, (key) => {
      const heldBy = (storages: StationStorage[]) => sumOf(storages, (s) => s.resources[key] ?? 0);
      const isFull = (s: StationStorage) => (s.resources[key] ?? 0) >= FULL_SHARE * s.capacity;
      return {
        held: spreadOf(owners.map(({ storages }) => heldBy(storages))),
        fill: spreadOf(
          owners.map(({ storages }) => heldBy(storages) / sumOf(storages, (s) => s.capacity))
        ),
        minedPerDay: spreadOf(
          owners.map(({ id, days }) => (minedOf.get(`${id} ${key}`) ?? 0) / days)
        ),
        full: members.add(
          `storage_full_${key}`,
          owners.filter(({ storages }) => storages.some(isFull)).map(({ id }) => id)
        ),
      };
    }),
  };
}

function progressOf(
  { today, empireOf, researchOf }: Basis,
  accounts: Account[],
  members: Members
): BalancingGroup['progress'] {
  const bandOf = ({ createdAt }: Account) => {
    const age = (Date.parse(today) - Date.parse(utcDay(createdAt))) / DAY_MS;
    return signupBands.find((band) => age <= BAND_END[band]);
  };
  return recordOf(signupBands, (band) => {
    const ids = accounts.filter((account) => bandOf(account) === band).map(({ id }) => id);
    const median = (value: (id: string) => number) => spreadOf(ids.map(value))?.median ?? null;
    return {
      accounts: members.add(`signup_${band}`, ids),
      influence: spreadOf(ids.map((id) => empireOf.get(id)?.influence.total ?? 0)),
      researchLevels: median((id) => researchOf.get(id) ?? 0),
      stations: median((id) => empireOf.get(id)?.stationCount ?? 0),
    };
  });
}

/** Battles of the period with everybody on this side; the rows open only accounts still open. */
function combatOf(
  { attacks, defenses, accounts }: Basis,
  role: Role,
  members: Members
): BalancingGroup['combat'] {
  const openIds = new Set(accounts.map(({ id }) => id));
  const attacker = attacks.filter((row) => countsAs(role, row));
  const defender = defenses.filter((row) => countsAs(role, row));
  const open = <T extends { userId: string }>(rows: T[], value: (row: T) => number) =>
    rows.filter((row) => value(row) > 0 && openIds.has(row.userId)).map((row) => row.userId);
  const behind = {
    attacked_someone: open(attacker, (row) => row.battles),
    attack_won: open(attacker, (row) => row.won),
    attack_losses: open(attacker, (row) => row.shipsLost),
    station_destroyed: open(attacker, (row) => row.stationsDestroyed),
    was_attacked: open(defender, (row) => row.battles),
    attack_repelled: open(defender, (row) => row.repelled),
    defense_losses: open(defender, (row) => row.shipsLost),
    station_lost: open(defender, (row) => row.stationsLost),
  };
  return {
    attacker: {
      battles: sumOf(attacker, (row) => row.battles),
      won: sumOf(attacker, (row) => row.won),
      shipsSent: sumOf(attacker, (row) => row.shipsSent),
      shipsLost: sumOf(attacker, (row) => row.shipsLost),
      stationsDestroyed: sumOf(attacker, (row) => row.stationsDestroyed),
    },
    defender: {
      battles: sumOf(defender, (row) => row.battles),
      repelled: sumOf(defender, (row) => row.repelled),
      shipsLost: sumOf(defender, (row) => row.shipsLost),
      stationsLost: sumOf(defender, (row) => row.stationsLost),
    },
    accounts: recordOf([...attackTraits, ...defenseTraits], (trait) =>
      members.add(trait, behind[trait])
    ),
  };
}

/** Alliance and colony as of now, the others in the period. */
function featuresOf(
  { departuresOf, expeditions, memberships, empireOf }: Basis,
  accounts: Account[],
  members: Members
): BalancingGroup['features'] {
  const uses = {
    transport: (id: string) => departuresOf.get(id)?.transport ?? false,
    combat: (id: string) => departuresOf.get(id)?.attack ?? false,
    alliance: (id: string) => memberships.has(id),
    colony: (id: string) => (empireOf.get(id)?.stationCount ?? 0) > 1,
    expedition: (id: string) => expeditions.has(id),
    // known-limit: world missions do not store their warp; add a column once this share matters.
    warp: (id: string) => departuresOf.get(id)?.warp ?? false,
  };
  const ids = accounts.map(({ id }) => id);
  return recordOf(gameFeatures, (feature) =>
    members.add(`uses_${feature}`, ids.filter(uses[feature]))
  );
}

function groupOf(basis: Basis, role: Role, members: Members): BalancingGroup {
  const counted = basis.accounts.filter(
    (account) => countsAs(role, account) && (role === 'bot' || account.active)
  );
  return {
    accounts: counted.length,
    economy: economyOf(basis, counted, members),
    progress: progressOf(basis, counted, members),
    combat: combatOf(basis, role, members),
    features: featuresOf(basis, counted, members),
  };
}

/**
 * Whether attacked players were active on one of the seven days after their latest battle. Only
 * battles count whose seven days ended in the period.
 */
async function loadAfterAttack(
  db: QueryDb,
  { days, today, firstCountedDay }: { days: number; today: string; firstCountedDay: string | null },
  members: Members
): Promise<BalancingFigures['afterAttack']> {
  const to = addDays(today, -RETURN_DAYS - 1);
  const from = [
    addDays(today, -RETURN_DAYS - days),
    addDays(today, -JUDGED_DAYS),
    // Without any counted day nobody can be judged.
    firstCountedDay ?? today,
  ].reduce((latest, day) => (day > latest ? day : latest));
  const attacked = await listLatestAttackDays(db, from, to);
  const judged = attacked.filter(({ closed }) => !closed);
  const active = await listActiveDaysOfUsers(
    db,
    judged.map(({ userId }) => userId),
    addDays(from, 1),
    addDays(to, RETURN_DAYS)
  );
  const daysOf = new Map<string, string[]>();
  for (const { userId, day } of active) daysOf.set(userId, [...(daysOf.get(userId) ?? []), day]);
  const cameBack = ({ userId, day }: (typeof judged)[number]) =>
    daysOf.get(userId)?.some((seen) => seen > day && seen <= addDays(day, RETURN_DAYS)) ?? false;
  const idsOf = (rows: typeof judged) => rows.map(({ userId }) => userId);
  members.add('not_back', idsOf(judged.filter((row) => !cameBack(row))));
  return {
    judged: judged.length,
    cameBack: members.add('came_back', idsOf(judged.filter(cameBack))),
    closed: attacked.length - judged.length,
  };
}

export interface Balancing {
  answer: AdminBalancing;
  /** The players behind a row. */
  playersWith: (trait: AdminPlayerTrait) => ReadonlySet<string>;
}

export async function computeBalancing(days: AdminPeriod, now: Date): Promise<Balancing> {
  const db = getDb();
  const members = new Members();
  const firstCountedDay = await findFirstCountedDay(db);
  const [basis, afterAttack] = await Promise.all([
    loadBasis(db, days, now),
    loadAfterAttack(db, { days, today: utcDay(now), firstCountedDay }, members),
  ]);
  return {
    answer: {
      computedAt: now.toISOString(),
      days,
      firstCountedDay,
      players: groupOf(basis, 'player', members),
      // Nobody can open these: the panel has no list of bots.
      bots: groupOf(basis, 'bot', new Members()),
      afterAttack,
    },
    playersWith: (trait) => members.of(trait),
  };
}

/** At most five minutes old, for the page and for the player list behind its rows. */
export const loadBalancing = cached((days: AdminPeriod) => computeBalancing(days, gameNow()));

export const getBalancing = async (days: AdminPeriod): Promise<AdminBalancing> =>
  (await loadBalancing(days)).answer;
