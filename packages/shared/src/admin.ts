import { z } from 'zod';
import { AchievementKeySchema } from './achievements.js';
import { AllianceRoleSchema } from './alliance.js';
import { AsteroidKindSchema } from './asteroid.js';
import { UserRoleSchema, UserStatusSchema } from './auth.js';
import { BuildingKeySchema, QueuedJobKindSchema } from './building.js';
import { DefenseUpgradeKeySchema } from './defense.js';
import { logbookDataSchemas } from './logbook.js';
import { OnboardingMissionKeySchema } from './onboarding.js';
import { ResourceKeySchema } from './resource.js';

// Schemas of the admin panel. None carries `.meta({ id })`: a named schema would become a
// component of the public API docs, also when its route is hidden.

/** Days in UTC as `YYYY-MM-DD`. */
const DaySchema = z.iso.date();

/** A figure split by owner. The admin's own account counts as neither. */
export const PlayersAndBotsSchema = z.object({ players: z.number(), bots: z.number() });
export type PlayersAndBots = z.infer<typeof PlayersAndBotsSchema>;

/** Things several owners can share; the four parts add up to the total. */
export const OwnerShareSchema = z.object({
  total: z.number(),
  playersOnly: z.number(),
  botsOnly: z.number(),
  both: z.number(),
  neither: z.number(),
});
export type OwnerShare = z.infer<typeof OwnerShareSchema>;

export const flightKinds = [
  'mining',
  'transport',
  'attack',
  'support',
  'expedition',
  'colonization',
  'relocation',
] as const;
export const FlightKindSchema = z.enum(flightKinds);
export type FlightKind = z.infer<typeof FlightKindSchema>;

/** Out and back count alike; groups working at their asteroid are no flights. */
export const FlightsByKindSchema = z.record(
  FlightKindSchema,
  z.object({ flights: PlayersAndBotsSchema, ships: PlayersAndBotsSchema })
);
export type FlightsByKind = z.infer<typeof FlightsByKindSchema>;

/**
 * One row of `daily_stats`: sums without names. Add new figures as optional keys, then older rows
 * stay valid without a migration.
 */
export const DailyTotalsSchema = z.object({
  accounts: PlayersAndBotsSchema,
  stations: PlayersAndBotsSchema,
  flights: FlightsByKindSchema,
  resources: z.record(ResourceKeySchema, PlayersAndBotsSchema),
  asteroids: OwnerShareSchema.extend({ unitsLeft: z.number(), unitsAtStart: z.number() }),
  salvage: z.record(AsteroidKindSchema.exclude(['asteroid']), z.number()),
  sectors: OwnerShareSchema,
  /** Taken by a station or a colony ship on its way. */
  slots: z.object({ free: z.number(), taken: PlayersAndBotsSchema }),
  /** Running totals since counting began. */
  minedOut: z.record(AsteroidKindSchema, z.object({ asteroids: z.number(), units: z.number() })),
});
export type DailyTotals = z.infer<typeof DailyTotalsSchema>;

// Overview

export const adminPeriods = [7, 30, 90] as const;
export const AdminPeriodSchema = z.literal(adminPeriods);
export type AdminPeriod = z.infer<typeof AdminPeriodSchema>;

/** `previous` is null when active days were not counted yet for the whole period before. */
const ComparisonSchema = z.object({ value: z.number(), previous: z.number().nullable() });
export type Comparison = z.infer<typeof ComparisonSchema>;

/** `active` of `players` came back; `players` is 0 while no signup day can be judged yet. */
const ReturnRateSchema = z.object({ players: z.number(), active: z.number() });

export const AdminMissionFigureSchema = z.object({
  key: OnboardingMissionKeySchema,
  optional: z.boolean(),
  done: z.number(),
  skipped: z.number(),
  /** Optional missions claimed before skipping was recorded: done or skipped. */
  unknown: z.number(),
  /** Median seconds from signup to claim. */
  medianSeconds: z.number().nullable(),
  /** Players who are at this mission now. */
  current: z.number(),
});
export type AdminMissionFigure = z.infer<typeof AdminMissionFigureSchema>;

export const AdminOverviewSchema = z.object({
  computedAt: z.iso.datetime(),
  days: AdminPeriodSchema,
  /** Null before the first player was counted. */
  firstCountedDay: DaySchema.nullable(),
  keyFigures: z.object({
    newPlayers: ComparisonSchema,
    activeToday: ComparisonSchema,
    activeIn7Days: ComparisonSchema,
    closedAccounts: ComparisonSchema,
  }),
  /** Null on days before counting began. */
  activePerDay: z.array(z.object({ day: DaySchema, players: z.number().nullable() })),
  returnRate: z.array(
    z.object({
      /** Monday of the signup week. */
      week: DaySchema,
      signups: z.number(),
      day1: ReturnRateSchema,
      day7: ReturnRateSchema,
      day30: ReturnRateSchema,
    })
  ),
  missions: z.object({
    players: z.number(),
    steps: z.array(AdminMissionFigureSchema),
    /** The mission that loses the most players compared with the step before. */
    biggestLoss: OnboardingMissionKeySchema.nullable(),
  }),
  universe: z.object({
    flights: FlightsByKindSchema,
    asteroids: OwnerShareSchema,
    sectors: OwnerShareSchema,
  }),
  attention: z.object({
    count: z.number(),
    oldest: z.array(
      z.object({
        id: z.string(),
        kind: FlightKindSchema,
        owner: z.object({ id: z.string(), name: z.string(), role: UserRoleSchema }),
        failures: z.number(),
        dueAt: z.iso.datetime(),
      })
    ),
  }),
});
export type AdminOverview = z.infer<typeof AdminOverviewSchema>;

// Players

/** The current beginner mission, or why there is none. */
export const AdminMissionStateSchema = z.union([
  OnboardingMissionKeySchema,
  z.enum(['finished', 'hidden']),
]);
export type AdminMissionState = z.infer<typeof AdminMissionStateSchema>;

/** One player in the list and the head of their page. The email is only in the account answer. */
export const AdminPlayerSchema = z.object({
  id: z.string(),
  name: z.string(),
  status: UserStatusSchema.exclude(['inactive']),
  signedUpAt: z.iso.datetime(),
  lastVisitAt: z.iso.datetime().nullable(),
  /** Of the last 90 days. */
  activeDays: z.number(),
  /** Null without a station, as in the ranking. */
  influence: z.number().nullable(),
  stations: z.number(),
  allianceTag: z.string().nullable(),
  mission: AdminMissionStateSchema,
});
export type AdminPlayer = z.infer<typeof AdminPlayerSchema>;

export const adminPlayerSorts = [
  'name',
  'signedUpAt',
  'lastVisitAt',
  'activeDays',
  'influence',
  'stations',
  'allianceTag',
  'mission',
] as const;
export const AdminPlayerSortSchema = z.enum(adminPlayerSorts);
export type AdminPlayerSort = z.infer<typeof AdminPlayerSortSchema>;

/** Players who need a look: gone for 7 days, stuck in the beginner missions, gone after an attack. */
export const adminPlayerSituations = ['gone', 'stuck', 'attacked'] as const;
export const AdminPlayerSituationSchema = z.enum(adminPlayerSituations);
export type AdminPlayerSituation = z.infer<typeof AdminPlayerSituationSchema>;

export const adminActiveWithin = [1, 7] as const;

/** Every filter given must match. Days count like the periods of the overview, today included. */
export const AdminPlayerFiltersSchema = z.object({
  situation: AdminPlayerSituationSchema.optional(),
  signedUpWithin: AdminPeriodSchema.optional(),
  /** Monday of the week. */
  signupWeek: DaySchema.optional(),
  activeWithin: z.literal(adminActiveWithin).optional(),
  mission: AdminMissionStateSchema.optional(),
});
export type AdminPlayerFilters = z.infer<typeof AdminPlayerFiltersSchema>;

export const AdminPlayerSearchSchema = z.object({
  /** Part of the name or the email. */
  text: z.string().trim().max(255),
  sort: AdminPlayerSortSchema,
  descending: z.boolean(),
  filters: AdminPlayerFiltersSchema,
  limit: z.int().min(1).max(100),
  offset: z.int().min(0),
});
export type AdminPlayerSearch = z.infer<typeof AdminPlayerSearchSchema>;

export const AdminPlayerPageSchema = z.object({
  computedAt: z.iso.datetime(),
  total: z.number(),
  players: z.array(AdminPlayerSchema),
});
export type AdminPlayerPage = z.infer<typeof AdminPlayerPageSchema>;

/** `unknown`: an optional mission claimed before skipping was recorded. */
const AdminMissionClaimSchema = z.object({
  key: OnboardingMissionKeySchema,
  state: z.enum(['open', 'done', 'skipped', 'unknown']),
  claimedAt: z.iso.datetime().nullable(),
});

export const AdminPlayerProgressSchema = z.object({
  /** The 90 days of the calendar end here. */
  today: DaySchema,
  signupDay: DaySchema,
  firstCountedDay: DaySchema.nullable(),
  activeDays: z.array(DaySchema),
  missions: z.array(AdminMissionClaimSchema),
  achievements: z.array(
    z.object({ key: AchievementKeySchema, tier: z.number(), unlockedAt: z.iso.datetime() })
  ),
});
export type AdminPlayerProgress = z.infer<typeof AdminPlayerProgressSchema>;

const levelOf = <T extends z.ZodType>(key: T) =>
  z.object({ key, level: z.number(), upgradeEndsAt: z.iso.datetime().nullable() });
const QueuedLevelSchema = z.object({
  kind: QueuedJobKindSchema,
  key: z.string(),
  targetLevel: z.number(),
});

export const AdminStationSchema = z.object({
  id: z.string(),
  name: z.string(),
  x: z.number(),
  y: z.number(),
  integrity: z.number(),
  maxIntegrity: z.number(),
  /** Per resource. */
  storageCapacity: z.number(),
  resources: z.array(z.object({ key: ResourceKeySchema, amount: z.number() })),
  buildings: z.array(levelOf(BuildingKeySchema)),
  defense: z.array(levelOf(DefenseUpgradeKeySchema)),
  fleet: z.array(z.object({ key: z.string(), free: z.number(), bound: z.number() })),
  buildOrders: z.array(z.object({ key: z.string(), amount: z.number(), endsAt: z.iso.datetime() })),
  queue: z.array(QueuedLevelSchema),
});
export type AdminStation = z.infer<typeof AdminStationSchema>;

export const AdminPlayerEmpireSchema = z.object({
  stations: z.array(AdminStationSchema),
  research: z.array(levelOf(z.string())),
  researchQueue: z.array(QueuedLevelSchema),
  underWay: z.array(
    z.object({
      id: z.string(),
      kind: FlightKindSchema,
      /** `working`: a mining group at its asteroid. */
      leg: z.enum(['out', 'back', 'working']),
      ships: z.number(),
      target: z.string(),
      arrivesAt: z.iso.datetime(),
    })
  ),
});
export type AdminPlayerEmpire = z.infer<typeof AdminPlayerEmpireSchema>;

export const LogbookEntryTypeSchema = z.object(logbookDataSchemas).keyof();

export const AdminHistoryEntrySchema = z.object({
  id: z.string(),
  type: LogbookEntryTypeSchema,
  summary: z.string(),
  occurredAt: z.iso.datetime(),
  combat: z
    .object({
      side: z.enum(['attacker', 'defender']),
      /** `hasPage`: a player whose page the panel can open. */
      opponent: z.object({ id: z.string(), name: z.string(), hasPage: z.boolean() }),
      attackerStation: z.string(),
      defenderStation: z.string(),
    })
    .nullable(),
});
export type AdminHistoryEntry = z.infer<typeof AdminHistoryEntrySchema>;

export const AdminPlayerAccountSchema = z.object({
  email: z.string(),
  status: UserStatusSchema,
  alliance: z.object({ tag: z.string(), name: z.string(), role: AllianceRoleSchema }).nullable(),
  /** At least one browser gets push notifications. */
  notifications: z.boolean(),
});
export type AdminPlayerAccount = z.infer<typeof AdminPlayerAccountSchema>;
