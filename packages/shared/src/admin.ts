import { z } from 'zod';
import { AchievementKeySchema } from './achievements.js';
import { AllianceProfileSchema, AllianceRoleSchema } from './alliance.js';
import { AsteroidKindSchema, AsteroidSizeSchema } from './asteroid.js';
import { UsernameSchema, UserRoleSchema, UserStatusSchema } from './auth.js';
import { BotProfileSchema, BotStrengthSchema, GoalTypeSchema } from './bot.js';
import { BuildingKeySchema, QueuedJobKindSchema } from './building.js';
import { DefenseUpgradeKeySchema } from './defense.js';
import { logbookDataSchemas } from './logbook.js';
import { OnboardingMissionKeySchema } from './onboarding.js';
import { ResourceKeySchema, resourceKeys } from './resource.js';
import { StationNameSchema } from './station.js';
import { VisitLangSchema, VisitPageSchema } from './visit.js';

// Schemas of the admin panel. None carries `.meta({ id })`: a named schema would become a
// component of the public API docs, also when its route is hidden.

/** Days in UTC as `YYYY-MM-DD`. */
const DaySchema = z.iso.date();

/** A figure split by owner. The admin's own account counts as a player. */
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

const FlightCountSchema = z.object({ flights: PlayersAndBotsSchema, ships: PlayersAndBotsSchema });
export type FlightCount = z.infer<typeof FlightCountSchema>;

/** Out and back count alike; groups working at their asteroid are no flights. */
export const FlightsByKindSchema = z.record(FlightKindSchema, FlightCountSchema);
export type FlightsByKind = z.infer<typeof FlightsByKindSchema>;

// Balancing

/** The median with the 25% and 75% quartile around it, all interpolated; null without accounts. */
export const SpreadSchema = z
  .object({ low: z.number(), median: z.number(), high: z.number() })
  .nullable();
export type Spread = z.infer<typeof SpreadSchema>;

/** Days since signup, from the first to the last; the last band has no end. */
export const signupBands = ['0_1', '2_3', '4_7', '8_14', '15_30', '31_up'] as const;
export type SignupBand = (typeof signupBands)[number];

export const attackTraits = [
  'attacked_someone',
  'attack_won',
  'attack_losses',
  'station_destroyed',
] as const;
export const defenseTraits = [
  'was_attacked',
  'attack_repelled',
  'defense_losses',
  'station_lost',
] as const;

export const gameFeatures = [
  'transport',
  'combat',
  'alliance',
  'colony',
  'expedition',
  'warp',
] as const;
export type GameFeature = (typeof gameFeatures)[number];

const prefixed = <P extends string, K extends string>(prefix: P, keys: readonly K[]) =>
  keys.map((key): `${P}${K}` => `${prefix}${key}`);

/** What a row of Balancing says about a player; the player list can filter by it. */
export const AdminPlayerTraitSchema = z.enum([
  ...prefixed('storage_full_', resourceKeys),
  ...prefixed('signup_', signupBands),
  ...attackTraits,
  ...defenseTraits,
  'came_back',
  'not_back',
  ...prefixed('uses_', gameFeatures),
]);
export type AdminPlayerTrait = z.infer<typeof AdminPlayerTraitSchema>;

const BalancingGroupSchema = z.object({
  /** Open accounts that count here: players active in the period, or all bots. */
  accounts: z.number(),
  economy: z.object({
    /** Of `accounts`, those with an active station. */
    accounts: z.number(),
    resources: z.record(
      ResourceKeySchema,
      z.object({
        held: SpreadSchema,
        /** Held divided by the capacity of all active stations, 1 is full. */
        fill: SpreadSchema,
        minedPerDay: SpreadSchema,
        /** Accounts with at least one active station that is full. */
        full: z.number(),
      })
    ),
  }),
  progress: z.record(
    z.enum(signupBands),
    z.object({
      accounts: z.number(),
      influence: SpreadSchema,
      /** Medians. */
      researchLevels: z.number().nullable(),
      stations: z.number().nullable(),
    })
  ),
  /** Battles of accounts closed since are in it; `accounts` counts only open ones. */
  combat: z.object({
    attacker: z.object({
      battles: z.number(),
      won: z.number(),
      shipsSent: z.number(),
      shipsLost: z.number(),
      stationsDestroyed: z.number(),
    }),
    defender: z.object({
      battles: z.number(),
      repelled: z.number(),
      shipsLost: z.number(),
      stationsLost: z.number(),
    }),
    accounts: z.record(z.enum([...attackTraits, ...defenseTraits]), z.number()),
  }),
  /** Accounts that use the feature. */
  features: z.record(z.enum(gameFeatures), z.number()),
});
export type BalancingGroup = z.infer<typeof BalancingGroupSchema>;

const BalancingFiguresSchema = z.object({
  players: BalancingGroupSchema,
  bots: BalancingGroupSchema,
  /** Attacked players whose seven days after the battle ended in the period. */
  afterAttack: z.object({
    judged: z.number(),
    cameBack: z.number(),
    /** Attacked players who closed their account since; they are in neither number above. */
    closed: z.number(),
  }),
});
export type BalancingFigures = z.infer<typeof BalancingFiguresSchema>;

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
  /** Ships assigned to asteroids, debris and wrecks. */
  miners: PlayersAndBotsSchema.optional(),
  /** Fleets stationed at allied stations. */
  garrisons: z.object({ fleets: PlayersAndBotsSchema, ships: PlayersAndBotsSchema }).optional(),
  /**
   * Over the 7 whole days before this one: who counts as active, mining, battles, and the use of
   * transports, attacks, expeditions and warp. Coming back judges the attacks of 15 to 9 days before
   * this one, whose 7 days are over. As of the writing: stocks, fill, full storages, Influence,
   * research, stations, alliance and colony. Signup ages are those of yesterday.
   */
  balancing: BalancingFiguresSchema.optional(),
});
export type DailyTotals = z.infer<typeof DailyTotalsSchema>;

export const adminPeriods = [7, 30, 90] as const;
export const AdminPeriodSchema = z.literal(adminPeriods);
export type AdminPeriod = z.infer<typeof AdminPeriodSchema>;

export const AdminBalancingSchema = BalancingFiguresSchema.extend({
  computedAt: z.iso.datetime(),
  days: AdminPeriodSchema,
  /** Null before the first player was counted. */
  firstCountedDay: DaySchema.nullable(),
});
export type AdminBalancing = z.infer<typeof AdminBalancingSchema>;

// Feedback

export const feedbackStates = ['open', 'done'] as const;
export const FeedbackStateSchema = z.enum(feedbackStates);
export type FeedbackState = z.infer<typeof FeedbackStateSchema>;

export const AdminFeedbackEntrySchema = z.object({
  id: z.string(),
  /** `hasPage`: a player whose page the panel can open. */
  author: z.object({ id: z.string(), name: z.string(), hasPage: z.boolean() }),
  body: z.string(),
  mayAskBack: z.boolean(),
  createdAt: z.iso.datetime(),
  /** Null while open. */
  doneAt: z.iso.datetime().nullable(),
  answer: z.string().nullable(),
  answeredAt: z.iso.datetime().nullable(),
  /** The player opened the answer. */
  answerSeen: z.boolean(),
});
export type AdminFeedbackEntry = z.infer<typeof AdminFeedbackEntrySchema>;

/** Newest first. */
export const AdminFeedbackPageSchema = z.object({
  total: z.number(),
  entries: z.array(AdminFeedbackEntrySchema),
});
export type AdminFeedbackPage = z.infer<typeof AdminFeedbackPageSchema>;

// Overview

/** Visits of the public pages: page loads, not people. */
const AdminVisitorsSchema = z.object({
  /** Null before the first visit was counted. */
  firstCountedDay: DaySchema.nullable(),
  /** The full days of the period after the first counted one; null without any. */
  counted: z
    .object({
      from: DaySchema,
      to: DaySchema,
      visits: z.number(),
      /** On the same days; who came from which page is not known. */
      signups: z.number(),
      /** By the page a visit started on, most visits first. */
      pages: z.array(
        z.object({ page: VisitPageSchema, lang: VisitLangSchema, visits: z.number() })
      ),
    })
    .nullable(),
});
export type AdminVisitors = z.infer<typeof AdminVisitorsSchema>;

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
  visitors: AdminVisitorsSchema,
  /** The newest open messages; unlike the rest never older than the request. */
  openFeedback: AdminFeedbackPageSchema,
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
  /** A row of Balancing for this period. */
  trait: z.object({ key: AdminPlayerTraitSchema, days: AdminPeriodSchema }).optional(),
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

/** What an admin does to the account of a player. */
export const adminActions = ['lock', 'unlock', 'password_link', 'rename'] as const;
export const AdminActionSchema = z.enum(adminActions);
export type AdminAction = z.infer<typeof AdminActionSchema>;
/** What an admin does to a station, whoever owns it. */
export const adminStationActions = ['rename_station', 'move_station', 'grant'] as const;
export const AdminStationActionSchema = z.enum(adminStationActions);
export type AdminStationAction = z.infer<typeof AdminStationActionSchema>;
/** What an admin does to a flight that fails to settle. */
export const adminFlightActions = ['retry_flight', 'flight_home'] as const;
export const AdminFlightActionSchema = z.enum(adminFlightActions);
export type AdminFlightAction = z.infer<typeof AdminFlightActionSchema>;
/** What an admin does to an alliance. */
export const adminAllianceActions = [
  'rename_alliance',
  'set_description',
  'add_member',
  'remove_member',
  'set_founder',
  'disband_alliance',
] as const;
export const AdminAllianceActionSchema = z.enum(adminAllianceActions);
export type AdminAllianceAction = z.infer<typeof AdminAllianceActionSchema>;

/** What an admin does to the bots: how they arrive, new ones, or one of them. */
export const adminBotActions = [
  'bot_settings',
  'add_bots',
  'bot_strength',
  'bot_profile',
  'remove_bot',
] as const;
export const AdminBotActionSchema = z.enum(adminBotActions);
export type AdminBotAction = z.infer<typeof AdminBotActionSchema>;

export const AdminActionRequestSchema = z.discriminatedUnion('action', [
  z.object({ action: AdminActionSchema.exclude(['rename']) }),
  z.object({ action: z.literal('rename'), name: UsernameSchema }),
]);
export type AdminActionRequest = z.infer<typeof AdminActionRequestSchema>;
export const AdminFlightActionRequestSchema = z.object({ action: AdminFlightActionSchema });
export type AdminFlightActionRequest = z.infer<typeof AdminFlightActionRequestSchema>;
const grantAmount = z.number().int().min(1).max(2_147_483_647);
export const AdminGrantSchema = z
  .object({
    resources: z.partialRecord(ResourceKeySchema, grantAmount),
    ships: z.array(z.object({ spacecraftKey: z.string().max(64), amount: grantAmount })).max(50),
  })
  .refine(
    ({ resources, ships }) => Object.keys(resources).length + ships.length > 0,
    'Nothing to give'
  );
export type AdminGrant = z.infer<typeof AdminGrantSchema>;
export const AdminStationActionRequestSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('rename_station'), name: StationNameSchema }),
  z.object({ action: z.literal('move_station'), slotId: z.uuid() }),
  z.object({ action: z.literal('grant'), grant: AdminGrantSchema }),
]);
export type AdminStationActionRequest = z.infer<typeof AdminStationActionRequestSchema>;

/** The service checks tag, name and description, as at the founding. */
export const AdminAllianceActionRequestSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('rename_alliance'),
    tag: z.string().max(16),
    name: z.string().max(64),
  }),
  z.object({ action: z.literal('set_description'), description: z.string().max(5_000) }),
  z.object({ action: z.literal('set_founder'), userId: z.uuid() }),
  z.object({ action: z.literal('disband_alliance') }),
  z.object({ action: z.literal('add_member'), username: z.string().trim().min(1).max(64) }),
  z.object({ action: z.literal('remove_member'), userId: z.uuid() }),
]);
export type AdminAllianceActionRequest = z.infer<typeof AdminAllianceActionRequestSchema>;

/** Old and new values of what an admin changed. */
const changedValue = z.union([z.string(), z.number(), z.boolean()]);
export const AdminChangeSchema = z.array(
  z.object({ field: z.string(), from: changedValue.nullable(), to: changedValue })
);
export type AdminChange = z.infer<typeof AdminChangeSchema>;

export const AdminFreeSlotSchema = z.object({
  id: z.string(),
  sectorX: z.number(),
  sectorY: z.number(),
  x: z.number(),
  y: z.number(),
});
export type AdminFreeSlot = z.infer<typeof AdminFreeSlotSchema>;

/** Where a station can move to, and what the move would end. */
export const AdminMoveTargetsSchema = z.object({
  /** When the last known flight of an attack on or from the station lands; no move until then. */
  blockedUntil: z.iso.datetime().nullable(),
  miningGroups: z.number(),
  /** Nearest first. */
  slots: z.array(AdminFreeSlotSchema.extend({ distance: z.number() })),
});
export type AdminMoveTargets = z.infer<typeof AdminMoveTargetsSchema>;

/** Only players have a page in the panel. */
const OwnerSchema = z.object({ id: z.string(), name: z.string(), role: UserRoleSchema });
export type AdminOwner = z.infer<typeof OwnerSchema>;

const AdminActionEntrySchema = z.object({
  id: z.string(),
  action: z.enum([
    ...adminActions,
    ...adminStationActions,
    ...adminFlightActions,
    ...adminAllianceActions,
    ...adminBotActions,
  ]),
  /** Only of older account actions, which asked for one. */
  reason: z.string().nullable(),
  admin: z.string(),
  /** Its name today; of a station action, and the home station of a flight. */
  station: z.string().nullable(),
  /** Its tag and name right after it; only of an alliance action. */
  alliance: z.string().nullable(),
  /** While that alliance exists. */
  allianceId: z.string().nullable(),
  /** The account concerned; null when it was the whole alliance. */
  player: OwnerSchema.nullable(),
  /** Only of a rename. */
  previousName: z.string().nullable(),
  /** Only of a move. */
  previousPosition: z.object({ x: z.number(), y: z.number() }).nullable(),
  /** Only of a grant. */
  granted: AdminGrantSchema.nullable(),
  /** Only of a bot action. */
  change: AdminChangeSchema.nullable(),
  /** Only of a flight action. */
  flight: FlightKindSchema.nullable(),
  createdAt: z.iso.datetime(),
});
export type AdminActionEntry = z.infer<typeof AdminActionEntrySchema>;

/** Everything admins did, newest first. */
export const AdminActionPageSchema = z.object({
  total: z.number(),
  actions: z.array(AdminActionEntrySchema),
});
export type AdminActionPage = z.infer<typeof AdminActionPageSchema>;

export const PLAYER_NOTE_MAX = 1_000;
export const AdminPlayerNoteSchema = z.object({
  id: z.string(),
  body: z.string(),
  createdAt: z.iso.datetime(),
  /** Then it is deleted by itself. */
  endsAt: z.iso.datetime(),
});
export type AdminPlayerNote = z.infer<typeof AdminPlayerNoteSchema>;

export const AdminPlayerAccountSchema = z.object({
  email: z.string(),
  status: UserStatusSchema,
  /** Nobody can lock, rename or mail a password link to the admin's own account. */
  isAdmin: z.boolean(),
  alliance: z
    .object({ id: z.string(), tag: z.string(), name: z.string(), role: AllianceRoleSchema })
    .nullable(),
  /** At least one browser gets push notifications. */
  notifications: z.boolean(),
  /** What admins did to this account, its stations and its memberships, newest first. */
  actions: z.array(AdminActionEntrySchema),
  /** Newest first. */
  notes: z.array(AdminPlayerNoteSchema),
});
export type AdminPlayerAccount = z.infer<typeof AdminPlayerAccountSchema>;

export const AdminAllianceSchema = z.object({
  profile: AllianceProfileSchema,
  /** What admins did to this alliance, newest first. */
  actions: z.array(AdminActionEntrySchema),
});
export type AdminAlliance = z.infer<typeof AdminAllianceSchema>;

// World and bots

const PositionSchema = z.object({ x: z.number(), y: z.number() });
const PlaceSchema = PositionSchema.extend({ name: z.string() });
const MinedObjectsSchema = OwnerShareSchema.extend({
  unitsLeft: z.number(),
  unitsAtStart: z.number(),
});
export type MinedObjects = z.infer<typeof MinedObjectsSchema>;

export const adminBotGoals = [...GoalTypeSchema.options, 'none'] as const;
export const AdminBotGoalSchema = z.enum(adminBotGoals);
export type AdminBotGoal = z.infer<typeof AdminBotGoalSchema>;

export const minerPhases = ['out', 'working', 'back'] as const;
export type MinerPhase = (typeof minerPhases)[number];

export const AdminWorldSchema = z.object({
  computedAt: z.iso.datetime(),
  flights: z.record(
    FlightKindSchema,
    z.object({ out: FlightCountSchema, back: FlightCountSchema })
  ),
  asteroids: z.object({
    sizes: z.record(AsteroidSizeSchema, MinedObjectsSchema),
    total: MinedObjectsSchema,
    /** Since counting began. */
    minedOut: z.object({ asteroids: z.number(), units: z.number() }),
  }),
  salvage: z.record(AsteroidKindSchema.exclude(['asteroid']), MinedObjectsSchema),
  miners: z.object({
    /** Assigned ships. */
    onAsteroids: PlayersAndBotsSchema,
    onSalvage: PlayersAndBotsSchema,
    /** What the assigned ships do now. */
    phases: z.record(z.enum(minerPhases), PlayersAndBotsSchema),
    /** Units on board, which are also those of groups still working. */
    loads: z.record(ResourceKeySchema, PlayersAndBotsSchema),
  }),
  sectors: z.object({
    inhabitants: OwnerShareSchema,
    /** The last 13 weeks by their Monday, oldest first. */
    unlocked: z.array(z.object({ week: DaySchema, sectors: z.number() })),
    slots: z.object({ free: z.number(), taken: PlayersAndBotsSchema }),
    /** How many sectors have this many active stations, from 0 on. */
    byStations: z.array(z.object({ stations: z.number(), sectors: z.number() })),
  }),
  stations: z.object({
    active: PlayersAndBotsSchema,
    /** Those of closed accounts included. */
    destroyed: PlayersAndBotsSchema,
    /** Attacks on their way out, by whom they are aimed at. */
    attacked: PlayersAndBotsSchema,
    garrisons: z.object({ fleets: PlayersAndBotsSchema, ships: PlayersAndBotsSchema }),
  }),
  bots: z.object({
    total: z.number(),
    profiles: z.record(BotProfileSchema, z.number()),
    /** Of the home station. */
    goals: z.record(AdminBotGoalSchema, z.number()),
  }),
  problems: z.object({
    /** Flights with at least one failed settlement, the admin's included. */
    failing: z.number(),
    needRepair: z.number(),
  }),
});
export type AdminWorld = z.infer<typeof AdminWorldSchema>;

export const flightOwners = ['players', 'bots'] as const;
export const FlightOwnerSchema = z.enum(flightOwners);
export type FlightOwner = z.infer<typeof FlightOwnerSchema>;

/** Every filter given must match. */
export interface AdminFlightFilters {
  kind?: FlightKind | undefined;
  owner?: FlightOwner | undefined;
  /** The flight starts or lands there. */
  sectorId?: string | undefined;
  /** At least one failed settlement; then flights of the admin are in the list as well. */
  failing?: boolean | undefined;
}

export const AdminFlightSchema = z.object({
  id: z.string(),
  kind: FlightKindSchema,
  leg: z.enum(['out', 'back']),
  owner: OwnerSchema,
  origin: PlaceSchema,
  target: PlaceSchema,
  ships: z.number(),
  departedAt: z.iso.datetime(),
  arrivesAt: z.iso.datetime(),
  failures: z.number(),
  /** Null before the first failure. */
  retryAt: z.iso.datetime().nullable(),
});
export type AdminFlight = z.infer<typeof AdminFlightSchema>;

/** Next arrival first. */
export const AdminFlightPageSchema = z.object({
  total: z.number(),
  /** The sector of the filter. */
  sector: z.object({ sectorX: z.number(), sectorY: z.number() }).nullable(),
  flights: z.array(AdminFlightSchema),
});
export type AdminFlightPage = z.infer<typeof AdminFlightPageSchema>;

export const AdminSectorSchema = z.object({
  id: z.string(),
  sectorX: z.number(),
  sectorY: z.number(),
  /** Its middle. */
  position: PositionSchema,
  unlockedAt: z.iso.datetime(),
  /** Active ones. */
  stations: PlayersAndBotsSchema,
  slots: z.object({ free: z.number(), total: z.number() }),
  asteroids: z.object({ mined: z.number(), total: z.number() }),
});
export type AdminSector = z.infer<typeof AdminSectorSchema>;

/** Newest first. */
export const AdminSectorPageSchema = z.object({
  total: z.number(),
  sectors: z.array(AdminSectorSchema),
});
export type AdminSectorPage = z.infer<typeof AdminSectorPageSchema>;

export const AdminSectorDetailSchema = AdminSectorSchema.extend({
  activeStations: z.array(PlaceSchema.extend({ id: z.string(), owner: OwnerSchema })),
});
export type AdminSectorDetail = z.infer<typeof AdminSectorDetailSchema>;

/** What a goal aims at; every part is null where the goal has none or it is gone. */
const BotTargetSchema = z.object({
  name: z.string().nullable(),
  position: PositionSchema.nullable(),
  /** Of a station of somebody else. */
  owner: OwnerSchema.nullable(),
  topic: z
    .object({
      kind: z.enum(['building', 'research', 'mission']),
      key: z.string(),
      level: z.number().nullable(),
    })
    .nullable(),
});
export type AdminBotTarget = z.infer<typeof BotTargetSchema>;

export const AdminBotSchema = z.object({
  id: z.string(),
  name: z.string(),
  profile: BotProfileSchema,
  strength: BotStrengthSchema,
  /** Null before the first decision. */
  lastAction: z.object({ action: z.string(), reason: z.string(), at: z.iso.datetime() }).nullable(),
  /** The active ones, the home station first. */
  stations: z.array(
    PlaceSchema.extend({
      id: z.string(),
      sectorId: z.string(),
      goal: z
        .object({
          type: GoalTypeSchema,
          target: BotTargetSchema,
          startedAt: z.iso.datetime().nullable(),
          lastProgressAt: z.iso.datetime().nullable(),
          /** Blocked decisions in a row; at 5 the goal is dropped. */
          blocked: z.number(),
        })
        .nullable(),
    })
  ),
});
export type AdminBot = z.infer<typeof AdminBotSchema>;

/** Most blocked first, then the longest without progress. */
export const AdminBotPageSchema = z.object({ total: z.number(), bots: z.array(AdminBotSchema) });
export type AdminBotPage = z.infer<typeof AdminBotPageSchema>;

const percent = z.number().int().min(0).max(100);
export const AdminBotSettingsSchema = z.object({
  enabled: z.boolean(),
  /** One bot arrives this often: an hour to a week. */
  intervalMinutes: z.number().int().min(60).max(10_080),
  /** Percent of the arrivals that settle near active players; the others go anywhere. */
  nearPlayersShare: percent,
  /** No bot arrives beyond it. */
  maxBots: z.number().int().min(0).max(500),
  mix: z
    .object({ weak: percent, even: percent, strong: percent })
    .refine(({ weak, even, strong }) => weak + even + strong === 100, 'The mix must add up to 100'),
});
export type AdminBotSettings = z.infer<typeof AdminBotSettingsSchema>;

export const AdminBotArrivalsSchema = z.object({
  settings: AdminBotSettingsSchema,
  bots: z.number(),
  /** Null while no bots arrive, or before the first tick. */
  nextArrivalAt: z.iso.datetime().nullable(),
  /** Free slots a bot may take; some in every sector stay for players. */
  slotsForBots: z.number(),
  /** Bot stations within that distance of the stations of active players. */
  reach: z.object({
    distance: z.number(),
    stations: z.number(),
    fewest: z.array(PlaceSchema.extend({ id: z.string(), owner: OwnerSchema, bots: z.number() })),
  }),
});
export type AdminBotArrivals = z.infer<typeof AdminBotArrivalsSchema>;

export const ADD_BOTS_MAX = 20;
export const AdminAddBotsRequestSchema = z
  .object({
    count: z.number().int().min(1).max(ADD_BOTS_MAX),
    /** Without one, the strength the mix lacks most. */
    strength: BotStrengthSchema.optional(),
    /** Without one, drawn per bot. */
    profile: BotProfileSchema.optional(),
    place: z.union([z.enum(['near_players', 'anywhere']), z.object({ slotId: z.uuid() })]),
  })
  .refine(
    ({ count, place }) => typeof place === 'string' || count === 1,
    'A chosen slot takes one bot'
  );
export type AdminAddBotsRequest = z.infer<typeof AdminAddBotsRequestSchema>;
export const AdminAddedBotsSchema = z.object({ added: z.number() });
export type AdminAddedBots = z.infer<typeof AdminAddedBotsSchema>;

export const AdminBotActionRequestSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('bot_strength'), strength: BotStrengthSchema }),
  z.object({ action: z.literal('bot_profile'), profile: BotProfileSchema }),
  z.object({ action: z.literal('remove_bot') }),
]);
export type AdminBotActionRequest = z.infer<typeof AdminBotActionRequestSchema>;

// Server

/** Where an error happened. */
export const AdminErrorSourceSchema = z.enum(['server', 'browser']);
export type AdminErrorSource = z.infer<typeof AdminErrorSourceSchema>;

export const AdminServerSchema = z.object({
  /** The commit that runs; null outside production. */
  release: z.string().nullable(),
  startedAt: z.iso.datetime(),
  backup: z.object({ finishedAt: z.iso.datetime(), sizeBytes: z.number() }).nullable(),
  simulation: z.object({
    lastTick: z.object({ finishedAt: z.iso.datetime(), durationMs: z.number() }).nullable(),
    /** How long the oldest due work has been waiting, in game time; 0 without any. */
    waitingMs: z.number(),
    onTime: z.boolean(),
  }),
  /** Of the last 24 hours. */
  errors: z.object({
    server: z.number(),
    browser: z.number(),
    /** Newest first; `kinds` is the number of all. */
    kinds: z.number(),
    newest: z.array(
      z.object({
        source: AdminErrorSourceSchema,
        message: z.string(),
        count: z.number(),
        lastAt: z.iso.datetime(),
      })
    ),
  }),
});
export type AdminServer = z.infer<typeof AdminServerSchema>;
